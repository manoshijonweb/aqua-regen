// Copy this file to "secrets.h" and fill it in. Never share secrets.h.
// Wi-Fi details do NOT go here: set them from your phone (see README).
#pragma once
#define FIREBASE_API_KEY   "YOUR_API_KEY"        // Project settings > General > Web API key
#define DATABASE_URL       "YOUR_DATABASE_URL"   // https://....firebaseio.com or .firebasedatabase.app
#define DEVICE_EMAIL       "YOUR_DEVICE_EMAIL"   // the ESP32's own Firebase account
#define DEVICE_PASSWORD    "YOUR_DEVICE_PASSWORD"
#define OTA_PASSWORD       "YOUR_UPDATE_PASSWORD"   // needed to update the firmware over Wi-Fi
#define SETUP_AP_PASSWORD  "aquaregen"           // password of the AquaRegen-Setup hotspot (8+ characters)
