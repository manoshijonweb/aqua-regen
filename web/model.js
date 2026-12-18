// Pure rules for what the page says. No browser or Firebase calls, so it can be tested.
export const OFFLINE_AFTER_MS = 10000;
export const WAKE_GRACE_MS = 600000; // a wake-up this late counts as missed
export const GAP_MS = 5400000; // hourly points are joined; a missed hour is drawn as a gap

// span: the smallest range a chart may show, so sensor noise never looks like a swing
export const METRICS = {
  tempC:  { name: "Air temperature", unit: "°C",  digits: 1, min: 0, span: 4 },
  hum:    { name: "Humidity",        unit: "%",   digits: 0, min: 0, span: 20 },
  wet:    { name: "Soil moisture",   unit: "",    digits: 0, min: 0, span: 1 },
  tdsPpm: { name: "Dissolved solids", unit: "ppm", digits: 0, min: 0, span: 40 },
  W:      { name: "Power",           unit: "W",   digits: 2, min: 0, span: 2 },
  busV:   { name: "Voltage",         unit: "V",   digits: 2, min: 0, span: 2 },
  mA:     { name: "Current",         unit: "mA",  digits: 0, min: 0, span: 200 },
};

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export function readMetric(key, live) {
  const m = METRICS[key];
  const v = live?.[key];
  if (key === "wet") {
    return typeof v === "boolean"
      ? { ok: true, text: v ? "Wet" : "Dry", unit: "" }
      : { ok: false, text: "No reading", unit: "" };
  }
  if (!isNum(v)) return { ok: false, text: "No reading", unit: "" };
  return { ok: true, text: v.toFixed(m.digits), unit: m.unit };
}

const num = (v) => isNum(v) ? v : 0;
export const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const duration = (s) => s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`;

// The board's own plan, sent with its last readings: when it wakes next, and when the pump run ends.
export const wakeAt = (live) => isNum(live?.nextInS) && live.developer !== true ? live.ts + live.nextInS * 1000 : null;
export const pumpEnd = (live) => isNum(live?.ts) ? live.ts + num(live.pumpUntilS) * 1000 : 0;

export function linkState({ live, now, browserOnline }) {
  if (!browserOnline) return { state: "offline", text: "This page has lost its connection. Reconnecting." };
  if (live === undefined) return { state: "waiting", text: "Connecting" };
  if (!live || !isNum(live.ts)) return { state: "offline", text: "No readings received from the ESP32 yet" };
  const age = now - live.ts, wake = wakeAt(live);
  if (age <= OFFLINE_AFTER_MS) return { state: "live", text: "Live" };
  if (wake !== null && now <= wake + WAKE_GRACE_MS) {
    return { state: "asleep", text: now < wake ? `Asleep until about ${clock(wake)}` : "Waking up" };
  }
  return { state: "offline", text: `ESP32 offline. Last reading ${ago(age)}` };
}

export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

// Splits history into runs so missing time is never joined by a line.
export function segments(points, key) {
  const out = [];
  let run = [];
  for (const p of points) {
    const v = key === "wet" ? (typeof p.wet === "boolean" ? Number(p.wet) : null) : p[key];
    if (!isNum(v)) { if (run.length) out.push(run); run = []; continue; }
    if (run.length && p.ts - run[run.length - 1].ts > GAP_MS) { out.push(run); run = []; }
    run.push({ ts: p.ts, v });
  }
  if (run.length) out.push(run);
  return out;
}

export function niceScale(min, max, floor, span = 2) {
  if (max - min < span) {
    const mid = (min + max) / 2, low = min >= floor ? Math.max(floor, mid - span / 2) : mid - span / 2;
    min = Math.min(min, low);
    max = Math.max(max, low + span);
  }
  const step0 = (max - min) / 4;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
  let lo = Math.floor(min / step) * step;
  if (lo < floor && min >= floor) lo = floor;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let i = 0; lo + i * step <= hi + step / 1e6; i++) ticks.push(Number((lo + i * step).toPrecision(10)));
  return { lo, hi: ticks[ticks.length - 1], ticks };
}

// Why the pump button can't be used, or null if it can.
export function controlBlock({ user, role, link }) {
  return accountBlock({ user, role }) ?? (link === "live" ? null
    : link === "asleep" ? "The pump button works while the board is awake." : "The pump button is off until the ESP32 is back online.");
}

// Developer mode can be switched at any time: the board reads the switch when it wakes.
export function accountBlock({ user, role }) {
  if (!user) return "Sign in to use the controls.";
  if (role === undefined) return "Checking your access.";
  if (role !== "operator") return "This account can view readings but can't use the controls.";
  return null;
}

export function developerText({ wanted, live, link }) {
  const on = link === "live" && live?.developer === true;
  if (wanted && on) return "On. The board stays awake with live readings. Switch it off when you're done.";
  if (wanted && link === "live") return "Switching on.";
  if (wanted && link === "asleep") return `Switches on at the next wake-up, at about ${clock(wakeAt(live))}. To wake the board now, press its EN button.`;
  if (wanted) return "Switches on when the ESP32 is back online.";
  if (on) return "Switching off. The board will sleep in a minute or two.";
  return "Off. The board sleeps between hourly checks.";
}

// Which firmware the board runs, and whether an uploaded one is waiting for it
export function firmwareText({ live, offer, link }) {
  const running = typeof live?.version === "string" ? live.version : null;
  if (!running) return "The board hasn't reported a version. It needs this firmware once over Wi-Fi or USB before it can update over the internet.";
  const waiting = typeof offer?.md5 === "string" && !offer.md5.startsWith(running) ? offer.md5.slice(0, 7) : null;
  if (!waiting) return `Version ${running}. Up to date.`;
  if (live.update === "Update failed, kept the old firmware") return `Version ${waiting} didn't get online, so the board went back to ${running}. Upload a fixed version.`;
  const when = link === "asleep" ? `at its next wake-up, at about ${clock(wakeAt(live))}` : link === "live" ? "within a minute" : "when it's back online";
  const retry = live.update === "Update download failed, will retry" ? " The last download didn't finish." : "";
  return `Version ${running}. Version ${waiting} is waiting and installs ${when}.${retry}`;
}

