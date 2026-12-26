#define ENABLE_USER_AUTH
#define ENABLE_DATABASE
#include "cloud.h"
#include "secrets.h"
#include <WiFi.h>
#include <WiFiManager.h>
#include <ArduinoOTA.h>
#include <NetworkClientSecure.h>
#include <ArduinoJson.h>
#include <FirebaseClient.h>
#include <esp_wifi.h>
#include <HTTPClient.h>
#include <Update.h>
#include <Preferences.h>
#include <esp_ota_ops.h>
#include <mbedtls/base64.h>
#include <time.h>
#include <sys/time.h>

#define DEVICE_PATH "/devices/aqua-regen-1"
#define SETUP_AP    "AquaRegen-Setup"

static const uint32_t HISTORY_EVERY_MS = 60000;
static const uint32_t PORTAL_OPEN_MS   = 180000;  // then retry the saved Wi-Fi
static const uint32_t SAVED_TRY_MS     = 100000;  // long enough for a router to start
static const uint32_t SETTINGS_EVERY_MS = 5000;
static const uint32_t UPDATE_CHECK_MS   = 60000;   // while awake; also once on every wake-up
static const uint32_t UPDATE_MAX_MS     = 600000;  // give up on a download after 10 minutes

// Root certificates shipped with the ESP32 core, used to verify Firebase's identity
extern const uint8_t caBundleStart[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t caBundleEnd[]   asm("_binary_x509_crt_bundle_end");

using AsyncClient = AsyncClientClass;
static NetworkClientSecure ssl, streamSsl;
static AsyncClient client(ssl), streamClient(streamSsl);
static UserAuth userAuth(FIREBASE_API_KEY, DEVICE_EMAIL, DEVICE_PASSWORD, 3000);
static FirebaseApp app;
static RealtimeDatabase db;

struct Ack { char id[40]; };
static QueueHandle_t readingQ, commandQ, ackQ;
static volatile bool forgetWifi = false, updating = false, netOff = false, setupAllowed = false, setupInUse = false;
static volatile bool developer = false, liveSent = false, historySent = false, settingsRead = false;
static volatile bool updateChecked = false, updateWaiting = false, trial = false;
static const char* volatile status = "starting";
static char lastCommandId[40] = "";
static char ownMd5[33] = "", updateNote[48] = "";
static const char* startedBy = "";
static volatile uint16_t planPump = 0, planCycle = 0;
static uint32_t livesSent = 0;

// The newest firmware someone uploaded (see firmware/update-online.ps1)
struct Offer { char md5[33]; uint32_t size, chunks, chunkSize; int64_t ts; };
static Offer offer;

const char* cloudStatus() { return status; }
bool cloudUpdating() { return updating; }
bool cloudDeveloper() { return developer; }
bool cloudReported() { return liveSent && historySent && settingsRead && updateChecked && !updateWaiting; }   // stay online for a waiting update
bool cloudTrial() { return trial; }
void cloudClearReported() { liveSent = false; }
bool cloudSetupInUse() { return setupInUse; }
void cloudStop() { netOff = true; }
ctl::Plan cloudPlan() { return ctl::safePlan(planPump, planCycle); }
void cloudForgetWifi() { forgetWifi = true; }
void cloudPublish(const Reading& r) { xQueueOverwrite(readingQ, &r); }
bool cloudTakeCommand(CloudCommand& out) { return xQueueReceive(commandQ, &out, 0) == pdTRUE; }
void cloudAck(const char* id) { Ack a; strlcpy(a.id, id, sizeof a.id); xQueueOverwrite(ackQ, &a); }

static bool clockSet() { return time(nullptr) > 1700000000; }
static int64_t nowMs() { timeval tv; gettimeofday(&tv, nullptr); return (int64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000; }
static bool configured() { return strncmp(FIREBASE_API_KEY, "YOUR_", 5) && strncmp(DATABASE_URL, "YOUR_", 5) && strncmp(DEVICE_EMAIL, "YOUR_", 5); }

static void handleForget() {
  if (!forgetWifi) return;
  Serial.println(">> Saved Wi-Fi erased, restarting");
  WiFiManager wm; wm.resetSettings();
  delay(500); ESP.restart();
}

static bool savedWifi(wifi_config_t& c) {
  c = {};
  esp_wifi_get_config(WIFI_IF_STA, &c);
  return c.sta.ssid[0];
}

// Keeps trying the saved Wi-Fi. The router may have only just been switched on.
static void trySaved(uint32_t forMs) {
  status = "connecting to Wi-Fi";
  for (uint32_t start = millis(); !netOff && millis() - start < forMs;) {
    WiFi.disconnect();
    vTaskDelay(pdMS_TO_TICKS(200));
    WiFi.begin();
    for (int i = 0; i < 120 && !netOff; i++) {
      if (WiFi.status() == WL_CONNECTED) return;
      handleForget();
      vTaskDelay(pdMS_TO_TICKS(100));
    }
  }
}

// After power-on, opens the phone setup hotspot if the saved Wi-Fi can't be joined.
// After an hourly wake-up it only tries the saved Wi-Fi. False if told to stop.
static bool connectWifi() {
  WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t info) {
    static uint8_t last = 0;
    uint8_t reason = info.wifi_sta_disconnected.reason;
    if (reason != last) Serial.printf(">> Wi-Fi problem: %s [%u]\n", WiFi.disconnectReasonName((wifi_err_reason_t)reason), reason);
    last = reason;
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.setAutoReconnect(false);   // trySaved() does the retrying
  WiFi.mode(WIFI_STA);
  wifi_config_t saved;
  Serial.printf(">> Saved Wi-Fi: %s\n", savedWifi(saved) ? (const char*)saved.sta.ssid : "none");

  while (!netOff && WiFi.status() != WL_CONNECTED) {
    if (savedWifi(saved)) trySaved(SAVED_TRY_MS);
    if (netOff || WiFi.status() == WL_CONNECTED) break;
    if (!setupAllowed) { vTaskDelay(pdMS_TO_TICKS(500)); continue; }

    WiFiManager wm;
    wm.setDebugOutput(false);
    wm.setConfigPortalBlocking(false);
    wm.setTitle("Aqua Regen");
    status = "waiting for Wi-Fi setup (join AquaRegen-Setup on your phone)";
    if (saved.sta.ssid[0]) Serial.printf(">> Could not join saved Wi-Fi \"%s\"; it will be tried again in 3 minutes\n", (const char*)saved.sta.ssid);
    Serial.printf(">> To choose a Wi-Fi network: on your phone join \"%s\" (password \"%s\"), then open http://192.168.4.1\n", SETUP_AP, SETUP_AP_PASSWORD);
    wm.startConfigPortal(SETUP_AP, SETUP_AP_PASSWORD);
    uint32_t lastUsed = millis();
    while (!netOff && wm.getConfigPortalActive() && WiFi.status() != WL_CONNECTED) {
      wm.process();
      handleForget();
      setupInUse = WiFi.softAPgetStationNum() > 0;
      if (setupInUse) lastUsed = millis();
      if (millis() - lastUsed > PORTAL_OPEN_MS) break;
      vTaskDelay(pdMS_TO_TICKS(10));
    }
    setupInUse = false;
    if (wm.getConfigPortalActive()) wm.stopConfigPortal();
  }
  if (netOff) return false;
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  Serial.printf(">> Wi-Fi connected: %s, address %s, signal %d dBm\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str(), WiFi.RSSI());
  return true;
}

[[noreturn]] static void stayOff() {
  WiFi.setAutoReconnect(false);
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  status = "off until the next wake-up";
  for (;;) vTaskDelay(pdMS_TO_TICKS(1000));
}

// Firmware updates from a computer on the same Wi-Fi (see README).
static void startOta() {
  ArduinoOTA.setHostname("aqua-regen");
  ArduinoOTA.setPassword(OTA_PASSWORD);
  ArduinoOTA.onStart([]() {
    updating = true;                   // loop() now keeps the pump off; the router must stay on
    Serial.println(">> Wi-Fi update started, pump off");
    vTaskDelay(pdMS_TO_TICKS(500));    // give it time to do so before any data arrives
  });
  ArduinoOTA.onProgress([](unsigned int, unsigned int) { vTaskDelay(1); });
  ArduinoOTA.onEnd([]() { Serial.println(">> Wi-Fi update complete, restarting"); });
  ArduinoOTA.onError([](ota_error_t e) {
    updating = false;                  // keep running the current firmware
    Serial.printf(">> Wi-Fi update failed [%u]\n", e);
  });
  ArduinoOTA.begin();
  Serial.printf(">> Wi-Fi updates ready at %s\n", WiFi.localIP().toString().c_str());
}

static void onResult(AsyncResult& r) {
  if (r.isResult() && r.isError())
    Serial.printf(">> Firebase error (%s): %s [%d]\n", r.uid().c_str(), r.error().message().c_str(), r.error().code());
}

static void onSent(AsyncResult& r) {
  onResult(r);
  if (r.isError() || !r.available()) return;
  if (r.uid() == "live") { liveSent = true; livesSent++; }
  if (r.uid() == "live" && trial) {        // new firmware reached Firebase: keep it
    esp_ota_mark_app_valid_cancel_rollback();
    trial = false;
    strlcpy(updateNote, "Updated", sizeof updateNote);
    Serial.println(">> New firmware works, keeping it");
  }
  if (r.uid() == "history") historySent = true;
}

// Why the offered firmware is not tried again, or null if it may be
static const char* offerBlocked() {
  Preferences p;
  p.begin("update");
  bool tried = p.getLong64("tried", 0) == offer.ts;
  uint8_t cuts = p.getLong64("cutTs", 0) == offer.ts ? p.getUChar("cuts", 0) : 0;
  p.end();
  return tried ? "Update failed, kept the old firmware" : ctl::mayDownload(cuts) ? nullptr : "Update stopped, the board kept restarting";
}

// {"md5":"...","size":...,"chunks":...,"chunkSize":...,"ts":...}, or null if nothing was uploaded
static void onOffer(AsyncResult& r) {
  onResult(r);
  if (r.isError() || !r.available()) return;
  JsonDocument doc;
  deserializeJson(doc, r.to<RealtimeDatabaseResult>().to<const char*>());
  const char* md5 = doc["md5"] | "";
  if (strlen(md5) == 32 && strcmp(md5, ownMd5)) {
    strlcpy(offer.md5, md5, sizeof offer.md5);
    offer.size = doc["size"] | 0; offer.chunks = doc["chunks"] | 0; offer.chunkSize = doc["chunkSize"] | 0; offer.ts = doc["ts"] | (int64_t)0;
    const char* blocked = offerBlocked();
    if (blocked) strlcpy(updateNote, blocked, sizeof updateNote);
    updateWaiting = !blocked && offer.size && offer.chunks && offer.chunkSize && offer.chunkSize <= 16384;
  } else {
    updateWaiting = false;                   // nothing new, or the upload was withdrawn
    if (strcmp(updateNote, "Updated")) strlcpy(updateNote, "Up to date", sizeof updateNote);
  }
  updateChecked = true;
}

// Downloads the offered firmware piece by piece and installs it. False if it didn't work.
static bool download() {
  if (!Update.begin(offer.size)) { strlcpy(updateNote, "Update too large", sizeof updateNote); return false; }
  Update.setMD5(offer.md5);                  // a damaged download is refused at the end
  NetworkClientSecure tls;
  tls.setCACertBundle(caBundleStart, caBundleEnd - caBundleStart);
  tls.setHandshakeTimeout(15);
  HTTPClient http;
  http.setReuse(true);
  http.setTimeout(20000);
  uint8_t* piece = (uint8_t*)malloc(offer.chunkSize);
  String url = DATABASE_URL;
  if (url.endsWith("/")) url.remove(url.length() - 1);
  url += DEVICE_PATH "/firmwareFiles/" + String(offer.md5) + "/";
  bool ok = piece;
  uint32_t start = millis();
  for (uint32_t i = 0; ok && i < offer.chunks; i++) {
    ok = false;
    for (int attempt = 0; attempt < 6 && !ok && millis() - start < UPDATE_MAX_MS; attempt++) {
      if (attempt) { http.end(); tls.stop(); vTaskDelay(pdMS_TO_TICKS(3000)); }   // a fresh connection each retry
      if (!http.begin(tls, url + i + ".json?auth=" + app.getToken())) continue;
      int code = http.GET();
      if (code != 200) { Serial.printf(">> Update download: piece %lu, answer %d, free memory %u\n", (unsigned long)i, code, ESP.getMaxAllocHeap()); continue; }
      String body = http.getString();       // "base64..."
      size_t n = 0;
      ok = body.length() > 2 && mbedtls_base64_decode(piece, offer.chunkSize, &n, (const uint8_t*)body.c_str() + 1, body.length() - 2) == 0
           && Update.write(piece, n) == n;
    }
    if (i % 20 == 0 || !ok) Serial.printf(">> Update download: %lu of %lu%s\n", (unsigned long)i + 1, (unsigned long)offer.chunks, ok ? "" : " FAILED");
  }
  http.end();
  free(piece);
  if (ok && Update.end()) return true;
  Serial.printf(">> Update not installed: %s\n", Update.errorString());
  Update.abort();
  strlcpy(updateNote, "Update download failed, will retry", sizeof updateNote);
  return false;
}

static void onCommand(AsyncResult& r);

// One try per upload: if the new firmware fails, the board goes back to this one and doesn't try it again.
// A download cut short by a restart (usually a power loss) is counted, and given up after a few.
static void installOffer() {
  updating = true;                           // loop() keeps the pump off and the router on
  updateWaiting = false;                     // only after `updating`, or the board could go offline in between
  Preferences p;
  p.begin("update");
  uint8_t cuts = p.getLong64("cutTs", 0) == offer.ts ? p.getUChar("cuts", 0) : 0;
  p.putLong64("cutTs", offer.ts);
  p.putUChar("cuts", cuts + 1);              // taken back below, unless the board restarts first
  status = "downloading new firmware";
  Serial.printf(">> Downloading new firmware %.7s (%lu bytes)\n", offer.md5, (unsigned long)offer.size);
  streamClient.stopAsync(true);             // frees memory; commands can't run during an update anyway
  streamSsl.stop();
  vTaskDelay(pdMS_TO_TICKS(1000));          // let that memory come back before a new secure connection
  bool done = false;
  for (int round = 0; round < 3 && !done; round++) {   // don't wait an hour for the next chance
    if (round) { Serial.println(">> Trying the download again"); vTaskDelay(pdMS_TO_TICKS(5000)); }
    done = download();
  }
  if (done) {
    p.putLong64("tried", offer.ts);
    p.end();
    Serial.println(">> New firmware installed, restarting");
    vTaskDelay(pdMS_TO_TICKS(300));
    ESP.restart();
  }
  p.putUChar("cuts", cuts);
  p.end();
  updating = false;
  db.get(streamClient, DEVICE_PATH "/command", onCommand, true, "command");
}

// {"developer":true,"pumpMin":12,"cycleMin":60,...}, or null if nothing has been set yet
static void onSettings(AsyncResult& r) {
  onResult(r);
  if (r.isError() || !r.available()) return;
  JsonDocument doc;
  if (deserializeJson(doc, r.to<RealtimeDatabaseResult>().to<const char*>())) return;
  developer = doc["developer"] | false;
  ctl::Plan was = cloudPlan(), plan = ctl::safePlan(doc["pumpMin"] | 0, doc["cycleMin"] | 0);
  if (plan.pumpMin != was.pumpMin || plan.cycleMin != was.cycleMin) {
    planPump = plan.pumpMin; planCycle = plan.cycleMin;
    Preferences p;                           // kept for wake-ups without internet
    p.begin("plan");
    p.putUShort("pump", plan.pumpMin); p.putUShort("cycle", plan.cycleMin);
    p.end();
    Serial.printf(">> New settings: pump %u min, a check every %u min\n", plan.pumpMin, plan.cycleMin);
  }
  settingsRead = true;
}

static void onCommand(AsyncResult& r) {
  onResult(r);
  if (!r.isResult() || !r.available()) return;
  RealtimeDatabaseResult& s = r.to<RealtimeDatabaseResult>();
  if (!s.isStream()) return;
  JsonDocument doc;
  if (deserializeJson(doc, s.to<const char*>()) || !doc.is<JsonObject>()) return;

  const char* id = doc["id"] | "";
  ctl::Action action = ctl::parseAction(doc["action"] | "");
  if (!*id || action == ctl::Action::None || !strcmp(id, lastCommandId)) return;
  strlcpy(lastCommandId, id, sizeof lastCommandId);
  if (!ctl::commandIsFresh(doc["ts"] | (int64_t)0, nowMs(), clockSet())) {
    Serial.println(">> Old web command ignored");
    return;
  }
  CloudCommand c; c.action = action; strlcpy(c.id, id, sizeof c.id);
  xQueueSend(commandQ, &c, 0);
}

static String toJson(const Reading& r, bool live, const char* ackId) {
  JsonDocument d;
  d["ts"][".sv"] = "timestamp";
  // A missing sensor is left out, never sent as 0
  if (r.hasAir)   { d["tempC"] = serialized(String(r.tempC, 1)); d["hum"] = serialized(String(r.hum, 1)); }
  if (r.hasTds)   d["tdsPpm"] = serialized(String(r.tdsPpm, 0));
  if (r.hasWet)   d["wet"] = r.wet;
  if (r.hasPower) { d["busV"] = serialized(String(r.busV, 2)); d["mA"] = serialized(String(r.mA, 1)); d["W"] = serialized(String(r.W, 2)); }
  // The first saved reading after an unplanned start says why, so the page can count power losses
  if (!live && !historySent && strcmp(startedBy, "timer")) d["boot"] = startedBy;
  if (live) {
    d["boot"] = startedBy;
    d["pumpMin"] = r.plan.pumpMin;
    d["cycleMin"] = r.plan.cycleMin;
    if (r.sensorPower) { d["tdsMv"] = serialized(String(r.tdsMv, 0)); d["tdsUpMv"] = serialized(String(r.tdsUpMv, 0)); }
    d["inaOk"] = r.hasPower;
    d["developer"] = r.developer;
    d["nextInS"] = r.nextInS;
    d["pumpUntilS"] = r.pumpUntilS;
    d["relay1"] = r.router;
    d["relay2"] = r.pump;
    d["sensorPower"] = r.sensorPower;
    d["pumpLeftS"] = r.pumpLeftS;
    d["firmware"] = __DATE__ " " __TIME__;
    d["version"] = String(ownMd5).substring(0, 7);
    if (*updateNote) d["update"] = (const char*)updateNote;
    d["rssi"] = WiFi.RSSI();
    d["uptimeS"] = millis() / 1000;
    if (*ackId) d["ackId"] = ackId;
  }
  String out; serializeJson(d, out);
  return out;
}

static void cloudTask(void*) {
  strlcpy(ownMd5, ESP.getSketchMD5().c_str(), sizeof ownMd5);
  if (!connectWifi()) stayOff();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  startOta();

  if (!configured()) {
    status = "Wi-Fi connected; Firebase details missing in secrets.h";
    Serial.println(">> Firebase is not set up yet: fill in secrets.h and upload again");
    for (;;) { if (netOff) stayOff(); handleForget(); ArduinoOTA.handle(); vTaskDelay(pdMS_TO_TICKS(50)); }
  }

  size_t bundleSize = caBundleEnd - caBundleStart;
  ssl.setCACertBundle(caBundleStart, bundleSize);
  streamSsl.setCACertBundle(caBundleStart, bundleSize);
  ssl.setHandshakeTimeout(10);
  streamSsl.setHandshakeTimeout(10);

  initializeApp(client, app, getAuth(userAuth), onResult, "auth");
  app.getApp<RealtimeDatabase>(db);
  db.url(DATABASE_URL);
  streamClient.setSSEFilters("get,put,patch,keep-alive,cancel,auth_revoked");
  db.get(streamClient, DEVICE_PATH "/command", onCommand, true, "command");

  Ack ack = {""};
  uint32_t lastHistory = millis() - HISTORY_EVERY_MS, lastSettings = millis() - SETTINGS_EVERY_MS, lastOffer = 0, offlineSince = 0;
  bool offerAsked = false, announced = false;
  uint32_t installAt = 0;
  for (;;) {
    if (netOff) stayOff();
    handleForget();
    ArduinoOTA.handle();
    app.loop();
    if (WiFi.status() != WL_CONNECTED) {
      status = "Wi-Fi lost, reconnecting";
      if (!offlineSince) offlineSince = millis() | 1;
      else if (millis() - offlineSince > 30000) { WiFi.reconnect(); offlineSince = millis() | 1; }
    } else {
      offlineSince = 0;
      status = app.ready() ? "online" : "signing in to Firebase";
      xQueueReceive(ackQ, &ack, 0);
      if (app.ready() && client.taskCount() < 3 && millis() - lastSettings >= SETTINGS_EVERY_MS) {
        lastSettings = millis();
        db.get(client, DEVICE_PATH "/settings", onSettings, false, "settings");
      }
      if (app.ready() && client.taskCount() < 3 && (!offerAsked || millis() - lastOffer >= UPDATE_CHECK_MS)) {
        offerAsked = true;
        lastOffer = millis();
        db.get(client, DEVICE_PATH "/firmware", onOffer, false, "firmware");
      }
      if (updateWaiting && liveSent && !announced) {    // the readings are sent first, then the page hears why the board goes quiet
        announced = true;
        strlcpy(updateNote, "Installing", sizeof updateNote);
        installAt = livesSent + 2;                      // one may already be on its way without the note
      } else if (updateWaiting && announced && livesSent >= installAt) { installOffer(); announced = false; }
      else if (!updateWaiting) announced = false;
      Reading r;
      // Skip readings while earlier ones are still waiting, so old data can't pile up
      if (app.ready() && client.taskCount() < 3 && xQueueReceive(readingQ, &r, 0) == pdTRUE) {
        db.set<object_t>(client, DEVICE_PATH "/live", object_t(toJson(r, true, ack.id)), onSent, "live");
        if (clockSet() && millis() - lastHistory >= HISTORY_EVERY_MS) {
          lastHistory = millis();
          db.set<object_t>(client, String(DEVICE_PATH "/history/") + String((uint32_t)time(nullptr)), object_t(toJson(r, false, "")), onSent, "history");
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void cloudBegin(bool allowSetup, const char* why) {
  setupAllowed = allowSetup;
  startedBy = why;
  Preferences p;
  p.begin("plan");
  planPump = p.getUShort("pump", 0); planCycle = p.getUShort("cycle", 0);   // 0: the default
  p.end();
  esp_ota_img_states_t state;
  trial = esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK && state == ESP_OTA_IMG_PENDING_VERIFY;
  if (trial) Serial.println(">> Trying new firmware: it is kept once it reaches Firebase");
  readingQ = xQueueCreate(1, sizeof(Reading));
  commandQ = xQueueCreate(4, sizeof(CloudCommand));
  ackQ     = xQueueCreate(1, sizeof(Ack));
  xTaskCreatePinnedToCore(cloudTask, "cloud", 16384, nullptr, 1, nullptr, 0);
}
