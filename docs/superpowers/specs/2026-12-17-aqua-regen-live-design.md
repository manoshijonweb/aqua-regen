# Aqua Regen Live: design

> **Partly replaced on 2026-12-17.** The system now works on an hourly cycle with an air pump and deep sleep, and has no automatic watering. `README.md` describes how it works now.

Approved 2026-12-17.

## Intent
Turn the "all sensors + relays test" sketch into firmware that publishes every reading to Firebase, with a web app showing the readings live and letting signed-in users control the relays. Assumed purpose: remote monitoring and demonstration.

## Goals
- Firmware keeps the sketch's pins, calibration, serial commands and auto-mode rules.
- Readings are published every 2 s. Wi-Fi and Firebase reconnect without a restart.
- Auto-watering, the pump limit and serial commands work with no internet.
- Wi-Fi is set from a phone through an `AquaRegen-Setup` hotspot.
- Web app (phone and laptop): live gauges, wet/dry indicator, power panel, per-sensor history, obvious offline state.
- Signed-in users can set manual/auto and switch both relays.

## Non-goals
- Moisture percentage (only D0 is wired), several devices, native apps, alerts.

## Must not happen
- Old numbers looking live.
- The pump running past 30 s (changed from 20 s at the user's request), in any mode, for any reason including lost internet.
- An old web command switching the pump on after a restart or reconnect.
- Passwords in source files that get shared.

## Facts
- Board: ESP32-D0WD-V3, 4 MB flash, 2.4 GHz Wi-Fi only.
- INA226: SDA = GPIO26, SCL = GPIO25 (the code). The sketch's "not found" text had these reversed; fix it.
- Relay module is active HIGH (tested on the board). Both relays are off at startup.
- Relay 1 ("router") is not the ESP32's internet router, so it keeps an auto cycle: 1 min on, 1 hour off.

## Approaches considered
1. **Firebase Realtime Database, Auth and Hosting (chosen).** Pushes changes to the browser, no server to run.
2. Firestore: billed per write, a poor fit for a reading every 2 s.
3. Web page served by the ESP32: no Firebase, and local network only.

## Builder's calls
- A missing or failed sensor is published as absent, never as 0.
- History is one point every 60 s; the live value updates every 2 s.
- The device has its own Firebase account; only it may write readings.
- Public can view readings; controlling needs an account created in the Firebase console (no public sign-up).
