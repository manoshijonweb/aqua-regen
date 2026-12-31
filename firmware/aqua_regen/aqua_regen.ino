/*
  Aqua Regen firmware (built on the "all sensors + relays test" sketch)
  Each check: wakes, switches the router on, sends the readings to Firebase, switches
  the router off, runs the air pump, then sleeps. Relay module is active HIGH.
  A check every hour and 12 minutes of air pump, unless changed on the web page.

  Stays awake for 10 minutes after power-on or the EN button, and for as long as
  developer mode is on (the switch on the web page). Wi-Fi updates need it awake.

  Wi-Fi: on first start join the "AquaRegen-Setup" hotspot on your phone.
  Updates: firmware/update-online.ps1 from anywhere; the board installs it when it wakes.

  Commands (type + Enter, 115200 baud, only while awake):
    2 air pump on/off   1 router relay on/off   0 both relays off
    s sensor power on/off   i rescan I2C   w forget Wi-Fi

  Timings: control_logic.h
*/
#include <Wire.h>
#include <esp_timer.h>
#include <esp_sleep.h>
#include <esp_ota_ops.h>
#include <esp_system.h>
#include <driver/gpio.h>
#include "DHT.h"
#include "INA226.h"
#include "control_logic.h"
#include "cloud.h"

// ---------------- PIN MAP ----------------
#define SENSOR_PWR   27   // transistor switch -> 5 V to the TDS sensor (HIGH = on). The soil sensor runs from 3.3 V
#define TDS_PIN      32   // TDS analog signal (ADC1, works with WiFi on)
#define MOIST_D0     19   // moisture sensor D0 (LOW = wet, HIGH = dry). Not 35: it disturbs the TDS pin beside it
#define DHT_PIN      33   // DHT22 data
#define RELAY1_PIN   23   // relay 1 -> the router that gives this board internet
#define RELAY2_PIN   22   // relay 2 -> air pump (air into the water)
#define INA_SDA      26   // INA226 SDA
#define INA_SCL      25   // INA226 SCL
#define RELAY_ON    HIGH  // tested 2026-12-17: this module turns ON when IN is HIGH
#define RELAY_OFF   LOW
// ------------------------------------------

const float SHUNT_OHMS    = 0.01;  // "R010" = 0.01, "R100" = 0.1
const float MAX_CURRENT_A = 4.0;   // must be <= 0.08192 / SHUNT_OHMS
const float WATER_TEMP_C  = 25.0;  // used if the DHT22 gives no reading
const uint32_t READ_EVERY_MS = 2000, INA_RETRY_MS = 10000;

DHT dht(DHT_PIN, DHT22);
INA226 ina(0x40);
ctl::Controller control;
bool inaOk = false, shownRouter = false, shownPump = false;
uint32_t n = 0, lastRead = 0, lastInaTry = 0;
esp_timer_handle_t pumpCutoff;

// New firmware must prove itself (reach Firebase) before it is kept. See cloud.cpp.
extern "C" bool verifyRollbackLater() { return true; }

// Second, independent pump limit: fires even if loop() is stuck
void cutPump(void*) { digitalWrite(RELAY2_PIN, RELAY_OFF); }

void writeRelays() {
  if (control.router != shownRouter) {
    shownRouter = control.router;
    digitalWrite(RELAY1_PIN, shownRouter ? RELAY_ON : RELAY_OFF);
    Serial.printf(">> Relay 1 (router) %s\n", shownRouter ? "ON" : "OFF");
  }
  if (control.pump != shownPump) {
    shownPump = control.pump;
    esp_timer_stop(pumpCutoff);
    if (shownPump && esp_timer_start_once(pumpCutoff, (uint64_t)(ctl::PUMP_MAX_MS + 2000) * 1000) != ESP_OK) {
      control.setPump(false, millis()); shownPump = false;   // no cut-off, no pump
    }
    digitalWrite(RELAY2_PIN, shownPump ? RELAY_ON : RELAY_OFF);
    Serial.printf(">> Relay 2 (pump) %s\n", shownPump ? "ON" : "OFF");
  }
  digitalWrite(SENSOR_PWR, control.sensorPower);
}

// The ESP32 answers about 142 mV for anything too small to measure, even 0 V, so a raw 0 counts as 0 mV
float readMv(int pin) {
  int v[31];
  for (int i = 0; i < 31; i++) { v[i] = analogRead(pin) ? analogReadMilliVolts(pin) : 0; delay(3); }
  for (int i = 1; i < 31; i++) { int x = v[i], j = i - 1; while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; } v[j + 1] = x; }
  long s = 0; for (int i = 10; i < 21; i++) s += v[i];
  return s / 11.0;
}

bool readSoilWet() {
  int low = 0;
  for (int i = 0; i < 31; i++) { low += digitalRead(MOIST_D0) == LOW; delay(3); }
  return ctl::soilWet(low, 31);
}

