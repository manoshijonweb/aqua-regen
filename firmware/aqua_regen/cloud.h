// Wi-Fi and Firebase. Runs in its own task, so a slow or missing network
// never delays the sensors, the relays or the pump limit.
#pragma once
#include <Arduino.h>
#include "control_logic.h"

struct Reading {
  bool  hasAir;    float tempC, hum;        // DHT22
  bool  hasTds;    float tdsMv, tdsUpMv, tdsPpm;   // tdsUpMv: the same pin with a weak pull-up
  bool  hasWet, wet;
  bool  hasPower;  float busV, mA, W;       // INA226
  bool  sensorPower, router, pump, developer;
  uint32_t pumpLeftS, pumpUntilS, nextInS;   // the plan, so the page can show it while the board sleeps
  ctl::Plan plan;                            // the settings in use
};

struct CloudCommand { ctl::Action action; char id[40]; };

// allowSetup: may open the phone setup hotspot. startedBy: "timer", "power", "software", "voltage" or "fault"
void cloudBegin(bool allowSetup, const char* startedBy);
ctl::Plan cloudPlan();                           // pump minutes and check interval from the page, kept while asleep
void cloudPublish(const Reading& r);             // newest reading wins, never waits
bool cloudTakeCommand(CloudCommand& out);        // true if a fresh web command arrived
void cloudAck(const char* id);                   // reported with the next reading
void cloudForgetWifi();                          // erase saved Wi-Fi and restart
const char* cloudStatus();
bool cloudDeveloper();                           // the developer switch on the web page
bool cloudReported();                            // readings, history and the switch have all gone through
void cloudClearReported();                       // ask for a new confirmation
bool cloudSetupInUse();                          // a phone is on the setup hotspot
void cloudStop();                                // Wi-Fi off until the next wake-up
bool cloudUpdating();                            // true while new firmware arrives
bool cloudTrial();                               // running new firmware that hasn't proved itself yet
