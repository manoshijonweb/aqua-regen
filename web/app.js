import { METRICS, GAP_MS, readMetric, linkState, controlBlock, accountBlock, developerText, firmwareText, verdict, pumpLeft, duration, clock, ago } from "./model.js";
import { createChart, valueText } from "./chart.js";
import { drawTile, drawHour, drawWeek } from "./tiles.js";
import { isConfigured } from "./config.js";

const $ = (id) => document.getElementById(id);
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const demo = !isConfigured || new URLSearchParams(location.search).has("demo");
const ORDER = ["wet", "tdsPpm", "tempC", "hum", "W", "busV", "mA"], BIG = ORDER.slice(0, 4), WEEK_MS = 7 * 24 * 3600000;
const st = { live: undefined, history: [], historyState: "loading", online: true, everOnline: false, user: null, role: undefined,
             metric: "tdsPpm", hours: 24, settings: null, firmware: null, rangeSet: false, pending: null, problem: "" };
const tiles = {}, chart = createChart($("chart"));
let source;

if (demo) {
  $("banner").hidden = false;
  $("banner").textContent = "Demo: these readings are made up."
    + (isConfigured ? "" : " Add your Firebase details to config.js to see the real ones.");
}

for (const key of ORDER) {
  const b = document.createElement("button"), name = document.createElement("span"), value = document.createElement("span");
  b.type = "button";
  b.className = `metric m-${key}${BIG.includes(key) ? " big" : ""}`;
  name.className = "name";
  if (BIG.includes(key)) name.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${key}"/></svg>`;
  name.append(METRICS[key].name);
  value.className = "value";
  b.append(name, value);
  const viz = BIG.includes(key) ? document.createElement("span") : null;
  if (viz) { viz.className = "viz"; b.append(viz); }
  b.addEventListener("click", () => {
    st.metric = key;
    renderReadings();
    renderHistory();
    // On a phone the chart can be above the screen: bring it back so the change is seen
    if ($("historyTitle").getBoundingClientRect().top < 0)
      $("historyTitle").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  $("readings").append(b);
  tiles[key] = { b, value, viz };
}

function renderReadings() {
  for (const key of ORDER) {
    const { b, value, viz } = tiles[key], r = readMetric(key, st.live);
    const switchedOff = !r.ok && st.live?.sensorPower === false && (key === "wet" || key === "tdsPpm");
    value.textContent = st.live === undefined ? "Waiting" : switchedOff ? "Sensor off" : r.text;
    value.classList.toggle("none", !r.ok);
    if (r.unit) {
      const u = document.createElement("small");
      u.textContent = r.unit;
      value.append(u);
    }
    b.setAttribute("aria-pressed", String(st.metric === key));
    if (viz && source) drawTile(key, viz, st.live, st.history, source.now());
  }
}

function renderStatus() {
  if (!source) return;   // Firebase can report its connection before createSource() returns
  const now = source.now(), live = st.live;
  const l = st.problem ? { state: "offline", text: st.problem } : linkState({ live, now, browserOnline: st.online });
  const isLive = l.state === "live", running = isLive && live.relay2 === true;
  $("link").dataset.state = l.state;
  setText("linkText", l.text);
  // Only a change of state is read aloud, not the age counting up
  if (st.said !== l.state) {
    if (st.said) setText("announce", l.state === "live" ? "Live readings" : l.text);
    st.said = l.state;
  }
  document.body.classList.toggle("stale", l.state === "offline");
  $("age").hidden = isLive || !live?.ts;
  if (live?.ts) setText("age", l.state === "asleep" ? `Measured at ${clock(live.ts)}` : `Last known values, from ${ago(now - live.ts)}`);

  drawHour({ dial: $("dial"), value: $("dialValue"), label: $("dialLabel"), rest: $("restLabel") }, live, l.state, now);

  const v = verdict({ live, link: l.state, now });
  setText("verdictTitle", v.title);
  setText("verdictDetail", v.detail);

  const block = controlBlock({ user: st.user, role: st.role, link: l.state });
  // Signed out, the pump button leads to sign-in instead of being a dead end
  $("pump").disabled = st.user ? !!block || !!st.pending : !isLive;
  $("pump").textContent = running ? "Stop air pump" : "Run air pump";
  $("pump").classList.toggle("on", running);
  $("pump").dataset.action = running ? "pump_off" : "pump_on";
  $("pumpLeft").hidden = !running;
  $("pumpLeft").value = pumpLeft(live, now);
  setText("block", l.state === "waiting" ? "" : l.state === "asleep" ? "Runs by itself for 12 minutes every hour"
    : !isLive ? "The ESP32 is offline" : !st.user ? "You'll be asked to sign in"
    : block || (running ? `${duration(pumpLeft(live, now))} left` : "Runs for 12 minutes"));

  setText("controlsNote", accountBlock({ user: st.user, role: st.role }) || "");
  const wanted = st.settings?.developer === true;
  setText("devHelp", developerText({ wanted, live, link: l.state }));
  setText("fwText", firmwareText({ live, offer: st.firmware, link: l.state }));
  for (const [id, pressed] of [["devOff", !wanted], ["devOn", wanted]]) {
    $(id).disabled = !!accountBlock({ user: st.user, role: st.role }) || !st.online;
    $(id).setAttribute("aria-pressed", String(pressed));
  }
  $("account").textContent = st.user ? "Sign out" : "Sign in";
}

function renderHistory() {
  const m = METRICS[st.metric], to = source.now();
  setText("historyTitle", `${m.name}, last ${st.hours > 24 ? "7 days" : `${st.hours} hours`}`);
  $("history").className = `panel history m-${st.metric}`;
  drawWeek($("week"), st.history, to);
  setText("logTitle", `${m.name} log`);
  for (const b of document.querySelectorAll("[data-hours]")) b.setAttribute("aria-pressed", String(Number(b.dataset.hours) === st.hours));
  const empty = st.historyState === "failed" ? "History can't be loaded. Reload the page to try again."
    : st.historyState === "loading" ? (st.online ? "Loading history" : "History will load when this page is back online.")
    : "No history for this period yet. Readings are saved at every hourly check.";
  // While awake, the newest saved point can be a minute old, so the live reading completes the curve
  const fresh = st.live?.ts && linkState({ live: st.live, now: to, browserOnline: st.online }).state === "live" ? [st.live] : [];
  const saved = new Set(st.history.map((p) => p.ts));
  const points = chart.draw([...st.history, ...fresh], st.metric, to - st.hours * 3600000, to, empty).filter((p) => saved.has(p.ts));
  setText("logEmpty", empty);
  if (st.historyState === "failed" && points.length) {
    const note = document.createElement("small");
    note.textContent = "Some history can't be loaded. Reload the page to try again.";
    $("historyTitle").append(note);
  }
  setText("valueHead", m.name);
  $("logEmpty").hidden = points.length > 0;
  document.querySelector(".tableWrap").hidden = points.length === 0;
  $("rows").replaceChildren(...points.slice().reverse().map((p) => {
    const tr = document.createElement("tr");
    const when = new Date(p.ts).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    for (const text of [when, valueText(st.metric, p.v)]) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    return tr;
  }));
}

let clearing;
function feedback(text, bad = false) {
  clearTimeout(clearing);
  clearing = setTimeout(() => { if (!st.pending) $("feedback").textContent = ""; }, bad ? 12000 : 5000);
  $("feedback").textContent = text;
  $("feedback").classList.toggle("bad", bad);
}

const DONE = { pump_on: "Air pump started.", pump_off: "Air pump stopped." };

async function send(action) {
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const fail = (text) => {
    if (st.pending?.id !== id) return;
    st.pending = null;
    feedback(text, true);
    renderStatus();
  };
  st.pending = { id, action };
  feedback("Sending to the ESP32");
  renderStatus();
  setTimeout(() => fail("The ESP32 didn't confirm. Check whether the pump changed before trying again."), 10000);
  try { await source.send(id, action); } catch (e) { fail(`Not sent: ${e.message}`); }
}

async function setDeveloper(want) {
  if (want === (st.settings?.developer === true)) return;
  try {
    await source.setDeveloper(want);
    const asleep = linkState({ live: st.live, now: source.now(), browserOnline: st.online }).state !== "live";
    feedback(want ? (asleep ? "Saved. Developer mode starts at the next wake-up." : "Saved. Developer mode is switching on.") : "Saved. The board will go back to sleeping.");
  } catch (e) { feedback(`Not saved: ${e.message}`, true); }
}

const on = {
  connection(v) {
    st.everOnline ||= v;
    st.online = v || !st.everOnline;   // don't report a lost connection before the first one
    renderStatus();
  },
  live(v) {
    const first = st.live === undefined;
    st.live = v;
    st.problem = "";
    if (st.pending && v?.ackId === st.pending.id) { const { action } = st.pending; st.pending = null; feedback(DONE[action]); }
    renderReadings();
    renderStatus();
    if (first && source) renderHistory();   // let the curve reach the newest reading
  },
  history(list) {
    // A new setup has little history: open on a shorter range so the chart isn't mostly empty
    if (!st.rangeSet && list.length) { st.rangeSet = true; if (source.now() - list[0].ts < 6 * 3600000) st.hours = 6; }
    st.history = list;
    st.historyState = "ready";
    renderReadings();
    if (!chart.isReading()) renderHistory();
  },
  settings(v) { st.settings = v; renderStatus(); },
  firmware(v) { st.firmware = v; renderStatus(); },
  historyProblem() { st.historyState = "failed"; renderHistory(); },
  user(user, role) { st.user = user; st.role = role; renderStatus(); },
  problem(text) { st.problem = text; renderStatus(); },
};

const watch = () => { st.historyState = "loading"; source.watchHistory(source.now() - WEEK_MS - GAP_MS); };   // the weekly chart always needs 7 days

const { createSource } = await import(demo ? "./source-demo.js" : "./source-firebase.js").catch((e) => {
  $("linkText").textContent = "Firebase couldn't be loaded. Check your internet connection and reload.";
  $("link").dataset.state = "offline";
  throw e;
});
source = createSource(on);
renderReadings();
renderStatus();
watch();
renderHistory();

setInterval(renderStatus, 1000);   // notices silence, not only new data
setInterval(() => { if (!chart.isReading()) renderHistory(); }, 60000);
setTimeout(() => { if (!st.everOnline) { st.online = false; renderStatus(); } }, 10000);
let resizing;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(renderHistory, 150); });

