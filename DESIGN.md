---
name: Aqua Regen
description: A white page with thin lines and one blue accent, led by one plain-language verdict.
colors:
  paper: "#ffffff"
  ink: "#0f1a2b"
  soft: "#556074"
  old: "#7c8699"
  line: "#e2e6ed"
  wash: "#f4f6fa"
  blue: "#1558e6"
  blue-deep: "#0d3fae"
  warn: "#fff2cc"
  warn-ink: "#5c4200"
  error: "#a3271b"
typography:
  display:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "4.75rem"
    fontWeight: 500
    lineHeight: 1.04
  value:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 400
    lineHeight: 1.15
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 500
    lineHeight: 1.3
  detail:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 400
    lineHeight: 1.5
  chart-label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  tag: "6px"
  control: "8px"
  dialog: "12px"
spacing:
  page: "1120px"
  gutter: "32px"
  gutter-phone: "20px"
  section: "5.5rem"
components:
  button-primary:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.blue-deep}"
  button-plain:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
  button-disabled:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.soft}"
  checks:
    backgroundColor: "{colors.warn}"
    textColor: "{colors.warn-ink}"
    rounded: "{rounded.control}"
---

# Design System: Aqua Regen

## Overview

A white page with plenty of space, thin lines and one blue accent. The user chose this direction, "light and minimal", to replace a dark dashboard. It should read in seconds on a phone or laptop, to visitors as well as the team.

## Colors

- **paper** `#ffffff`: Page background.
- **ink** `#0f1a2b`: Main text, and the "now" mark.
- **soft** `#556074`: Supporting text.
- **old** `#7c8699`: Readings and lines that are out of date.
- **line** `#e2e6ed`: Dividers, grid lines and empty tracks.
- **wash** `#f4f6fa`: Controls that can't be used right now.
- **blue** `#1558e6`: The one accent: links, the main button, the chosen item and every data line.
- **blue-deep** `#0d3fae`: Blue on hover.
- **warn** `#fff2cc`: Background for anything that needs attention.
- **warn-ink** `#5c4200`: Text on warn.
- **error** `#a3271b`: Sign-in errors.

### Named Rules

**The One Accent Rule.** Blue is the only accent. Readings don't get their own colours; their names tell them apart.

**The Yellow Means Act Rule.** The warning colour appears only when someone should do something, and always with words. The demo banner is the one exception.

## Typography

Geist throughout, chosen because the user asked for something minimal. Weight 400 for text and values, 500 for the verdict, headings and buttons. The verdict shrinks with the screen, to 2.6rem at the smallest. Numbers in the readings, chart and table line up (tabular figures).

## Layout

One column, at most 1120px wide. From the top: verdict, five readings in a row, air pump, history chart, then settings and board side by side. Below 980px settings and board stack. Below 720px the readings become two columns with current across the full width, and the pump button fills the width.

## Elevation & Depth

Flat. Thin lines and space separate things. Only the sign-in dialog and the toast have a shadow, because they float over the page.

## Shapes

Buttons, selects and the warning box have 8px corners, small tags 6px and the dialog 12px. Readings are divided by lines, not boxed.

## Components

- **Verdict:** a dot with the link state, the verdict, one line of detail, and a "What to check" link when something is wrong.
- **Readings:** buttons that choose what the history chart shows. The chosen one has a blue line on top and a blue name. Each has a line for its last 24 hours.
- **Air pump:** state, button, and a bar for one cycle: the pump run in blue and a dark mark for now. The button is blue when it can be used, outlined while the pump runs, and grey when it can't be used, with the reason beside it.
- **History chart:** a smooth line that never passes the real readings, with no fill. Gaps in the data stay gaps. Pointer, touch and arrow keys show exact values, and "Show as a table" lists them.
- **Settings:** two selects and a switch. Text beneath says when a change takes effect. They are locked until an operator signs in.
- **Board:** what to check, restarts, Wi-Fi signal and firmware.

**The Real Picture Rule.** Every line and bar shows a real value, saved history or the board's own schedule. None is decoration.

**The Old Data Rule.** When the board is offline, readings and lines turn grey and the chart line is dashed.

## Do's and Don'ts

### Do:

- Open with the verdict: one short sentence that says whether all is well.
- Say when a reading was taken.
- Show sleep as normal, with the time of the next check.
- Write "No reading" when a sensor is missing, and say which wires to check.
- Show what the board confirmed, not what was clicked.

### Don't:

- Don't add gradients, dark panels or a second accent colour.
- Don't put readings in cards.
- Don't label temperature, humidity or dissolved solids good or bad; no target ranges exist.
- Don't give soil moisture a percentage; the sensor only says wet or dry.
- Don't draw cartoons or a picture of the setup.
