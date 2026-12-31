// Pure rules for what the page says. No browser or Firebase calls, so it can be tested.
export const OFFLINE_AFTER_MS = 10000;
export const WAKE_GRACE_MS = 600000; // a wake-up this late counts as missed
export const UPDATE_MAX_MS = 900000; // a board that is installing firmware is quiet for a few minutes
const DAY_MS = 86400000;

// span: the smallest range a chart may show, so sensor noise never looks like a swing
export const METRICS = {
  tempC:  { name: "Air temperature", short: "Air", unit: "°C",  digits: 1, min: 0, span: 4 },
  hum:    { name: "Humidity",        short: "Humidity", unit: "%",   digits: 0, min: 0, span: 20 },
  wet:    { name: "Soil moisture",   short: "Soil", unit: "",    digits: 0, min: 0, span: 1 },
  tdsPpm: { name: "Dissolved solids", short: "Solids", unit: "ppm", digits: 0, min: 0, span: 40 },
  mA:     { name: "Current",         short: "Current", unit: "mA",  digits: 0, min: 0, span: 60 },
};

// The board can't measure a TDS signal under about 142 mV, so a lower reading arrives as 0
const TDS_MIN_PPM = 55;
const tooLow = (key, v) => key === "tdsPpm" && v < TDS_MIN_PPM;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// toFixed alone turns -0.2 into "-0"
export const rounded = (v, digits) => v.toFixed(digits).replace(/^-(0(\.0*)?)$/, "$1");

export function readMetric(key, live) {
  const m = METRICS[key];
  const v = live?.[key];
  if (key === "wet") {
    return typeof v === "boolean"
      ? { ok: true, text: v ? "Wet" : "Dry", unit: "" }
      : { ok: false, text: "No reading", unit: "" };
  }
  if (!isNum(v)) return { ok: false, text: "No reading", unit: "" };
  return { ok: true, text: numberText(key, v), unit: m.unit };
}

const numberText = (key, v) => tooLow(key, v) ? `Below ${TDS_MIN_PPM}` : rounded(v, METRICS[key].digits);
export const valueText = (key, v) => key === "wet" ? (v ? "Wet" : "Dry") : `${numberText(key, v)} ${METRICS[key].unit}`;

