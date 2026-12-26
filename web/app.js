import { METRICS, readMetric, linkState, controlBlock, accountBlock, developerText, firmwareText, settingText, verdict, checks, restarts, planOf, gapMs, everyText, cycleParts, pumpLeft, pumpEnd, duration, clock, ago } from "./model.js";
import { createChart, drawSpark, valueText } from "./chart.js";
import { isConfigured } from "./config.js";

const $ = (id) => document.getElementById(id);
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const demo = !isConfigured || new URLSearchParams(location.search).has("demo");
const ORDER = ["tempC", "hum", "tdsPpm", "wet", "mA"], HOUR = 3600000, WEEK = 168 * HOUR;
const st = { live: undefined, history: [], historyState: "loading", online: true, everOnline: false, user: null, role: undefined,
             metric: "tempC", hours: 24, settings: null, firmware: null, rangeSet: false, pending: null, problem: "" };
const tiles = {}, chart = createChart($("chart"));
let source;

if (demo) {
  $("banner").hidden = false;
  $("banner").textContent = "Demo: these readings are made up."
    + (isConfigured ? "" : " Add your Firebase details to config.js to see the real ones.");
}

for (const key of ORDER) {
  const make = (className) => Object.assign(document.createElement("span"), { className });
  const b = Object.assign(document.createElement("button"), { type: "button", className: "reading" });
  const value = make("value"), name = make("name"), viz = make("viz");
  name.textContent = METRICS[key].name;
  b.append(value, name, viz);
  b.addEventListener("click", () => {
    st.metric = key;
    renderReadings();
    renderHistory();
    // The chart is often below the screen: bring it into view so the change is seen
    const box = $("chart").getBoundingClientRect();
    if (box.bottom > innerHeight || box.top < 0) $("history").scrollIntoView({ block: innerHeight > 620 ? "center" : "start" });
  });
  $("readings").append(b);
  tiles[key] = { b, value, viz };
}
for (let m = 5; m <= 15; m++) $("pumpMin").append(new Option(`${m} minutes`, m));

const link = () => st.problem ? { state: "offline", text: st.problem } : linkState({ live: st.live, now: source.now(), browserOnline: st.online });

function renderReadings() {
  for (const key of ORDER) {
    const { b, value } = tiles[key], r = readMetric(key, st.live);
    const switchedOff = !r.ok && st.live?.sensorPower === false && (key === "wet" || key === "tdsPpm");
    value.textContent = st.live === undefined ? "Waiting" : switchedOff ? "Sensor off" : r.text;
    value.classList.toggle("none", !r.ok);
    if (r.unit) value.append(Object.assign(document.createElement("small"), { textContent: r.unit }));
    b.setAttribute("aria-pressed", String(st.metric === key));
  }
}

function renderSparks() {
  for (const key of ORDER) drawSpark(tiles[key].viz, st.history, key, source.now() - 24 * HOUR, source.now(), gapMs(st.live));
}

function renderPump(l, now) {
  const live = st.live, isLive = l.state === "live", running = isLive && live.relay2 === true, plan = planOf(live);
  const block = controlBlock({ user: st.user, role: st.role, link: l.state });
  setText("pumpState", running ? `On, ${duration(pumpLeft(live, now))} left`
    : l.state === "asleep" && now < pumpEnd(live) ? `Should be running until about ${clock(pumpEnd(live))}`
    : l.state === "live" || l.state === "asleep" ? `Off. Runs for ${plan.pumpMin} minutes ${everyText(plan.cycleMin)}.` : l.state === "updating" ? "Off while the firmware installs." : "Not known while the board is offline");
  // Signed out, the button leads to sign-in instead of being a dead end
  $("pump").disabled = st.user ? !!block || !!st.pending : !isLive;
  setText("pump", running ? "Stop air pump" : "Run air pump");
  $("pump").classList.toggle("plain", running);
  $("pump").dataset.action = running ? "pump_off" : "pump_on";
  setText("block", l.state === "waiting" || l.state === "offline" ? "" : l.state !== "live" ? controlBlock({ user: {}, role: "operator", link: l.state }) : st.user ? block || "" : "You'll be asked to sign in");

  const c = l.state === "live" || l.state === "asleep" ? cycleParts(live, now) : null;
  $("cycle").hidden = !c;
  if (!c) return;
  for (const [name, v] of [["--from", c.pumpFrom], ["--to", c.pumpTo], ["--at", c.at]]) $("cycle").style.setProperty(name, `${(v * 100).toFixed(2)}%`);
  setText("cycleFrom", `Checked at ${clock(c.from)}, air pump shown in blue`);
  setText("cycleNext", `Next check ${clock(c.next)}`);
}

