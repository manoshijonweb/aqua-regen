# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Two audiences share one page: the team that built Aqua Regen, checking the system and running the air pump; and judges and visitors seeing it for the first time. Both use phones and laptops.

## Product Purpose
Shows hourly readings from the Aqua Regen hardware and lets approved people run its air pump and switch on developer mode. Success: within a few seconds, anyone can tell whether all is well.

## Positioning
The page shows the real board's own readings and confirmed relay states, and says plainly when data is missing or old.

## Operating Context
An ESP32 wakes every hour, switches its router on, publishes readings to Firebase, runs the air pump for 12 minutes and sleeps. While awake it publishes every 2 seconds. Often viewed next to the physical setup. Public at https://aqua-regen.web.app.

## Capabilities and Constraints
- Readings: air temperature, humidity, dissolved solids (TDS), soil wet or dry, voltage, current, power.
- Soil moisture is only wet or dry; there is no percentage.
- The INA226 power monitor is currently not detected, so power, voltage and current show "No reading".
- The pump is an air pump: it adds air to the water. It does not water the soil. It runs for 12 minutes every hour, whatever the sensors read.
- While the board sleeps, controls wait for the next wake-up. Being asleep is normal and must not look like a fault.
- Developer mode keeps the board awake for updates over Wi-Fi.
- Viewing is public. Controls need an account with the operator role.
- Static HTML, CSS and JavaScript with no build step, on Firebase Hosting.
- Undecided: target ranges for temperature, humidity and TDS. Do not label these readings good or bad.
- Undecided: how water physically moves through the setup. Do not draw it.

## Brand Commitments
Name: Aqua Regen. The user rejected the first design as too plain, childish and cartoonish, then replaced the second (a sea chart) with a dark dashboard based on samples they supplied. They rejected a purple gradient and a teal fill on the main tile, and asked for a minimal font.

## Evidence on Hand
Live readings from the board. No photographs, logo, testimonials or performance results exist; do not invent them.

## Product Principles
1. Answer "is all well?" before showing numbers.
2. Never let old or missing data look live.
3. Show what the board confirmed, not what was clicked.
4. A first-time visitor should need no explanation; the team should need no extra steps.
