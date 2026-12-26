# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Two audiences share one app: the team that built Aqua Regen, checking the system and running the air pump; and judges and visitors seeing it for the first time. Both use phones and laptops.

## Product Purpose
Shows hourly readings from the Aqua Regen hardware and lets approved people run its air pump, set its timing and switch on developer mode. Success: within a few seconds, anyone can tell whether all is well.

## Positioning
The app shows the real board's own readings and confirmed relay states, and says plainly when data is missing or old.

## Operating Context
An ESP32 wakes every hour, switches its router on, publishes readings to Firebase, runs the air pump for 12 minutes and sleeps. While awake it publishes every 2 seconds. Often viewed next to the physical setup. Public at https://aqua-regen.web.app.

## Capabilities and Constraints
- Readings: air temperature, humidity, dissolved solids (TDS), soil wet or dry, current.
- Soil moisture is only wet or dry; there is no percentage.
- The INA226 also measures voltage and power, but its voltage input reads 0 V, so the app shows only current. What its current input is wired to isn't confirmed; show the number without drawing conclusions from it.
- The pump is an air pump: it adds air to the water. It does not water the soil. It runs at every check, whatever the sensors read. Operators can set the run (5 to 15 minutes, normally 12) and the check interval (30 minutes, 1 hour or 2 hours, normally 1 hour).
- While the board sleeps, controls wait for the next wake-up. Being asleep is normal and must not look like a fault.
- Developer mode keeps the board awake for updates over Wi-Fi.
- Viewing is public. Controls need an account with the operator role.
- Static HTML, CSS and JavaScript with no build step, on Firebase Hosting. It can be installed on phones and laptops, and opens without internet to show the last values received.
- Four screens: Home (is all well, the pump, every reading), History, Air pump (the cycle and its two settings), Board (what to check, status, developer mode, account, appearance).
- Undecided: target ranges for temperature, humidity and TDS. Do not label these readings good or bad.
- Undecided: how water physically moves through the setup. Do not draw it.

## Brand Commitments
Name: Aqua Regen. The user rejected the first design as too plain, childish and cartoonish, then replaced the second (a sea chart) with a dark dashboard based on samples they supplied. They rejected a purple gradient and a teal fill on the main tile, and asked for a minimal font. On 26 December 2026 they chose "light and minimal" from three directions, which replaced the dark dashboard. The same day they asked for it to be "like an app not an plain page": the single page became an app with four screens, tabs on a phone and a sidebar on a laptop. It opens in the light theme; dark is a choice under Board.

## Evidence on Hand
Live readings from the board. No photographs, logo, testimonials or performance results exist; do not invent them.

## Product Principles
1. Answer "is all well?" before showing numbers.
2. Never let old or missing data look live.
3. Show what the board confirmed, not what was clicked.
4. A first-time visitor should need no explanation; the team should need no extra steps.
