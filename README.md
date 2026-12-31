# Aqua Regen live

An ESP32 wakes every hour, sends its sensor readings to Firebase, runs an air pump for 12 minutes to add air to the water, and goes back to sleep. A web app shows the readings on phones and laptops. Approved people can run the pump while the board is awake, change how long it runs and how often the board checks, and switch on developer mode for updates.

To try the app before setting anything up, run `npx serve web` in this folder and open the address it prints. It shows made-up demo readings until Firebase is configured.

## 1. Set up Firebase

In the [Firebase console](https://console.firebase.google.com):

1. **Create a project.** Google Analytics isn't needed.
2. **Create the database.** Build > Realtime Database > Create database. Choose the nearest location and **locked mode**.
3. **Turn on sign-in.** Build > Authentication > Get started > Email/Password > Enable.
4. **Add two users** under Authentication > Users: one for the ESP32 (for example `device@example.com`) and one for yourself. Use different passwords.
5. **Give them roles.** Copy each user's UID. In Realtime Database > Data, create `roles` and add one entry per user:

   | Key | Value |
   |---|---|
   | the ESP32 user's UID | `device` |
   | your UID | `operator` |

6. **Register the web app.** Project settings > General > Your apps > Web (`</>`). Copy the values it shows into `web/config.js`. If `databaseURL` isn't listed, copy it from the top of the Realtime Database page.

Anyone with the link can view readings. Only users marked `operator` can use the controls.

## 2. Publish the database rules and web app

In a terminal in this folder:

```
npx firebase-tools login
npx firebase-tools deploy --only database,hosting --project YOUR_PROJECT_ID
```

The last line printed is your web address.

### Put it on your phone or laptop

It works in any browser. Installed, it opens full screen with its own icon:

- **Android, or Chrome and Edge on a laptop:** open the web address, go to **Board > Install this app** and choose **Install**.
- **iPhone or iPad:** open it in Safari, then choose **Share > Add to Home Screen**.

Without internet it still opens and shows the last values it received, in grey. New versions arrive by themselves.

## 3. Upload the firmware

1. Open `firmware/aqua_regen/secrets.h` and fill in the API key, database URL, and the ESP32 user's email and password. Set `OTA_PASSWORD` to a long password of your own; it protects updates over Wi-Fi. Don't share this file.
2. Open `firmware/aqua_regen/aqua_regen.ino` in Arduino IDE. Choose the board **ESP32 Dev Module** and the board's COM port.
3. Choose **Tools > Partition Scheme > Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS)**. The firmware doesn't fit the default setting.
4. Upload.

Libraries: DHT sensor library, Adafruit Unified Sensor, INA226 (Rob Tillaart), WiFiManager, FirebaseClient (Mobizt), ArduinoJson.

## 4. Connect the ESP32 to Wi-Fi

1. On your phone, join the Wi-Fi network **AquaRegen-Setup** (password `aquaregen`).
2. A setup page opens. If it doesn't, go to `http://192.168.4.1`.
3. Choose **Configure WiFi**, pick your network and enter its password.

The network must be 2.4 GHz and must not need a browser login page. The ESP32 remembers it. To change it, send `w` in the Serial Monitor. The setup hotspot opens only after power-on or pressing EN, when the saved network can't be joined. It doesn't open when the board wakes from sleep.

Relay 1 switches the router that gives the ESP32 its internet, so choose **that router's** network.

## 5. Update the firmware

### Over the internet, from anywhere

In PowerShell, in this folder:

```
powershell -ExecutionPolicy Bypass -File firmware\update-online.ps1
```

It builds the firmware and uploads it to the database. The board downloads it at its next wake-up, or within a minute if it's awake, then restarts with it. The **Board** screen shows the version the board runs and whether a new one is waiting.

- It needs Node.js and, once, `npx firebase-tools login` with the Google account that owns the Firebase project.
- The board reads its sensors and sends them first, then downloads the update (about 1.4 MB of data) before running the pump.
- **If the new firmware can't reach Firebase,** the board goes back to the previous one by itself and doesn't try that upload again. The app says so. Fix the problem and upload again.
- **If the board loses power during the download,** it tries again when it restarts. After three interrupted downloads it stops trying that upload, and the app says the board kept restarting. If its power is unreliable, update over Wi-Fi instead.
- The uploaded file contains the passwords from `secrets.h`. The database rules let only the board's account read it.

The board must already run firmware that has this feature. Install it once over Wi-Fi or USB, as below.

### Over Wi-Fi, on the same network

The board must be awake, and the computer must be on the same network as the board.

1. Wake the board in one of two ways:
   - **Developer mode:** sign in to the web app and switch it on under **Board**. It takes effect at the next wake-up, then keeps the board awake until you switch it off.
   - **EN button:** press it on the board. The board stays awake for 10 minutes.
