// Hourly cycle, air pump and web-command rules. Plain C++ with no Arduino calls,
// so the rules can be tested on a computer (see tests/test_control_logic.cpp).
//
// Each check (hourly unless changed on the page): router on -> connect -> send readings -> router off -> air pump -> sleep.
// Developer mode, or the first minutes after power-on, keep the board awake and online.
#pragma once
#include <stdint.h>
#include <string.h>

namespace ctl {

// ---------------- TIMINGS ----------------
constexpr uint32_t CYCLE_MS       = 3600000;  // one wake-up every hour, unless changed on the page
constexpr uint32_t PUMP_RUN_MS    = 720000;   // air pump: 12 minutes, unless changed on the page
constexpr uint32_t PUMP_MAX_MS    = 900000;   // the longest run in any mode
constexpr uint32_t ROUTER_MIN_MS  = 60000;    // router stays on at least this long
constexpr uint32_t CONNECT_MAX_MS = 240000;   // give up on the internet after this, then pump and sleep
constexpr uint32_t POWER_ON_MS    = 600000;   // stay awake after power-on or the EN button
// -----------------------------------------
constexpr int64_t COMMAND_MAX_AGE_MS  = 15000;  // older web commands are ignored
constexpr int64_t COMMAND_MAX_SKEW_MS = 5000;   // allowed clock difference

// What can be changed on the page. Anything else in the database falls back to the default.
struct Plan { uint16_t pumpMin = PUMP_RUN_MS / 60000, cycleMin = CYCLE_MS / 60000; };
inline Plan safePlan(long pumpMin, long cycleMin) {
  Plan p;
  if (pumpMin >= 5 && pumpMin <= long(PUMP_MAX_MS / 60000)) p.pumpMin = pumpMin;
  if (cycleMin == 30 || cycleMin == 60 || cycleMin == 120) p.cycleMin = cycleMin;
  return p;
}

// A power cut during a download restarts the board, which would download again, forever
inline bool mayDownload(uint8_t interrupted) { return interrupted < 3; }

enum class Action : uint8_t { None, PumpOn, PumpOff };
enum class Event : uint8_t { None, PumpStarted, PumpFinished };

inline Action parseAction(const char* s) {
  if (!s) return Action::None;
  if (!strcmp(s, "pump_on"))  return Action::PumpOn;
  if (!strcmp(s, "pump_off")) return Action::PumpOff;
  return Action::None;
}

// ---------------- WATER SENSOR ----------------
// The chip's weak internal pull-up takes an empty pin to the top of the scale, about 3155 mV. The TDS module holds
// it lower: at about 1340 mV with no signal and 2799 mV at its strongest (30 Dec 2026). So this finds a wire that is
// off the pin. A probe that isn't touching the water looks the same as pure water. Not tested: a module without power.
constexpr float EMPTY_PIN_MV = 2950;
inline bool signalConnected(float pulledUpMv) { return pulledUpMv < EMPTY_PIN_MV; }

// D0 is LOW in water. Most of the quick samples must agree, so a short blip on a dry probe isn't "wet".
// A loose D0 wire reads dry, because the pin has a pull-up. Nothing here can tell the two apart.
// Keep it off GPIO35: its HIGH there added 215 to 300 mV to the TDS pin next to it, GPIO32 (30 Dec 2026).
inline bool soilWet(int lowSamples, int samples) { return lowSamples * 2 > samples; }

inline float tdsPpm(float mv, float tempC) {
  float cv = (mv / 1000.0f) / (1.0f + 0.02f * (tempC - 25.0f));
  float t = (133.42f * cv * cv * cv - 255.86f * cv * cv + 857.39f * cv) * 0.5f;
  return t < 0 ? 0 : t;
}

// A command left in the database must never act after a restart or reconnect.
inline bool commandIsFresh(int64_t commandMs, int64_t nowMs, bool clockSet) {
  if (!clockSet) return false;
  int64_t age = nowMs - commandMs;
  return age <= COMMAND_MAX_AGE_MS && age >= -COMMAND_MAX_SKEW_MS;
}

struct Controller {
  bool router = true, online = true;   // `online` false: Wi-Fi is finished until the next wake-up
  bool pump = false, pumpDone = false, developer = false, sensorPower = true;
  bool reporting = true;               // waiting for the readings to reach Firebase
  uint32_t startAt = 0, cycleAt = 0, reportAt = 0, pumpOnAt = 0, stayMs = 0;
  uint32_t cycleMs = CYCLE_MS, pumpMs = PUMP_RUN_MS;

