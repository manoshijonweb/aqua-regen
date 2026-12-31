// Run: see README, "Tests".
#include "../firmware/aqua_regen/control_logic.h"
#include <initializer_list>
#include <stdio.h>
using namespace ctl;
static int failed = 0, passed = 0;
#define CHECK(x) do { if (x) passed++; else { failed++; printf("FAIL line %d: %s\n", __LINE__, #x); } } while (0)
const uint32_t MIN = 60000, H = CYCLE_MS;

// Ticks once a second; returns when the board may sleep, or `until`.
static uint32_t run(Controller& c, uint32_t from, uint32_t until, uint32_t reportedAt) {
  for (uint32_t t = from; t < until; t += 1000) { c.tick(t, t >= reportedAt, false); if (c.sleepMs(t)) return t; }
  return until;
}

int main() {
  CHECK(CYCLE_MS == 60 * MIN); CHECK(PUMP_RUN_MS >= 10 * MIN && PUMP_RUN_MS <= 15 * MIN);
  CHECK(CONNECT_MAX_MS + PUMP_RUN_MS < CYCLE_MS);

  { // a normal hourly wake-up: router, report, router off, pump, sleep
    Controller c; c.start(0, false, false); CHECK(c.router && c.online && !c.pump);
    c.tick(20000, true, false); CHECK(c.router && !c.pump);            // sent early: router still gets its minute
    CHECK(c.tick(MIN, true, false) == Event::PumpStarted); CHECK(!c.router && !c.online && c.pump); CHECK(c.sleepMs(MIN) == 0);
    CHECK(c.tick(MIN + PUMP_RUN_MS - 1, true, false) == Event::None); CHECK(c.pump);
    CHECK(c.tick(MIN + PUMP_RUN_MS, true, false) == Event::PumpFinished); CHECK(!c.pump);
    CHECK(c.sleepMs(MIN + PUMP_RUN_MS) == H - MIN - PUMP_RUN_MS); }    // wakes exactly one hour after the last wake-up

  { // no internet: give up, still run the pump, still sleep
    Controller c; c.start(0, false, false); uint32_t t = run(c, 0, H, H);
    CHECK(t == CONNECT_MAX_MS + PUMP_RUN_MS); CHECK(!c.router); CHECK(c.sleepMs(t) == H - t); }

  { // slow report
    Controller c; c.start(0, false, false); CHECK(run(c, 0, H, 150000) == 150000 + PUMP_RUN_MS); }

  { // after power-on: awake 10 minutes with the pump running, then finish and sleep
    Controller c; c.start(0, true, false); c.tick(MIN, true, false); CHECK(c.pump && c.online && c.router);
    c.tick(POWER_ON_MS - 1, true, false); CHECK(c.online); c.tick(POWER_ON_MS, true, false); CHECK(!c.online && !c.router && c.pump);
    CHECK(run(c, POWER_ON_MS, H, 0) == MIN + PUMP_RUN_MS); }

  { // someone using the setup page keeps it awake
    Controller c; c.start(0, true, false); c.tick(MIN, true, true); c.tick(POWER_ON_MS + MIN, true, true); CHECK(c.online);
    c.tick(POWER_ON_MS + 2 * MIN, true, false); CHECK(!c.online); }

  { // developer mode: never sleeps, pump still runs once each hour
    Controller c; c.start(0, false, false); CHECK(!c.setDeveloper(true, 5000)); int runs = 0;
    for (uint32_t t = 5000; t < 5 * H; t += 1000) { if (c.tick(t, true, false) == Event::PumpStarted) runs++; CHECK(c.online && c.router); CHECK(c.sleepMs(t) == 0); if (failed) break; }
    CHECK(runs == 5);
    // switched off: the page hears first, then it sleeps until the next hour
    uint32_t t = 5 * H + 30 * MIN; c.tick(5 * H, true, false); c.tick(5 * H + PUMP_RUN_MS, true, false);
    CHECK(c.setDeveloper(false, t)); c.tick(t + 1000, false, false); CHECK(c.online && c.sleepMs(t + 1000) == 0);
    c.tick(t + MIN, true, false); CHECK(!c.online); CHECK(c.sleepMs(t + MIN) == 29 * MIN); CHECK(!c.setDeveloper(false, t)); }

  { // manual pump: same limit, repeats don't extend, stop counts as this hour's run
    Controller c; c.start(0, false, false); c.setDeveloper(true, 0); c.apply(Action::PumpOn, 1000); CHECK(c.pumpLeftS(1000) == 720);
    c.apply(Action::PumpOn, 60000); c.tick(1000 + PUMP_RUN_MS - 1, true, false); CHECK(c.pump); c.tick(1000 + PUMP_RUN_MS, true, false); CHECK(!c.pump);
    c.tick(20 * MIN, true, false); CHECK(!c.pump); c.apply(Action::PumpOn, 21 * MIN); CHECK(c.pump);
    c.apply(Action::PumpOff, 22 * MIN); c.tick(23 * MIN, true, false); CHECK(!c.pump);
    CHECK(c.tick(H, true, false) == Event::PumpStarted); }

  { // restarted by a fault: skip the pump once, so a weak supply can't loop
    Controller c; c.start(0, false, true); uint32_t t = run(c, 0, H, 30000); CHECK(t == MIN); CHECK(!c.pump); CHECK(c.sleepMs(t) == H - MIN); }

  { // an update stops the pump; a failed update gives the run back
    Controller c; c.start(0, true, false); c.tick(MIN, true, false); CHECK(c.pump); c.pausePump(); CHECK(!c.pump && c.router);
    CHECK(c.tick(2 * MIN, true, false) == Event::PumpStarted); c.apply(Action::PumpOff, 3 * MIN); c.pausePump(); CHECK(c.pumpDone); }

  { // what the page is told
    Controller c; c.start(0, false, false); CHECK(c.nextInS(0) == 3600); CHECK(c.pumpUntilS(0) == 780); CHECK(c.pumpUntilS(30000) == 750);
    c.tick(MIN, true, false); CHECK(c.pumpUntilS(MIN) == 720); c.tick(MIN + PUMP_RUN_MS, true, false); CHECK(c.pumpUntilS(MIN + PUMP_RUN_MS) == 0); CHECK(c.nextInS(H - 1) == 0); }

  { // works across the 49-day millis() rollover
    uint32_t s = 0xFFFFFFFFu - 30000; Controller c; c.start(s, false, false); c.tick(s + MIN, true, false); CHECK(c.pump);
    c.tick(s + MIN + PUMP_RUN_MS, true, false); CHECK(!c.pump); CHECK(c.sleepMs(s + MIN + PUMP_RUN_MS) == H - MIN - PUMP_RUN_MS); }

  { // settings from the page: only allowed values get through
    Plan d; CHECK(d.pumpMin == 12 && d.cycleMin == 60);
    CHECK(safePlan(5, 30).pumpMin == 5 && safePlan(5, 30).cycleMin == 30); CHECK(safePlan(15, 120).pumpMin == 15 && safePlan(15, 120).cycleMin == 120);
    for (int bad : {-1, 0, 4, 16, 720, 100000}) CHECK(safePlan(bad, 60).pumpMin == 12);
    for (int bad : {-1, 0, 1, 29, 45, 61, 240}) CHECK(safePlan(12, bad).cycleMin == 60);
    CHECK(CONNECT_MAX_MS + PUMP_MAX_MS < 30 * MIN); }                             // the longest run still fits the shortest cycle

  { // a 5-minute run every 30 minutes
    Controller c; c.start(0, false, false); c.setPlan(safePlan(5, 30)); CHECK(c.pumpUntilS(0) == 360); CHECK(c.nextInS(0) == 1800);
    c.tick(MIN, true, false); CHECK(c.pump && c.pumpLeftS(MIN) == 300); CHECK(c.tick(6 * MIN, true, false) == Event::PumpFinished); CHECK(!c.pump);
    CHECK(c.sleepMs(6 * MIN) == 24 * MIN); }

  { // a 15-minute run every 2 hours, awake: the next run starts at 2 hours, not 1
    Controller c; c.start(0, false, false); c.setPlan(safePlan(15, 120)); c.setDeveloper(true, 0); c.tick(MIN, true, false); CHECK(c.pump);
    c.tick(16 * MIN, true, false); CHECK(!c.pump); c.tick(H, true, false); CHECK(!c.pump); CHECK(c.tick(2 * H, true, false) == Event::PumpStarted); }

  { // changed during a run: shorter ends it, longer extends it, never past the hard limit
    Controller c; c.start(0, false, false); c.tick(MIN, true, false); c.setPlan(safePlan(5, 60)); CHECK(c.tick(7 * MIN, true, false) == Event::PumpFinished);
    Controller k; k.start(0, false, false); k.tick(MIN, true, false); k.setPlan(safePlan(15, 60)); k.tick(15 * MIN, true, false); CHECK(k.pump); k.tick(16 * MIN, true, false); CHECK(!k.pump); }

  { // changed from 2 hours to 30 minutes long after the last check: due now, no burst of catch-up runs
    Controller c; c.start(0, false, false); c.setPlan(safePlan(12, 120)); c.setDeveloper(true, 0); c.tick(MIN, true, false); c.tick(13 * MIN, true, false); CHECK(!c.pump);
    c.setPlan(safePlan(12, 30)); CHECK(c.tick(100 * MIN, true, false) == Event::PumpStarted); CHECK(c.nextInS(100 * MIN) == 1800);
    c.tick(112 * MIN, true, false); CHECK(!c.pump); c.tick(113 * MIN, true, false); CHECK(!c.pump); }

  CHECK(mayDownload(0)); CHECK(mayDownload(2)); CHECK(!mayDownload(3)); CHECK(!mayDownload(200));   // no endless restart loop

  { // water sensor
    CHECK(tdsPpm(0, 25) == 0); CHECK(tdsPpm(-5, 25) == 0);                       // 0 V is 0 ppm
    CHECK(tdsPpm(265, 28.3f) > 95 && tdsPpm(265, 28.3f) < 105); CHECK(tdsPpm(1000, 25) > 360 && tdsPpm(1000, 25) < 375);
    CHECK(tdsPpm(830, 28.3f) > 285 && tdsPpm(830, 28.3f) < 290); CHECK(tdsPpm(2440, 28.3f) > 1105 && tdsPpm(2440, 28.3f) < 1115);
    for (float mv : {1299.0f, 1346.0f, 1376.0f, 1568.0f, 1866.0f, 2799.0f}) CHECK(signalConnected(mv));   // measured: no signal, filtered water, tap water, metal on the pins
    CHECK(!signalConnected(3155)); CHECK(!signalConnected(3000));                // nothing on the pin: the pull-up takes it to the top
    CHECK(soilWet(31, 31)); CHECK(soilWet(16, 31)); CHECK(!soilWet(15, 31)); CHECK(!soilWet(3, 31)); CHECK(!soilWet(0, 31)); }   // a blip isn't water

  CHECK(parseAction("pump_on") == Action::PumpOn); CHECK(parseAction("pump_off") == Action::PumpOff);
  CHECK(parseAction("router_off") == Action::None); CHECK(parseAction("") == Action::None); CHECK(parseAction(nullptr) == Action::None);
  const int64_t T = 1800000000000; CHECK(commandIsFresh(T, T + 15000, true)); CHECK(!commandIsFresh(T, T + 15001, true));
  CHECK(commandIsFresh(T + 5000, T, true)); CHECK(!commandIsFresh(T + 5001, T, true)); CHECK(!commandIsFresh(T, T, false));

  printf("%d passed, %d failed\n", passed, failed);
  return failed ? 1 : 0;
}