2. When the app says **Live**, run:

   ```
   powershell -ExecutionPolicy Bypass -File firmware\update-over-wifi.ps1
   ```

   If `aqua-regen.local` isn't found, add the board's address, for example `-Address 192.168.0.143`. The Serial Monitor prints it after `Wi-Fi connected`.
3. Switch developer mode off so the board can sleep again.

The pump is off during an update. If an update fails, the board keeps the firmware it had.

## Wiring

| Part | ESP32 pin |
|---|---|
| DHT22 data | 33 |
| TDS signal | 32 |
| Moisture D0 | 19 |
| Sensor power switch | 27 |
| Relay 1, router | 23 |
| Relay 2, air pump | 22 |
| INA226 SDA | **26** |
| INA226 SCL | **25** |

- **Power the soil sensor from 3.3 V, not 5 V.** Its D0 wire carries the same voltage, and the ESP32's pins take 3.3 V at most.
- **Keep D0 off pin 35.** There it disturbs the TDS pin beside it, and dissolved solids reads about 70 to 110 ppm too high whenever the soil is dry.

## What happens at each check

1. The board wakes and switches the router on.
2. It connects and sends its readings. The router stays on for at least 1 minute. If the board can't connect within 4 minutes, it carries on without sending.
3. The router goes off and the air pump runs for 12 minutes.
4. The board sleeps until one hour after it last woke.

Signed-in operators can change both times on the **Air pump** screen:

| Setting | Choices | Normal |
|---|---|---|
| Air pump time | 5 to 15 minutes | 12 minutes |
| Check the sensors | every 30 minutes, hour or 2 hours | every hour |

The board picks up a change within seconds if it's awake, or at its next wake-up. It remembers the settings when it has no internet.

- **After power-on or EN,** the board stays awake for 10 minutes.
- **In developer mode,** the board and router stay on, and the pump still runs at each check.
- **The pump button** in the app works only while the board is awake. The pump never runs longer than 15 minutes at a time.
- **After a crash or a drop in power,** the board skips one pump run.
- Web commands older than 15 seconds are ignored.

The other timings are at the top of `firmware/aqua_regen/control_logic.h`.

## If something is wrong

Open the Serial Monitor at 115200 baud. Each report ends its first line with `network:` and the current state.

| What you see | What to check |
|---|---|
| `To choose a Wi-Fi network` and no saved network | Do step 4 |
| `Could not join saved Wi-Fi` with `AUTH_EXPIRE` or `ASSOC_EXPIRE` | Restart the router. Try another USB cable and port, and unplug the relay module while testing. Keep metal and wires away from the ESP32's antenna |
| `Could not join saved Wi-Fi` with `4WAY_HANDSHAKE_TIMEOUT` every time | The Wi-Fi password may have changed. Do step 4 |
| `Firebase details missing` | Fill in `secrets.h` and upload again |
| Stays on `signing in to Firebase` | API key, device email and password |
| Firebase error mentioning permission | The ESP32 user's `device` role, and that the rules were deployed |
| The app says the board missed its check | Power to the board, and that the router has internet |
| `aqua-regen.local` not found, or the update gets no answer | The board is asleep. Wake it as in step 5, or use the update over the internet |
| Soil moisture says "Wet" while its probe is dry | The soil sensor's 3.3 V and GND wires, then the small dial on its board |
| Soil moisture says "Dry" while its probe is wet | The D0 wire is loose, or still on 35. Move it to 19 |
| Dissolved solids says "No reading" | The TDS signal wire on 32 |
| Dissolved solids stays at "Below 55 ppm" | This is normal for filtered water. In other water, clean the probe's two metal pins and cover them fully. Then lay metal across both pins: the reading should jump to about 1,100 ppm. If it doesn't, check the TDS board's power light, its GND and the probe's plug |
| The app says the board keeps restarting | A stronger 5 V supply or another cable. Restarts from installing firmware aren't counted |
| `INA226: NOT FOUND` | SDA on 26, SCL on 25, 3.3 V and GND |

## The web app's files

Everything is in `web/`: plain HTML, CSS and JavaScript, with no build step. When you add a file there, also add it to the list at the top of `web/sw.js` so it works offline; a test checks this. The font is [Geist](https://github.com/vercel/geist-font), used under the SIL Open Font License.

To see it with made-up readings, add `?demo=1` to the address. `web/source-demo.js` lists the states you can show.

## Tests

```
node --test tests/model.test.mjs
clang++ -std=c++17 tests/test_control_logic.cpp -o control_test.exe && ./control_test.exe
```

The database rules test needs Java and these packages:

```
npm install --no-save firebase firebase-tools @firebase/rules-unit-testing
npx firebase emulators:exec --only database --project demo-aqua "node --test tests/rules.test.mjs"
```