function renderSettings(l) {
  const live = st.live, plan = planOf(live), block = accountBlock({ user: st.user, role: st.role });
  const want = { developer: st.settings?.developer === true, ...planOf(st.settings) };
  setText("settingsNote", block ? block.replace("use the controls", "change these") : "");
  setText("pumpHelp", settingText({ wanted: want.pumpMin, used: plan.pumpMin, live, link: l.state, help: "How long it runs after each check" }));
  setText("cycleHelp", settingText({ wanted: want.cycleMin, used: plan.cycleMin, live, link: l.state, help: "The board sleeps in between" }));
  setText("devHelp", developerText({ wanted: want.developer, live, link: l.state }));
  for (const id of ["pumpMin", "cycleMin"]) if ($(id).value !== String(want[id])) $(id).value = want[id];
  $("developer").checked = want.developer;
  for (const id of ["pumpMin", "cycleMin", "developer"]) $(id).disabled = !!block || !st.online;
}

function renderBoard(l, count) {
  const live = st.live, rssi = live?.rssi;
  const list = l.state === "live" || l.state === "asleep" ? checks({ live, restarts: count }) : [];
  $("checks").hidden = $("toChecks").hidden = !list.length;
  if ($("checkList").dataset.shown !== list.join()) {
    $("checkList").dataset.shown = list.join();
    $("checkList").replaceChildren(...list.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  }
  setText("restartText", st.historyState !== "ready" ? "Loading" : count ? `${count} in the last 24 hours` : "None recorded in the last 24 hours");
  setText("wifiText", typeof rssi !== "number" ? "Not known" : `${rssi > -67 ? "Good" : rssi > -80 ? "Fair" : "Weak"} (${rssi} dBm)`);
  setText("fwText", firmwareText({ live, offer: st.firmware, link: l.state }));
}

function renderStatus() {
  if (!source) return;   // Firebase can report its connection before createSource() returns
  const now = source.now(), live = st.live, l = link(), count = restarts(st.history, now);
  $("link").dataset.state = l.state;
  setText("linkText", l.text);
  // Only a change of state is read aloud, not the age counting up
  if (st.said !== l.state) {
    if (st.said) setText("announce", l.state === "live" ? "Live readings" : l.text);
    st.said = l.state;
  }
  document.body.classList.toggle("stale", l.state === "offline");
  $("age").hidden = l.state === "live" || !live?.ts;
  if (live?.ts) setText("age", l.state === "offline" ? `Last known values, from ${ago(now - live.ts)}` : `Measured at ${clock(live.ts)}`);

  const v = verdict({ live, link: l.state, now, restarts: count });
  setText("verdictTitle", v.title);
  setText("verdictDetail", v.detail);
  if (document.title !== `${v.title} | Aqua Regen`) document.title = `${v.title} | Aqua Regen`;
  setText("account", st.user ? "Sign out" : "Sign in");
  renderPump(l, now);
  renderSettings(l);
  renderBoard(l, count);
}

function renderHistory() {
  const m = METRICS[st.metric], to = source.now(), live = st.live;
  setText("historyTitle", m.name);
  for (const b of document.querySelectorAll("[data-hours]")) b.setAttribute("aria-pressed", String(Number(b.dataset.hours) === st.hours));
  const empty = st.historyState === "failed" ? "History can't be loaded. Reload the page to try again."
    : st.historyState === "loading" ? (st.online ? "Loading history" : "History will load when this page is back online.")
    : `No ${m.name.toLowerCase()} readings in this period.`;
  // While awake, the newest saved point can be a minute old, so the live reading completes the line
  const fresh = live?.ts && link().state === "live" ? [live] : [];
  st.points = chart.draw([...st.history, ...fresh], st.metric, to - st.hours * HOUR, to, gapMs(live), empty);
  $("historyNote").hidden = st.historyState !== "failed" || !st.points.length;
  setText("historyNote", "Some history can't be loaded. Reload the page to try again.");
  $("log").hidden = !st.points.length;
  renderTable();
}

function renderTable() {
  if (!$("log").open) return;   // built only when someone looks at it
  setText("valueHead", METRICS[st.metric].name);
  $("rows").replaceChildren(...st.points.slice().reverse().map((p) => {
    const tr = document.createElement("tr");
    const when = new Date(p.ts).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    for (const text of [when, valueText(st.metric, p.v)]) tr.append(Object.assign(document.createElement("td"), { textContent: text }));
    return tr;
  }));
}
$("log").addEventListener("toggle", renderTable);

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
  feedback("Sending to the board");
  renderStatus();
  setTimeout(() => fail("The board didn't confirm. Check whether the pump changed before trying again."), 10000);
  try { await source.send(id, action); } catch (e) { fail(`Not sent: ${e.message}`); }
}

