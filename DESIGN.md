---
name: Aqua Regen
description: A light, quiet app led by one plain-language verdict and a dial that shows the current cycle.
colors:
  ground: "#edf1f7"
  panel: "#ffffff"
  press: "#f3f6fb"
  ink: "#0f1a2b"
  soft: "#536077"
  old: "#626e82"
  line: "#dfe5ee"
  track: "#dde4ee"
  mark: "#a9b4c6"
  edge: "#7c8699"
  blue: "#1558e6"
  blue-deep: "#0d3fae"
  tint: "#e4ecfd"
  warn: "#fff0c4"
  warn-ink: "#5c4200"
  error: "#a3271b"
  dark-ground: "#0c121d"
  dark-panel: "#161f2e"
  dark-ink: "#eef2f9"
  dark-soft: "#a7b3c7"
  dark-track: "#2a3750"
  dark-blue: "#7facff"
  dark-fill: "#2b66e8"
  dark-warn: "#3b300f"
  dark-warn-ink: "#ffe19a"
typography:
  title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  dial:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  value:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "-0.02em"
  heading:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.45
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  support:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  chart-label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  choice: "9px"
  group: "12px"
  control: "13px"
  panel-phone: "18px"
  panel: "22px"
spacing:
  gutter-phone: "20px"
  gap: "18px"
  panel: "24px"
  tab-bar: "60px"
  rail: "96px"
  sidebar: "236px"
components:
  button-primary:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    height: "50px"
  button-primary-hover:
    backgroundColor: "{colors.blue-deep}"
  button-plain:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
  button-disabled:
    backgroundColor: "{colors.press}"
    textColor: "{colors.soft}"
  tab-current:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.blue}"
    rounded: "{rounded.group}"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  alert:
    backgroundColor: "{colors.warn}"
    textColor: "{colors.warn-ink}"
    rounded: "{rounded.control}"
---

# Design System: Aqua Regen

## Overview

An app, not a page: four screens, reached from tabs on a phone and a sidebar on a laptop, each made to fit the window. The user chose "light and minimal", then asked for it to be "like an app not an plain page". It should read in seconds, to visitors as well as the team.

The dial is the one thing to remember. One turn is one cycle, from one sensor check to the next, with the air pump's run in blue and a dark mark for now.

## Colors

- **ground** `#edf1f7`: Behind everything.
- **panel** `#ffffff`: Panels, the tab bar and the current tab.
- **press** `#f3f6fb`: A row under the pointer or finger, and buttons that can't be used now.
- **ink** `#0f1a2b`: Main text, the mark for now, and the toast.
- **soft** `#536077`: Supporting text.
- **old** `#626e82`: Values and lines that are out of date.
- **line** `#dfe5ee`, **track** `#dde4ee`, **mark** `#a9b4c6`, **edge** `#7c8699`: Dividers, empty tracks, small marks, and control outlines.
- **blue** `#1558e6`: The one accent: the current tab, the main button, the pump's run and every data line. `#0d3fae` under the pointer.
- **tint** `#e4ecfd`: Time the soil was wet, on its chart.
- **warn** `#fff0c4` with **warn-ink** `#5c4200`: Anything that needs attention.
- **error** `#a3271b`: Sign-in errors.

The dark theme uses the same names with their own values. It has two blues: a pale one for lines and text, a deeper one behind white button text. The app opens in light. People choose dark, or to follow their device, under Board.

### Named Rules

**The One Accent Rule.** Blue is the only accent. Readings don't get their own colours; their names tell them apart.

**The Yellow Means Act Rule.** The warning colour appears only when someone should do something, and always with words. The demo banner is the one exception.

## Typography

Geist throughout, chosen because the user asked for something minimal. 400 for text, 500 for values and buttons, 600 for titles and the number in the dial. On a phone, titles are 1.75rem and values 1.25rem. Numbers line up in charts and tables (tabular figures). Large numbers use normal figures, because the wide 1 looks like another font.

## Layout

- **Phone, under 720px:** a bar on top, tabs below, one column. Home fits one window without scrolling when nothing is wrong.
- **From 720px:** the tabs become a 96px rail on the left.
- **From 1100px:** a 236px sidebar. Home puts the readings beside the dial and fills the height. Air pump and Board use two columns.
- **Room to spare or room to save:** on a tablet held upright the rows and dial grow. On a phone held sideways the rail tightens.

## Elevation & Depth

Flat. Panels stand out from the ground by colour alone. Only things that float have a shadow: the sign-in sheet, the toast, and the moving part of a slider, switch or choice.

## Shapes

Panels have 22px corners (18px on a phone), buttons 13px, groups of choices 12px with 9px inside. The dial is the only circle of its size.

## Motion

Motion shows where something came from. Tapping a reading makes its small line grow into the full chart; going back shrinks it. Other screens cross-fade in 0.18s. The sign-in sheet rises from below. The mark on the dial pulses only while the pump is on. With reduced motion turned on, none of this moves.

## Components

- **Verdict:** Home's title: whether all is well, with a line or two of detail, and a yellow link to what to check when there is something.
- **Dial:** the cycle. Small on Home with the pump button; large on Air pump, with clock times around it. While the pump-time slider moves, a paler blue shows the run it would give.
- **Readings:** one row each: name, a line for the last 24 hours (or 6 on a new setup), value, arrow. The whole row opens that reading's history.
- **History chart:** a smooth line that never passes the real readings, with every peak and dip kept. Gaps in the data stay gaps. Soil is drawn as steps, with wet time filled. Pointer, touch and arrow keys show exact values. The lowest, highest and latest are written below, and "Show as a table" lists the points drawn.
- **Pump button:** blue when it can be used, outlined while the pump runs, grey when it can't be used, with the reason below. It says "Starting" or "Stopping" until the board confirms.
- **Choices:** a group with the chosen one raised. Used for the reading, the time range, the check interval and the theme.
- **Schedule:** a slider and a group of choices. Text beneath says when a change takes effect. Locked until an operator signs in.
- **Board:** what to check, status, developer mode, and this app: account, appearance, install.
- **Link state:** a dot and one word on every screen. A filled dot means live, a ring means asleep, and yellow means offline.

**The Real Picture Rule.** Every line and arc shows a real value, saved history or the board's own schedule. None is decoration.

**The Old Data Rule.** When the readings are out of date, values and lines turn grey, the chart line is dashed, and the time they were measured is shown.

## Do's and Don'ts

### Do:

- Open with the verdict: one short sentence that says whether all is well.
- Say when a reading was taken.
- Show sleep as normal, with the time of the next check.
- Write "No reading" when a sensor is missing, and say which wires to check.
- Show what the board confirmed, not what was clicked.
- Say whether the board or this device is offline. They need different fixes.
- Give a lost connection 5 seconds to come back before calling it offline.
- Keep the verdict about whether all is well, even while the pump runs.

### Don't:

- Don't add gradients, a second accent colour, or a coloured fill behind the dial.
- Don't put each reading in its own card.
- Don't label temperature, humidity or dissolved solids good or bad; no target ranges exist.
- Don't give soil moisture a percentage; the sensor only says wet or dry.
- Don't draw cartoons or a picture of the setup.
