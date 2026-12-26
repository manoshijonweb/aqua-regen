---
name: Aqua Regen
description: A dark dashboard of rounded tiles, led by one plain-language verdict.
colors:
  ink: "#0e1122"
  side: "#161a31"
  panel: "#1a1f3a"
  raised: "#262c4e"
  line: "#343b62"
  text: "#f4f5ff"
  soft: "#b3b9da"
  rest: "#7681bb"
  cyan: "#20dfe0"
  blue: "#5b9bff"
  violet: "#a98bff"
  pink: "#f06bdc"
  orange: "#ff9345"
  green: "#41dd9a"
  amber: "#ffc85a"
  action: "#6d3fe0"
  night: "#06122b"
typography:
  display:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "3.1rem"
    fontWeight: 600
    lineHeight: 1.1
  value:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.25
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.1rem"
    fontWeight: 500
    lineHeight: 1.5
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 500
    lineHeight: 1.5
  chart-label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  row: "10px"
  small-tile: "16px"
  tile: "22px"
  shell: "32px"
  pill: "999px"
spacing:
  gap: "20px"
  gap-phone: "14px"
  tile: "1.4rem 1.5rem"
components:
  tile:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.tile}"
    padding: "{spacing.tile}"
  button-pump:
    textColor: "{colors.night}"
    rounded: "{rounded.pill}"
    height: "54px"
  button-pump-running:
    backgroundColor: "#ffffff"
    textColor: "{colors.night}"
  button-pump-disabled:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.soft}"
  segmented-selected:
    backgroundColor: "{colors.action}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
---

# Design System: Aqua Regen

## Overview

A dark dashboard based on samples the user supplied: a sidebar, rounded navy tiles and a few bright accents. It should read in seconds on a phone or laptop, to visitors as well as the team.

## Colors

- **ink** `#0e1122`: Page ground inside the shell.
- **side** `#161a31`: Sidebar.
- **panel** `#1a1f3a`: Every tile.
- **raised** `#262c4e`: Buttons, rows, hover.
- **line** `#343b62`: Grid lines and empty tracks.
- **text** `#f4f5ff`: Main text.
- **soft** `#b3b9da`: Supporting text.
- **rest** `#7681bb`: Sleep on the hour dial.
- **cyan** `#20dfe0`: Dissolved solids; sending readings.
- **blue** `#5b9bff`: Humidity.
- **violet** `#a98bff`: Selected text. Not used for a reading.
- **pink** `#f06bdc`: Air pump.
- **orange** `#ff9345`: Air temperature.
- **green** `#41dd9a`: Soil moisture; live.
- **amber** `#ffc85a`: Warnings; current.
- **action** `#6d3fe0`: Chosen option in a segmented control.
- **night** `#06122b`: Text on bright fills.
- **Bright gradient** `#1fe2d6` to `#4a97fb`: the dissolved solids tile and the available pump button.

### Named Rules

**The One Bright Tile Rule.** Only dissolved solids has a gradient fill. Every other tile is panel navy.

**The Same Colour Rule.** A colour means the same thing on its tile, chart, dial and legend. Pink is the air pump on both the dial and the progress bar.

## Typography

Geist throughout, a plain sans-serif chosen because the user asked for something minimal. Three weights: 400 for text, 500 for labels and headings, 600 for the verdict and values. Numbers in charts and tables line up (tabular figures).

## Layout

A 212px sidebar and a 12-column grid with 20px gaps. From the top: verdict (8) and hour dial (4); readings across the full width; history (8) and weekly bars (4); controls (5) and log (7). Below 1180px the sidebar becomes a top bar. Below 720px everything stacks and the section links are hidden.

## Elevation & Depth

Flat. Tiles stand out by tone, not shadow. Only the toast has a shadow.

## Shapes

Tiles have 22px corners, small reading tiles 16px, and the outer shell 32px. Buttons and status labels are pills.

## Components

- **Verdict tile:** status label, verdict, one line of detail, pump button. The button is the bright gradient when it can be used, white while the pump runs, and quiet navy when it can't be used, with the reason beside it.
- **Hour dial:** 60 marks, one per minute: cyan for sending, pink for the air pump, blue-grey for sleep. A white pointer shows now.
- **Reading tiles:** buttons that choose what the history chart shows; the chosen one has a border. Dissolved solids and current have a 24-hour line, temperature a 0 to 50 °C gauge, humidity a ring, and soil 12 hourly blocks, filled when wet. All five are the same size on a laptop; on a phone, current takes the full width.
- **History chart:** a smooth line that never passes the real readings, over a fading fill. Gaps in the data stay gaps. Pointer, touch and arrow keys show exact values.
- **Weekly bars:** how many hours of each day have readings, out of 24.
- **Developer mode:** an Off and On pair. Text beneath says when the change takes effect.

**The Real Picture Rule.** Every small drawing in a tile shows a real value or saved history. None is decoration.

**The Old Data Rule.** Offline turns readings and the chart grey and dashes the chart line.

## Do's and Don'ts

### Do:

- Open with the verdict: one short sentence that says whether all is well.
- Give each reading its own colour and use it everywhere that reading appears.
- Say when a reading was taken, and turn its colours grey when it is old.
- Show sleep as normal, with the time of the next check.
- Write "No reading" when a sensor is missing.

### Don't:

- Don't fill the main tile with a gradient or a strong colour; the user rejected purple and teal there.
- Don't add a second bright tile beside dissolved solids.
- Don't label temperature, humidity or dissolved solids good or bad; no target ranges exist.
- Don't give soil moisture a percentage; the sensor only says wet or dry.
- Don't draw cartoons or a picture of the setup.