async function save(change) {
  const now = { developer: st.settings?.developer === true, ...planOf(st.settings) };
  try {
    await source.saveSettings({ ...now, ...change });
    feedback("Saved.");
  } catch (e) { feedback(`Not saved: ${e.message}`, true); }
  renderStatus();   // shows the saved value again if it was refused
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
    if (first && source) renderHistory();   // let the line reach the newest reading
  },
  history(list) {
    // A new setup has little history: open on a shorter range so the chart isn't mostly empty
    if (!st.rangeSet && list.length) { st.rangeSet = true; if (source.now() - list[0].ts < 6 * HOUR) st.hours = 6; }
    st.history = list;
    st.historyState = "ready";
    renderSparks();
    renderStatus();
    if (!chart.isReading()) renderHistory();
  },
  settings(v) { st.settings = v; renderStatus(); },
  firmware(v) { st.firmware = v; renderStatus(); },
  historyProblem() { st.historyState = "failed"; renderHistory(); },
  user(user, role) { st.user = user; st.role = role; renderStatus(); },
  problem(text) { st.problem = text; renderStatus(); },
};

const { createSource } = await import(demo ? "./source-demo.js" : "./source-firebase.js").catch((e) => {
  $("linkText").textContent = "Firebase couldn't be loaded. Check your internet connection and reload.";
  $("link").dataset.state = "offline";
  throw e;
});
source = createSource(on);
renderReadings();
renderStatus();
source.watchHistory(source.now() - WEEK - 3 * HOUR);
renderHistory();

setInterval(renderStatus, 1000);   // notices silence, not only new data
setInterval(() => { renderSparks(); if (!chart.isReading()) renderHistory(); }, 60000);
setTimeout(() => { if (!st.everOnline) { st.online = false; renderStatus(); } }, 10000);
let resizing;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(renderHistory, 150); });

function openSignIn() {
  $("signinError").textContent = "";
  $("signin").showModal();
}
$("pump").addEventListener("click", (e) => { if (st.user) send(e.target.dataset.action); else openSignIn(); });
for (const id of ["pumpMin", "cycleMin"]) $(id).addEventListener("change", (e) => save({ [id]: Number(e.target.value) }));
$("developer").addEventListener("change", (e) => save({ developer: e.target.checked }));
for (const b of document.querySelectorAll("[data-hours]")) b.addEventListener("click", () => { st.rangeSet = true; st.hours = Number(b.dataset.hours); renderHistory(); });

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