  // poweredOn: started by power, EN or an update, not by the hourly timer.
  // crashed: restarted by a fault or low voltage, possibly caused by the pump, so skip one run.
  void start(uint32_t now, bool poweredOn, bool crashed) {
    startAt = cycleAt = reportAt = now;
    stayMs = poweredOn ? POWER_ON_MS : 0;
    pumpDone = crashed;
  }

  void setPlan(const Plan& p) { cycleMs = p.cycleMin * 60000u; pumpMs = p.pumpMin * 60000u; }

  void setPump(bool on, uint32_t now) {
    if (pump == on) return;   // repeating "on" must not extend the run
    pump = on;
    if (on) pumpOnAt = now; else pumpDone = true;
  }

  // For a firmware update: the pump stops now and still gets its run if the update fails.
  void pausePump() { if (pump) { pump = false; pumpDone = false; } }

  void apply(Action a, uint32_t now) {
    if (a == Action::PumpOn)  setPump(true, now);
    if (a == Action::PumpOff) setPump(false, now);
  }

  // Returns true when developer mode was switched off: the page must hear about it before sleep.
  bool setDeveloper(bool on, uint32_t now) {
    if (on == developer) return false;
    developer = on;
    if (on) return false;
    reporting = true;
    reportAt = now;
    return true;
  }

  // Call often. reported: this wake-up's readings are safely in Firebase.
  // busy: someone is using the Wi-Fi setup page.
  Event tick(uint32_t now, bool reported, bool busy) {
    Event e = Event::None;
    if (pump && now - pumpOnAt >= pumpMs) { setPump(false, now); e = Event::PumpFinished; }
    if (now - cycleAt >= cycleMs) {   // the next check, while awake
      cycleAt = now - cycleAt >= 2 * cycleMs ? now : cycleAt + cycleMs;   // the interval was just shortened: start from now
      pumpDone = false;
    }

    if (reporting) {
      uint32_t waited = now - reportAt;
      if (!(reported && waited >= ROUTER_MIN_MS) && waited < CONNECT_MAX_MS) return e;
      reporting = false;
    }
    if (online && !developer && !busy && now - startAt >= stayMs) online = router = false;
    if (!pump && !pumpDone) { setPump(true, now); e = Event::PumpStarted; }
    return e;
  }

  // How long to sleep, or 0 while there is still something to do.
  uint32_t sleepMs(uint32_t now) const {
    if (online || reporting || pump || !pumpDone) return 0;
    uint32_t used = now - cycleAt;
    return used + 1000 >= cycleMs ? 1000 : cycleMs - used;
  }

  uint32_t nextInS(uint32_t now) const {   // until the next check
    uint32_t used = now - cycleAt;
    return used >= cycleMs ? 0 : (cycleMs - used) / 1000;
  }

  uint32_t pumpLeftS(uint32_t now) const {
    if (!pump) return 0;
    uint32_t ran = now - pumpOnAt;
    return ran >= pumpMs ? 0 : (pumpMs - ran + 999) / 1000;
  }

  // Until this cycle's pump run should be over, including a run that is about to start. 0 if done.
  uint32_t pumpUntilS(uint32_t now) const {
    if (pump) return pumpLeftS(now);
    if (pumpDone) return 0;
    uint32_t waited = now - reportAt, wait = reporting && waited < ROUTER_MIN_MS ? ROUTER_MIN_MS - waited : 0;
    return (wait + pumpMs) / 1000;
  }
};

}  // namespace ctl