const num = (v) => isNum(v) ? v : 0;
export const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const duration = (s) => s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`;

// The board's own plan, sent with its last readings: when it wakes next, and when the pump run ends.
export const wakeAt = (live) => isNum(live?.nextInS) && live.developer !== true ? live.ts + live.nextInS * 1000 : null;
export const pumpEnd = (live) => isNum(live?.ts) ? live.ts + num(live.pumpUntilS) * 1000 : 0;

// The settings the board says it is using
export const planOf = (live) => ({ pumpMin: isNum(live?.pumpMin) ? live.pumpMin : 12, cycleMin: isNum(live?.cycleMin) ? live.cycleMin : 60 });
export const everyText = (cycleMin) => cycleMin === 60 ? "every hour" : cycleMin > 60 ? `every ${cycleMin / 60} hours` : `every ${cycleMin} minutes`;
// Points from neighbouring checks are joined; a missed check is drawn as a gap
export const gapMs = (live) => Math.max(90, planOf(live).cycleMin * 1.5) * 60000;

export function linkState({ live, now, browserOnline }) {
  if (!browserOnline) return { state: "offline", text: "This app has lost its connection. Reconnecting." };
  if (live === undefined) return { state: "waiting", text: "Connecting" };
  if (!live || !isNum(live.ts)) return { state: "offline", text: "No readings received from the board yet" };
  const age = now - live.ts, wake = wakeAt(live);
  if (age <= OFFLINE_AFTER_MS) return { state: "live", text: "Live" };
  if (live.update === "Installing" && age < UPDATE_MAX_MS) return { state: "updating", text: "Installing new firmware" };
  if (wake !== null && now <= wake + WAKE_GRACE_MS) {
    return { state: "asleep", text: now < wake ? `Asleep until about ${clock(wake)}` : "Waking up" };
  }
  return { state: "offline", text: `Offline. Last reading ${ago(age)}` };
}

export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

// Splits history into runs so missing time is never joined by a line.
export function segments(points, key, gap = 5400000) {
  const out = [];
  let run = [];
  for (const p of points) {
    const v = key === "wet" ? (typeof p.wet === "boolean" ? Number(p.wet) : null) : p[key];
    if (!isNum(v)) { if (run.length) out.push(run); run = []; continue; }
    if (run.length && p.ts - run[run.length - 1].ts > gap) { out.push(run); run = []; }
    run.push({ ts: p.ts, v });
  }
  if (run.length) out.push(run);
  return out;
}

// At most two points per stretch of time, so a week of minute readings stays quick to draw.
// They are its lowest and highest readings, so no peak or dip is lost, and the newest always stays.
export function thin(run, every) {
  if (run.length < 3) return run;
  const out = [], newest = run[run.length - 1];
  for (let i = 0; i < run.length;) {
    const slot = Math.floor(run[i].ts / every), group = [];
    while (i < run.length && Math.floor(run[i].ts / every) === slot) group.push(run[i++]);
    const low = group.reduce((a, b) => b.v < a.v ? b : a), high = group.reduce((a, b) => b.v > a.v ? b : a);
    out.push(...(low === high ? [low] : low.ts < high.ts ? [low, high] : [high, low]));
  }
  if (out[out.length - 1] !== newest) out.push(newest);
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
    : link === "asleep" ? "The pump button works while the board is awake." : link === "updating" ? "The board is installing new firmware." : "The pump button is off until the board is back online.");
}

// Developer mode can be switched at any time: the board reads the switch when it wakes.
export function accountBlock({ user, role }) {
  if (!user) return "Sign in to use the controls.";
  if (role === undefined) return "Checking your access.";
  if (role !== "operator") return "This account can view readings but can't use the controls.";
  return null;
}

export function developerText({ wanted, live, link, locked }) {
  const on = link === "live" && live?.developer === true;
  if (wanted && on) return `On. The board stays awake with live readings.${locked ? "" : " Switch it off when you're done."}`;
  if (wanted && link === "live") return "Switching on.";
  if (wanted && link === "asleep") return `Switches on at the next wake-up, at about ${clock(wakeAt(live))}. To wake the board now, press its EN button.`;
  if (wanted) return live?.developer === true ? "On when the board was last seen." : "Switches on when the board is back online.";
  if (on) return "Switching off. The board will sleep in a minute or two.";
  return "Off. The board sleeps between checks.";
}

// Under a setting: what it does, or when the board will start using a change
export function settingText({ wanted, used, live, link, help }) {
  if (wanted === used) return help;
  if (link === "live") return "Saved. The board uses it within a few seconds.";
  return link === "asleep" ? `Saved. The board uses it from its next check, at about ${clock(wakeAt(live))}.` : "Saved. The board uses it when it's back online.";
}

// Which firmware the board runs, and whether an uploaded one is waiting for it
export function firmwareText({ live, offer, link }) {
  const running = typeof live?.version === "string" ? live.version : null;
  if (!running) return "The board hasn't reported a version. It needs this firmware once over Wi-Fi or USB before it can update over the internet.";
  const waiting = typeof offer?.md5 === "string" && !offer.md5.startsWith(running) ? offer.md5.slice(0, 7) : null;
  if (!waiting) return `Version ${running}. Up to date.`;
  if (live.update === "Installing") return `Installing version ${waiting}. This takes a few minutes.`;
  if (live.update === "Update stopped, the board kept restarting") return `Version ${running}. The board lost power while downloading ${waiting}, so it stopped trying. Fix its power supply, then upload again.`;
  if (live.update === "Update failed, kept the old firmware") return `Version ${waiting} didn't get online, so the board went back to ${running}. Upload a fixed version.`;
  const when = link === "asleep" ? `at its next wake-up, at about ${clock(wakeAt(live))}` : link === "live" ? "within a minute" : "when it's back online";
  const retry = live.update === "Update download failed, will retry" ? " The last download didn't finish." : "";
  return `Version ${running}. Version ${waiting} is waiting and installs ${when}.${retry}`;
}

