# Aqua Regen Live Implementation Plan

> **Partly replaced on 2026-12-17.** The system now works on an hourly cycle with an air pump and deep sleep, and has no automatic watering. `README.md` describes how it works now.

**Goal:** Firmware that publishes all sensors to Firebase, and a live web app that shows them and controls the relays.

**Architecture:** The ESP32 runs sensors, relays and safety limits in `loop()` on core 1. Wi-Fi and Firebase run in their own task on core 0, so a slow network can never delay switching the pump off. The web app is static and listens to Realtime Database.

**Tech stack:** Arduino ESP32 core 3.3.11, FirebaseClient 2.2.13, WiFiManager, DHT sensor library, INA226 (Rob Tillaart); Firebase JS SDK, no build step.

**Spec:** `docs/superpowers/specs/2026-12-17-aqua-regen-live-design.md`

**Execution:** inline in this session. The folder is not a git repository, so there are no commit steps.

## Global constraints
- Pins: sensor power 27, TDS 32, moisture D0 35, DHT 33, relay1 23, relay2 22, SDA 26, SCL 25. Relays active HIGH.
- Pump max 30 s in every mode; auto rest 5 min; router 1 min on, 1 hour off in auto.
- Live every 2 s, history every 60 s. A missing sensor is omitted, never 0.

## Data contract
`/devices/aqua-regen-1/`
- `live`: `ts` (server ms), `tempC`, `hum`, `tdsMv`, `tdsPpm`, `wet`, `busV`, `mA`, `W`, `inaOk`, `mode` (`manual`|`auto`), `relay1`, `relay2`, `sensorPower`, `pumpLeftS`, `restLeftS`, `firmware`, `rssi`, `uptimeS`, `ackId`, `ackResult`
- `history/{epochSeconds}`: `ts` (ms), `tempC`, `hum`, `tdsPpm`, `wet`, `busV`, `mA`, `W`
- `command`: `id`, `action` (`pump_on|pump_off|router_on|router_off|auto|manual`), `ts` (server ms), `uid`

`/roles/{uid}`: `device` or `operator`, set only in the Firebase console.

## Review focus
1. Command left in the database before a restart: ignored (older than 15 s, or clock not set).
2. Internet lost while the pump runs: still stops at 30 s.
3. DHT22 or INA226 missing: field absent, app shows "No reading".
4. Board unplugged: app shows offline within about 10 s.
5. `millis()` rollover after 49 days: timers still correct.

## Tasks
- [ ] **1. Control logic** `firmware/aqua_regen/control_logic.h` (pure C++), tests in `tests/test_control_logic.cpp`. Covers focus 1, 2, 5 plus every auto-mode rule. Tests first.
- [ ] **2. Firmware** `firmware/aqua_regen/{aqua_regen.ino,cloud.h,cloud.cpp,secrets.example.h}`. Done when it compiles and the board reports sensors over serial.
- [ ] **3. Database rules** `database.rules.json`, `firebase.json`. Public read of live/history; only `device` writes readings; only `operator` writes commands.
- [ ] **4. Web app** `web/{index.html,styles.css,app.js,model.js,config.js}`, tests in `tests/model.test.mjs` (offline detection, missing values, formatting). Includes a labelled demo mode.
- [ ] **5. Verify and document** browser check at phone and laptop widths, `README.md` with Firebase setup steps.