function openSignIn() {
  $("signinError").textContent = "";
  $("signin").showModal();
}
document.querySelector("main").addEventListener("click", (e) => {
  const action = e.target.closest("[data-action]"), dev = e.target.closest("[data-developer]"), range = e.target.closest("[data-hours]");
  if (action) { if (st.user) send(action.dataset.action); else openSignIn(); }
  if (dev) setDeveloper(dev.dataset.developer === "on");
  if (range) { st.rangeSet = true; st.hours = Number(range.dataset.hours); renderHistory(); }
});

$("account").addEventListener("click", () => { if (st.user) source.signOut(); else openSignIn(); });
$("cancel").addEventListener("click", () => $("signin").close());
$("signinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target, f = new FormData(form);
  try {
    await source.signIn(f.get("email"), f.get("password"));
    form.reset();
    $("signin").close();
  } catch (err) {
    const code = err.code || "";
    $("signinError").textContent = /invalid|wrong|not-found/.test(code) ? "That email and password don't match an account."
      : /too-many/.test(code) ? "Too many attempts. Wait a few minutes and try again."
      : "Couldn't sign in. Check your connection and try again.";
  }
});

// Marks the section on screen in the side menu
const links = [...document.querySelectorAll("nav a")];
const onScreen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) for (const link of links) {
    if (link.hash === `#${e.target.id}`) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
  }
}, { rootMargin: "-20% 0px -60% 0px" });
for (const link of links) onScreen.observe(document.querySelector(link.hash));