// Starts the board didn't plan: power losses, low voltage, faults, or someone pressing EN
// Counts only what the board saved: firmware before 26 Dec 2026 didn't record restarts
export const restarts = (history, now) => history.filter((p) => p.ts > now - DAY_MS && ["power", "voltage", "fault"].includes(p.boot)).length;
export const MANY_RESTARTS = 3;

// The likely cause of each problem, for whoever is standing next to the board
export function checks({ live, restarts = 0 }) {
  const out = [], noSoil = typeof live?.wet !== "boolean", noTds = !isNum(live?.tdsPpm);
  if (!live) return out;
  if (live.sensorPower !== false) {
    if (noSoil && noTds) out.push("Soil and dissolved solids: check the power and ground wires of both sensors, and the switch on pin 27.");
    else if (noTds) out.push("Dissolved solids: check the sensor's signal wire on pin 32.");
    else if (noSoil) out.push("Soil moisture: check its signal wire on pin 19.");
  }
  if (!isNum(live.tempC) || !isNum(live.hum)) out.push("Air temperature and humidity: check the data wire on pin 33 and the 3.3 V wire.");
  if (!isNum(live.mA)) out.push("Current: check pins 26 and 25 and the 3.3 V wire.");
  if (restarts >= MANY_RESTARTS) out.push(`Power: the board restarted ${restarts} times in 24 hours. If nobody unplugged it, try a stronger 5 V supply or another cable.`);
  if (isNum(live.rssi) && live.rssi < -80) out.push("Wi-Fi: the signal is weak. Move the board and its router closer together.");
  return out;
}

// Where the pump run and this moment fall between two checks, from 0 to 1. Null if the board gave no plan.
export function cycleParts(live, now) {
  if (!isNum(live?.ts) || !isNum(live.nextInS)) return null;
  const { pumpMin, cycleMin } = planOf(live), len = cycleMin * 60000, next = live.ts + live.nextInS * 1000, from = next - len;
  const place = (t) => Math.min(1, Math.max(0, (t - from) / len));
  const end = num(live.pumpUntilS) > 0 ? pumpEnd(live) : from + (pumpMin + 1) * 60000;   // over already: it ran right after the check
  return { from, next, at: place(now), pumpFrom: place(end - pumpMin * 60000), pumpTo: place(end) };
}

// The middle of the dial: what happens next, or why it isn't known
export function dialText({ live, link, now }) {
  if (link === "waiting") return { big: "", small: "Connecting" };
  if (link === "updating") return { big: "Updating", small: "Pump is off" };
  if (link === "offline") return { big: "Offline", small: "Pump state not known" };
  const awake = link === "live", left = awake ? pumpLeft(live, now) : Math.round((pumpEnd(live) - now) / 1000);
  if (awake ? live.relay2 === true : left > 0) return { big: duration(left), small: "left to run" };
  if (!isNum(live.nextInS)) return { big: "Off", small: "" };
  const next = Math.round((live.ts - now) / 1000 + live.nextInS);
  return next > 0 ? { big: duration(next), small: "to next check" } : { big: "Due", small: "next check" };
}

// The numbers under a chart. No average: readings come every minute while the board is awake and
// hourly while it sleeps, so an average would lean towards the awake hours.
export function facts(history, key, from, to) {
  const p = history.filter((q) => q.ts >= from && q.ts <= to && (key === "wet" ? typeof q.wet === "boolean" : isNum(q[key])));
  if (!p.length) return [];
  const last = p.at(-1), fact = (label, q) => ({ label, value: valueText(key, q[key]), ts: q.ts });
  if (key !== "wet") {
    const by = (better) => p.reduce((a, b) => better(b[key], a[key]) ? b : a);
    return [fact("Lowest", by((a, b) => a < b)), fact("Highest", by((a, b) => a > b)), fact("Latest", last)];
  }
  const turns = p.filter((q, i) => i && q.wet !== p[i - 1].wet);
  return [{ label: "Latest", value: valueText(key, last.wet), ts: turns.at(-1)?.ts ?? null }, { label: "Changes", value: String(turns.length), ts: null }];
}