void startIna() {
  lastInaTry = millis();
  inaOk = ina.begin();
  if (!inaOk) return;
  ina.setMaxCurrentShunt(MAX_CURRENT_A, SHUNT_OHMS);
  ina.setAverage(INA226_16_SAMPLES);
  ina.setModeShuntBusContinuous();
}

void scanI2C() {
  Serial.print("I2C scan (SDA GPIO26, SCL GPIO25):");
  int k = 0;
  for (uint8_t a = 1; a < 127; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { Serial.printf(" 0x%02X", a); k++; } }
  Serial.println(k ? "" : " nothing found");
  startIna();
  Serial.printf("INA226: %s\n", inaOk ? "ready" : "NOT FOUND");
}

void show() {
  Serial.printf(">> Developer mode %s | Sensor power %s | Relay 1 (router) %s | Relay 2 (pump) %s | Network: %s\n",
                control.developer ? "ON" : "OFF", control.sensorPower ? "ON" : "OFF",
                control.router ? "ON" : "OFF", control.pump ? "ON" : "OFF", cloudStatus());
}

void act(ctl::Action a) { control.apply(a, millis()); writeRelays(); show(); }

void handleSerial(char c) {
  using ctl::Action;
  switch (c) {
    case '1': control.router = !control.router; writeRelays(); show(); break;
    case '2': act(control.pump ? Action::PumpOff : Action::PumpOn); break;
    case '0': control.router = false; act(Action::PumpOff); break;
    case 's': control.sensorPower = !control.sensorPower; writeRelays(); show(); break;
    case 'i': scanI2C(); break;
    case 'w': cloudForgetWifi(); break;
  }
}

void runControl() {
  uint32_t now = millis();
  control.setPlan(cloudPlan());
  if (control.setDeveloper(cloudDeveloper(), now)) cloudClearReported();
  bool wasOnline = control.online;
  ctl::Event e = control.tick(now, cloudReported(), cloudSetupInUse());
  if (wasOnline && !control.online) {
    Serial.println(cloudReported() ? ">> Readings sent, going offline" : ">> No internet this time, going offline");
    cloudStop();
  }
  writeRelays();
  if (e == ctl::Event::PumpStarted)  Serial.println("   (air pump run started)");
  if (e == ctl::Event::PumpFinished) Serial.println("   (air pump run finished)");
}

void readAndReport() {
  Reading r = {};
  r.tempC = dht.readTemperature(); r.hum = dht.readHumidity();
  r.hasAir = !isnan(r.tempC) && !isnan(r.hum);

  if (control.sensorPower) {
    r.tdsMv = readMv(TDS_PIN);
    r.wet = readSoilWet();
    r.hasWet = true;
    gpio_pullup_en((gpio_num_t)TDS_PIN);    // is the signal wire on this pin?
    delay(10);
    r.tdsUpMv = readMv(TDS_PIN);
    gpio_pullup_dis((gpio_num_t)TDS_PIN);
    r.hasTds = ctl::signalConnected(r.tdsUpMv);
    r.tdsPpm = ctl::tdsPpm(r.tdsMv, r.hasAir ? r.tempC : WATER_TEMP_C);
  }

  if (inaOk && !ina.isConnected()) inaOk = false;             // unplugged while running
  if (!inaOk && millis() - lastInaTry > INA_RETRY_MS) startIna();   // plugged in later
  r.hasPower = inaOk;
  if (inaOk) { r.busV = ina.getBusVoltage(); r.mA = ina.getCurrent_mA(); r.W = fabs(r.busV * r.mA / 1000.0); }

  runControl();   // the readings above took ~0.3 s
  r.sensorPower = control.sensorPower; r.developer = control.developer;
  r.router = control.router; r.pump = control.pump; r.pumpLeftS = control.pumpLeftS(millis()); r.pumpUntilS = control.pumpUntilS(millis()); r.nextInS = control.nextInS(millis());
  r.plan = cloudPlan();
  cloudPublish(r);

  Serial.printf("\n#%lu   developer mode %s | relay1 (router) %s | relay2 (pump) %s | network: %s\n", ++n,
                r.developer ? "ON" : "OFF", r.router ? "ON" : "OFF", r.pump ? "ON" : "OFF", cloudStatus());
  if (r.hasAir) Serial.printf("  DHT22    : %.1f C   %.1f %%RH\n", r.tempC, r.hum);
  else Serial.println("  DHT22    : no reading (check data on GPIO33, 3.3 V, pull-up)");
  if (!r.sensorPower) Serial.println("  TDS, moisture: sensor power is OFF");
  else {
    if (r.hasTds) Serial.printf("  TDS      : %5.0f mV  ->  %4.0f ppm\n", r.tdsMv, r.tdsPpm);
    else Serial.println("  TDS      : no reading (check the signal wire on GPIO32)");
    Serial.printf("  Moisture : %s\n", r.wet ? "WET" : "DRY");
  }
  if (r.hasPower) Serial.printf("  INA226   : %6.2f V   %7.1f mA   %5.2f W%s\n", r.busV, r.mA, r.W, r.busV < 0.5 ? "   (0 V: connect VBUS)" : "");
  else Serial.println("  INA226   : not found (check SDA = GPIO26, SCL = GPIO25, 3.3 V, GND)");
}