// The one-line answer to "is all well?". No reading is judged good or bad:
// no target ranges have been set. "Well" means every sensor and the schedule are working.
export function verdict({ live, link, now }) {
  if (link === "waiting") return { title: "Connecting", detail: "Waiting for the first reading." };
  if (link === "offline") {
    const heard = isNum(live?.ts), wake = heard ? wakeAt(live) : null;
    return { title: "No new readings", detail: wake && now > wake ? `The board missed its check at about ${clock(wake)}. Check its power and internet.`
      : heard ? "The values below are the last ones received." : "Check that the ESP32 has power and Wi-Fi." };
  }
  const silent = [];
  if (live.sensorPower !== false) {
    if (typeof live.wet !== "boolean") silent.push("soil sensor");
    if (!isNum(live.tdsPpm)) silent.push("water sensor");
  }
  if (!isNum(live.tempC) || !isNum(live.hum)) silent.push("air sensor");
  if (!isNum(live.W)) silent.push("power monitor");
  const missing = silent.length === 0 ? "" : silent.length === 1
    ? `The ${silent[0]} isn't sending readings.`
    : `The ${silent.slice(0, -1).join(", ")} and ${silent.at(-1)} aren't sending readings.`;

  const asleep = link === "asleep", wake = wakeAt(live);
  const next = asleep ? (now < wake ? `The next check is at about ${clock(wake)}.` : "The next check is due now.")
    : live.developer ? "Developer mode is on, so the board isn't sleeping." : "The board is awake.";
  const say = (title, ...parts) => ({ title, detail: parts.filter(Boolean).join(" ") });

  if (!asleep && live.relay2) return say("Air pump running", `The air pump stops in ${duration(pumpLeft(live, now))}.`, missing);
  if (asleep && now < pumpEnd(live)) return say("Air pump running", `The air pump should be running until about ${clock(pumpEnd(live))}.`, missing);
  if (live.sensorPower === false) return say("Water sensors are off", "Sensor power is switched off on the ESP32.", missing);
  if (missing) return say(silent.length === 1 ? "One sensor is silent" : "Some sensors are silent", missing, next);
  return say("All is well", asleep ? `Every sensor reported at ${clock(live.ts)}.` : "Every sensor is reporting.", next);
}

export const pumpLeft = (live, now) => live?.relay2 ? Math.max(0, Math.round(num(live.pumpLeftS) - (now - live.ts) / 1000)) : 0;