// Open on a period that has readings in it, so a new setup doesn't start with an empty chart
export function defaultHours(history, now) {
  const age = history.map((p) => (now - p.ts) / 3600000);
  return !age.length || age.some((h) => h > 6 && h <= 24) ? 24 : age.some((h) => h <= 6) ? 6 : 168;
}

// The one-line answer to "is all well?". No reading is judged good or bad:
// no target ranges have been set. "Well" means every sensor and the schedule are working.
export function verdict({ live, link, now, restarts = 0, online = true }) {
  if (!online) return { title: "You're offline", detail: isNum(live?.ts) ? "Check this device's internet. The values shown are the last ones received." : "Check this device's internet." };
  if (link === "waiting") return { title: "Connecting", detail: "Waiting for the first reading." };
  if (link === "updating") return { title: "Updating the board", detail: "New firmware is being installed. Readings come back in a few minutes." };
  if (link === "offline") {
    const heard = isNum(live?.ts), wake = heard ? wakeAt(live) : null;
    return { title: "No new readings", detail: wake && now > wake ? `The board missed its check at about ${clock(wake)}. Check its power and internet.`
      : heard ? "The values below are the last ones received." : "Check that the board has power and Wi-Fi." };
  }
  const silent = [];
  if (live.sensorPower !== false) {
    if (typeof live.wet !== "boolean") silent.push("soil sensor");
    if (!isNum(live.tdsPpm)) silent.push("dissolved solids sensor");
  }
  if (!isNum(live.tempC) || !isNum(live.hum)) silent.push("air sensor");
  if (!isNum(live.mA)) silent.push("current sensor");
  const missing = silent.length === 0 ? "" : silent.length === 1
    ? `The ${silent[0]} isn't sending readings.`
    : `The ${silent.slice(0, -1).join(", ")} and ${silent.at(-1)} aren't sending readings.`;

  const asleep = link === "asleep", wake = wakeAt(live);
  const next = !asleep && live.relay2 ? `The air pump stops in ${duration(pumpLeft(live, now))}.`
    : asleep && now < pumpEnd(live) ? `The air pump should be running until about ${clock(pumpEnd(live))}.`
    : asleep ? (now < wake ? `The next check is at about ${clock(wake)}.` : "The next check is due now.")
    : live.developer ? "Developer mode is on." : "The board is awake.";
  const say = (title, ...parts) => ({ title, detail: parts.filter(Boolean).join(" ") });

  if (live.sensorPower === false) return say("Water sensors are off", "Sensor power is switched off on the board.", missing);
  if (missing) return say(silent.length === 1 ? "One sensor is silent" : "Some sensors are silent", missing, next);
  // Pure water and a probe that isn't touching the water look the same from here
  const low = tooLow("tdsPpm", live.tdsPpm);
  if (restarts >= MANY_RESTARTS) return say("The board keeps restarting", `${low ? "It" : "Every sensor is working, but it"} restarted ${restarts} times in the last 24 hours.`, low && "Dissolved solids are too low to measure.", next);
  if (low) return say("The board is reporting", "Dissolved solids are too low to measure, which is normal for filtered water. In other water, clean the probe and cover its pins.", next);
  return say("All is well", asleep ? `Every sensor reported at ${clock(live.ts)}.` : "Every sensor is reporting.", next);
}

export const pumpLeft = (live, now) => live?.relay2 ? Math.max(0, Math.round(num(live.pumpLeftS) - (now - live.ts) / 1000)) : 0;