void setup() {
  // Coming out of sleep: take the pins back while they are still held off
  digitalWrite(RELAY1_PIN, RELAY_OFF); pinMode(RELAY1_PIN, OUTPUT); digitalWrite(RELAY1_PIN, RELAY_OFF);
  digitalWrite(RELAY2_PIN, RELAY_OFF); pinMode(RELAY2_PIN, OUTPUT); digitalWrite(RELAY2_PIN, RELAY_OFF);
  pinMode(SENSOR_PWR, OUTPUT); digitalWrite(SENSOR_PWR, HIGH);
  gpio_deep_sleep_hold_dis();
  for (int pin : {RELAY1_PIN, RELAY2_PIN, SENSOR_PWR}) gpio_hold_dis((gpio_num_t)pin);
  pinMode(MOIST_D0, INPUT_PULLUP);
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);

  esp_timer_create_args_t args = {};
  args.callback = cutPump; args.name = "pump-cutoff";
  ESP_ERROR_CHECK(esp_timer_create(&args, &pumpCutoff));

  Serial.begin(115200);
  delay(1000);
  Serial.println("\n========= Aqua Regen =========");
  Serial.println("2 air pump, 1 router, 0 relays off, s sensor power, i I2C scan, w forget Wi-Fi");
  dht.begin();
  Wire.begin(INA_SDA, INA_SCL);
  Wire.setTimeOut(20);
  scanI2C();

  esp_reset_reason_t why = esp_reset_reason();
  bool hourly = why == ESP_RST_DEEPSLEEP;
  bool crashed = why == ESP_RST_BROWNOUT || why == ESP_RST_PANIC || why == ESP_RST_INT_WDT || why == ESP_RST_TASK_WDT || why == ESP_RST_WDT;
  Serial.printf(">> Started by: %s\n", hourly ? "the timer" : why == ESP_RST_BROWNOUT ? "LOW VOLTAGE (check the power supply); skipping one pump run"
                : crashed ? "a fault; skipping one pump run" : "power-on, EN or an update; staying awake for 10 minutes");
  control.start(millis(), !hourly && !crashed, crashed);
  writeRelays();          // router on
  cloudBegin(!hourly && !crashed, hourly ? "timer" : why == ESP_RST_BROWNOUT ? "voltage" : crashed ? "fault" : why == ESP_RST_SW ? "software" : "power");
  control.setPlan(cloudPlan());
  show();
  enableLoopWDT();   // restart (relays off) if loop() ever hangs
}

// Everything off until the next check. The board restarts from setup() when it wakes.
void goToSleep(uint32_t ms) {
  if (cloudTrial()) {   // new firmware never reached Firebase: go back to the old one
    Serial.println(">> New firmware didn't get online, going back to the previous one");
    Serial.flush();
    esp_ota_mark_app_invalid_rollback_and_reboot();
  }
  Serial.printf(">> Sleeping for %lu minutes\n", (unsigned long)(ms / 60000));
  Serial.flush();
  disableLoopWDT();
  for (int pin : {RELAY1_PIN, RELAY2_PIN, SENSOR_PWR}) {
    digitalWrite(pin, pin == SENSOR_PWR ? LOW : RELAY_OFF);
    gpio_hold_en((gpio_num_t)pin);   // keeps them firmly off while asleep
  }
  gpio_deep_sleep_hold_en();
  esp_sleep_enable_timer_wakeup((uint64_t)ms * 1000);
  esp_deep_sleep_start();
}

void loop() {
  if (cloudUpdating()) {   // the pump may not run while the firmware is being replaced
    control.pausePump();
    writeRelays();
    delay(20);
    return;
  }

  while (Serial.available()) handleSerial(tolower(Serial.read()));

  CloudCommand c;
  while (cloudTakeCommand(c)) {
    Serial.println(">> Web command");
    act(c.action);
    cloudAck(c.id);
    lastRead = millis() - READ_EVERY_MS;   // show the result in the app right away
  }

  runControl();
  if (millis() - lastRead >= READ_EVERY_MS) { lastRead = millis(); readAndReport(); }
  if (uint32_t ms = control.sleepMs(millis())) { if (!cloudUpdating()) goToSleep(ms); }
  delay(5);
}
