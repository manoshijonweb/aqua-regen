import { METRICS, readMetric, linkState, controlBlock, accountBlock, developerText, firmwareText, settingText, verdict, checks, restarts, planOf, gapMs, everyText, cycleParts, dialText, facts, defaultHours, valueText, pumpLeft, pumpEnd, duration, clock, ago } from "./model.js";
import { createChart, drawSpark } from "./chart.js";
import { createDial } from "./dial.js";
import { isConfigured } from "./config.js";

const $ = (id) => document.getElementById(id), all = (q, root = document) => [...root.querySelectorAll(q)];
const setText = (id, text) => { const e = typeof id === "string" ? $(id) : id; if (e.textContent !== text) e.textContent = text; };
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const demo = !isConfigured || new URLSearchParams(location.search).has("demo");
const ORDER = ["tempC", "hum", "tdsPpm", "wet", "mA"], HOUR = 3600000, WEEK = 168 * HOUR;
const SHORT = { waiting: "Connecting", live: "Live", asleep: "Asleep", updating: "Updating", offline: "Offline" };
const st = { live: undefined, history: [], historyState: "loading", online: navigator.onLine !== false, everOnline: false, user: null, role: undefined, saved: false,
             screen: "home", metric: "tempC", hours: 24, grace: 0, settings: undefined, firmware: null, rangeSet: false, pending: null, problem: "", wish: null };
let source;

// ---------- What was last seen on this device: shown greyed until the first answer arrives ----------
const SAVE = "aqua-last";
if (!demo) try {
  const last = JSON.parse(localStorage.getItem(SAVE));
  if (last?.live?.ts) Object.assign(st, { live: last.live, history: last.history || [], saved: true });
} catch { /* nothing saved, or storage is blocked */ }
function remember() {
  if (demo || st.saved || !st.live?.ts) return;
  try { localStorage.setItem(SAVE, JSON.stringify({ live: st.live, history: st.history.filter((p) => p.ts > source.now() - 24 * HOUR).slice(-1500) })); } catch { /* full or blocked */ }
}
// Phones drop the connection of an app in the background, so coming back gets a moment to reconnect before anything is called offline
const allowReconnect = () => { if (navigator.onLine !== false) st.grace = Date.now() + 5000; };
addEventListener("visibilitychange", () => {
  if (document.hidden) { st.before = st.said; remember(); } else if (st.before && st.before !== "offline") { allowReconnect(); renderStatus(); }
});
addEventListener("pagehide", remember);

// ---------- Fixed parts ----------
if (demo) {
  $("banner").hidden = false;
  setText("banner", "Demo: these readings are made up." + (isConfigured ? "" : " Add your Firebase details to config.js to see the real ones."));
}
const icon = (name) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS(s.namespaceURI, "use");
  s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", `#i-${name}`); s.append(u);
  return s;
};
const rows = {};
for (const key of ORDER) {
  const value = make("span", { className: "value" }), viz = make("span", { className: "viz" });
  const a = make("a", { className: "reading", href: `#history/${key}` }, make("span", { className: "name", textContent: METRICS[key].name }), viz, value, icon("next"));
  $("readings").append(make("li", {}, a));
  rows[key] = { a, value, viz };
  const input = make("input", { type: "radio", name: "metric", value: key });
  input.setAttribute("aria-label", METRICS[key].name);
  $("metrics").append(make("label", {}, input, make("span", {}, make("i", { className: "long", textContent: METRICS[key].name }), make("i", { className: "short", textContent: METRICS[key].short }))));
}
const chart = createChart($("chart"));
const controls = all("[data-control]").map((box) => ({ draw: createDial(box.querySelector(".dial"), box.dataset.control === "large"),
  state: box.querySelector("[data-state-text]"), button: box.querySelector("[data-pump]"), block: box.querySelector("[data-block]") }));

// ---------- Drawing ----------
function link() {
  if (st.problem) return { state: "offline", text: st.problem };
  if (st.saved && st.online) return { state: "waiting", text: "Connecting" };
  const l = linkState({ live: st.live, now: source.now(), browserOnline: st.online });
  return l.state === "offline" && Date.now() < st.grace ? { state: "waiting", text: "Connecting" } : l;
}

function renderReadings() {
  for (const key of ORDER) {
    const { value } = rows[key], r = readMetric(key, st.live), waiting = st.live === undefined;
    const switchedOff = !r.ok && st.live?.sensorPower === false && (key === "wet" || key === "tdsPpm");
    const text = waiting ? "Waiting" : switchedOff ? "Sensor off" : r.text;
    if (value.dataset.shown === text) continue;
    value.dataset.shown = text;
    // "Below 55 ppm" is too wide for the row, so "Below" sits above the number
    const [, over, rest] = text.match(/^(Below) (.*)$/) || [, "", text];
    value.textContent = rest;
    if (over) value.prepend(make("small", { className: "over", textContent: `${over} ` }));
    value.classList.toggle("none", !r.ok);
    value.classList.toggle("skeleton", waiting);
    if (r.unit) value.append(make("small", { textContent: ` ${r.unit}` }));
  }
}

function renderSparks() {
  const now = source.now(), span = defaultHours(st.history, now) === 6 ? 6 : 24;
  for (const key of ORDER) drawSpark(rows[key].viz, st.history, key, now - span * HOUR, now, gapMs(st.live));
  st.span = span;
}

function renderPump(l, now) {
  const live = st.live, isLive = l.state === "live", plan = planOf(live), known = isLive || l.state === "asleep";
  const byPlan = l.state === "asleep" && now < pumpEnd(live), running = isLive && live.relay2 === true;
  const text = running ? `On, ${duration(pumpLeft(live, now))} left`
    : byPlan ? `Should be running until about ${clock(pumpEnd(live))}`
    : known ? `Off. Runs for ${plan.pumpMin} minutes ${everyText(plan.cycleMin)}.`
    : l.state === "updating" ? "Off while the firmware installs." : l.state === "waiting" ? "Waiting for the board" : `Not known while ${st.online ? "the board is" : "you're"} offline.`;
  const block = controlBlock({ user: st.user, role: st.role, link: l.state });
  const why = l.state === "waiting" || l.state === "offline" ? "" : !isLive ? controlBlock({ user: {}, role: "operator", link: l.state }) : st.user ? block || "" : "You'll be asked to sign in";
  const c = known ? cycleParts(live, now) : null, wanted = st.wish ?? planOf(st.settings).pumpMin;
  const middle = dialText({ live, link: l.state, now });
  for (const k of controls) {
    k.draw({ c, cycleMin: plan.cycleMin, wishTo: c && wanted !== plan.pumpMin ? c.pumpFrom + wanted / plan.cycleMin : 0, running: running || byPlan, text: middle, clock });
    setText(k.state, text);
    setText(k.block, why);
    // Signed out, the button leads to sign-in instead of being a dead end
    k.button.disabled = st.user ? !!block || !!st.pending : !isLive;
    k.button.setAttribute("aria-busy", String(!!st.pending));
    setText(k.button, st.pending ? (st.pending.action === "pump_on" ? "Starting" : "Stopping") : running ? "Stop air pump" : "Run air pump");
    k.button.classList.toggle("plain", running);
    k.button.dataset.action = running ? "pump_off" : "pump_on";
  }
}

function renderSettings(l) {
  const live = st.live, plan = planOf(live), block = accountBlock({ user: st.user, role: st.role });
  // Until the settings load, show what the board last said it uses, and let nobody change it
  const loaded = st.settings !== undefined, sure = loaded || !!live, from = loaded ? st.settings : live;
  const want = { developer: from?.developer === true, ...planOf(from) }, locked = !!block || !loaded || !st.online || !!st.saved;
  $("planNote").hidden = !block;
  setText("planBlock", !st.user ? "Only the team can change these." : block?.replace("use the controls", "change these") || "");
  $("planNote").querySelector("button").hidden = !!st.user;
  const minutes = st.wish ?? want.pumpMin;
  setText("pumpMinText", sure ? `${minutes} min` : "Not known yet");
  if (st.wish === null && $("pumpMin").value !== String(minutes)) $("pumpMin").value = minutes;
  $("pumpMin").setAttribute("aria-valuetext", `${minutes} minutes`);
  $("pumpMin").style.setProperty("--to", `${(minutes - 5) * 10}%`);
  const known = live && !st.saved;
  setText("pumpHelp", known ? settingText({ wanted: want.pumpMin, used: plan.pumpMin, live, link: l.state, help: "How long it runs after each check." }) : "How long it runs after each check.");
  setText("cycleHelp", known ? settingText({ wanted: want.cycleMin, used: plan.cycleMin, live, link: l.state, help: "The board sleeps in between." }) : "The board sleeps in between.");
  const viewer = !st.user || (st.role !== undefined && st.role !== "operator");
  setText("devHelp", (sure ? developerText({ wanted: want.developer, live, link: l.state, locked: viewer }) : "Not known yet.") + (viewer ? " Only the team can change this." : ""));
  for (const r of all("[name=cycle]")) { const chosen = sure && r.value === String(want.cycleMin); if (r.checked !== chosen) r.checked = chosen; }
  $("developer").checked = want.developer;
  $("pumpMin").disabled = $("cycleMin").disabled = $("developer").disabled = locked;
}

function renderBoard(l, now, count) {
  const live = st.live, rssi = live?.rssi;
  const list = l.state === "live" || l.state === "asleep" ? checks({ live, restarts: count }) : [];
  $("checks").hidden = $("toChecks").hidden = $("badge").hidden = !list.length;
  if ($("checkList").dataset.shown !== list.join()) {
    $("checkList").dataset.shown = list.join();
    // "Sensor: what to do" reads as a heading and a line
    $("checkList").replaceChildren(...list.map((t) => { const i = t.indexOf(": "); return make("li", {}, make("h3", { textContent: t.slice(0, i) }), make("p", { textContent: t[i + 2].toUpperCase() + t.slice(i + 3) })); }));
    setText("toChecksText", list.length === 1 ? "1 thing to check" : `${list.length} things to check`);
    setText("badge", String(list.length));
    $("badge").setAttribute("aria-label", `, ${list.length} to check`);
  }
  setText("connText", l.text);
  setText("lastText", live?.ts ? `${clock(live.ts)}, ${ago(now - live.ts)}` : "None yet");
  setText("restartText", st.historyState !== "ready" ? "Loading" : count ? `${count} in the last 24 hours` : "None recorded in the last 24 hours");
  setText("wifiText", typeof rssi !== "number" ? "Not known" : `${rssi > -67 ? "Good" : rssi > -80 ? "Fair" : "Weak"} (${rssi} dBm)`);
  setText("fwText", live === undefined ? "Loading" : firmwareText({ live, offer: st.firmware, link: l.state }));
  setText("accountText", !st.user ? "Not signed in. You can still see everything." : `${st.user.email}${st.role === "operator" || st.role === undefined ? "" : ". This account can only view."}`);
  setText("account", st.user ? "Sign out" : "Sign in");
}

function renderStatus() {
  if (!source) return;   // Firebase can report its connection before createSource() returns
  const now = source.now(), live = st.live, l = link(), count = restarts(st.history, now);
  $("link").dataset.state = l.state;
  setText("linkText", SHORT[l.state]);
  // Only a change of state is read aloud, not the age counting up
  if (st.said !== l.state) {
    if (st.said) setText("announce", l.state === "live" ? "Live readings" : l.text);
    st.said = l.state;
  }
  document.body.classList.toggle("stale", l.state === "offline" || l.state === "waiting");
  const v = verdict({ live, link: l.state, now, restarts: count, online: st.online || !!st.problem || l.state === "waiting" });
  if (l.state === "waiting" && live?.ts) v.detail = `Showing the values from ${ago(now - live.ts)}.`;
  if (st.problem) v.detail = st.problem;
  setText("verdictTitle", v.title);
  setText("verdictDetail", v.detail);
  if (document.title !== `${v.title} | Aqua Regen`) document.title = `${v.title} | Aqua Regen`;
  const lines = `Last ${st.span === 6 ? 6 : 24} hours`;
  setText("age", !live?.ts ? lines : l.state === "live" ? lines : `Measured ${ago(now - live.ts)}`);
  renderPump(l, now);
  renderSettings(l);
  renderBoard(l, now, count);
  renderNow();
}

function renderNow() {
  const r = readMetric(st.metric, st.live);
  setText("historyNow", st.live === undefined ? "" : r.ok ? `${r.text}${r.unit ? ` ${r.unit}` : ""}` : "No reading now");
  setText("historyAge", r.ok && source && link().state !== "live" ? `Measured ${ago(source.now() - st.live.ts)}` : "");
}

function renderHistory() {
  const m = METRICS[st.metric], to = source.now(), from = to - st.hours * HOUR, live = st.live, long = st.hours > 24;
  setText("historyTitle", m.name);
  for (const r of all("[name=hours]")) r.checked = Number(r.value) === st.hours;
  for (const r of all("[name=metric]")) r.checked = r.value === st.metric;
  renderNow();
  if (st.screen !== "history") return;   // a hidden chart has no size to draw in
  $("chart").classList.toggle("wetDry", st.metric === "wet");   // two values need less height
  const empty = st.historyState === "failed" ? "History can't be loaded."
    : st.historyState === "loading" ? (st.online ? "Loading history" : "History will load when you're back online.")
    : `No ${m.name.toLowerCase()} readings in this period.`;
  // While awake, the newest saved point can be a minute old, so the live reading completes the line
  const list = live?.ts && link().state === "live" ? [...st.history, live] : st.history;
  st.points = chart.draw(list, st.metric, from, to, gapMs(live), empty);
  $("historyNote").hidden = st.historyState !== "failed";
  const when = (ts) => new Date(ts).toLocaleString([], { ...(long && { weekday: "short" }), hour: "numeric", minute: "2-digit" });
  const f = facts(list, st.metric, from, to);
  $("facts").replaceChildren(...f.map((x) => make("div", {}, make("dt", { textContent: x.label }), make("dd", {}, make("strong", { textContent: x.value }),
    make("span", { textContent: x.label === "Changes" ? "between wet and dry" : st.metric === "wet" ? (x.ts ? `since ${when(x.ts)}` : "for the whole period") : when(x.ts) })))));
  $("log").hidden = !st.points.length;
  renderTable();
}

function renderTable() {
  if (!$("log").open) return;   // built only when someone looks at it
  setText("valueHead", METRICS[st.metric].name);
  $("rows").replaceChildren(...st.points.slice().reverse().map((p) => {
    const when = new Date(p.ts).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    return make("tr", {}, make("td", { textContent: when }), make("td", { textContent: valueText(st.metric, p.v) }));
  }));
}
$("log").addEventListener("toggle", renderTable);

// ---------- Screens ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)");
function go(first) {
  const [name, key] = location.hash.slice(1).split("/");
  const screen = document.querySelector(`[data-screen="${CSS.escape(name)}"]`) ? name : "home", from = st.screen;
  const show = () => {
    st.screen = screen;
    if (METRICS[key]) st.metric = key;
    for (const s of all("[data-screen]")) s.hidden = s.dataset.screen !== screen;
    for (const a of all("[data-tab]")) { if (a.dataset.tab === screen) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    if (source && screen === "history") renderHistory();
    if (!first && from !== screen) { scrollTo(0, 0); document.querySelector(`[data-screen="${screen}"] h1`).focus({ preventScroll: true }); }
  };
  if (first || from === screen || !document.startViewTransition || calm.matches) return show();
  // The small line of the chosen reading grows into the full chart, and shrinks back
  const spark = rows[METRICS[key] ? key : st.metric].viz, big = $("chart");
  const [before, after] = from === "home" && screen === "history" && METRICS[key] ? [spark, big] : from === "history" && screen === "home" ? [big, spark] : [];
  if (before) before.style.viewTransitionName = "line";
  const t = document.startViewTransition(() => {
    show();
    if (before) { before.style.viewTransitionName = ""; after.style.viewTransitionName = "line"; }
  });
  t.finished.catch(() => {}).finally(() => { if (after) after.style.viewTransitionName = ""; });
}
addEventListener("hashchange", () => go());

// ---------- Actions ----------
let clearing;
function feedback(text, bad = false) {
  clearTimeout(clearing);
  clearing = setTimeout(() => { if (!st.pending) $("feedback").textContent = ""; }, bad ? 12000 : 4000);
  $("feedback").textContent = text;
  $("feedback").classList.toggle("bad", bad);
}

const DONE = { pump_on: "Air pump started", pump_off: "Air pump stopped" };

async function send(action) {
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const fail = (text) => {
    if (st.pending?.id !== id) return;
    st.pending = null;
    feedback(text, true);
    renderStatus();
  };
  st.pending = { id, action };
  renderStatus();
  setTimeout(() => fail("The board didn't confirm. Check whether the pump changed before trying again."), 10000);
  try { await source.send(id, action); } catch (e) { fail(`Not sent: ${e.message}`); }
}

async function save(change) {
  const now = { developer: st.settings?.developer === true, ...planOf(st.settings) };
  try {
    await source.saveSettings({ ...now, ...change });
    feedback("Saved");
  } catch (e) { feedback(`Not saved: ${e.message}`, true); }
  st.wish = null;
  renderStatus();   // shows the saved value again if it was refused
}

const on = {
  connection(v) {
    if (!v && st.everOnline && st.online) allowReconnect();
    st.everOnline ||= v;
    st.online = v || (!st.everOnline && navigator.onLine !== false);   // don't report a lost connection before the first one
    renderStatus();
  },
  live(v) {
    const first = st.live === undefined || st.saved;
    st.live = v;
    st.saved = false;
    st.problem = "";
    if (st.pending && v?.ackId === st.pending.id) { const { action } = st.pending; st.pending = null; feedback(DONE[action]); navigator.vibrate?.(15); }
    renderReadings();
    renderStatus();
    // The line follows each reading, unless someone is reading the chart or its table
    if (source && (first || (!chart.isReading() && !$("log").open))) renderHistory();
  },
  history(list) {
    st.history = list;
    st.historyState = "ready";
    if (!st.rangeSet && list.length) { st.rangeSet = true; st.hours = defaultHours(list, source.now()); }
    renderSparks();
    renderStatus();
    if (!chart.isReading()) renderHistory();
  },
  settings(v) { st.settings = v; renderStatus(); },
  firmware(v) { st.firmware = v; renderStatus(); },
  historyProblem() { st.historyState = "failed"; renderStatus(); renderHistory(); },
  user(user, role) { st.user = user; st.role = role; renderStatus(); },
  problem(text) { st.problem = text; renderStatus(); },
};

go(true);
renderReadings();
const { createSource } = await import(demo ? "./source-demo.js" : "./source-firebase.js").catch((e) => {
  setText("verdictTitle", "You're offline");
  setText("verdictDetail", "Check this device's internet, then try again.");
  setText("linkText", SHORT.offline);
  $("link").dataset.state = "offline";
  $("retry").hidden = false;
  throw e;
});
source = createSource(on);
const loadHistory = () => source.watchHistory(source.now() - WEEK - 3 * HOUR);
if (st.history.length) renderSparks();
renderStatus();
loadHistory();
renderHistory();

setInterval(renderStatus, 1000);   // notices silence, not only new data
setInterval(() => { renderSparks(); if (!chart.isReading()) renderHistory(); }, 60000);
setTimeout(() => { if (!st.everOnline) { st.online = false; renderStatus(); } }, 10000);
let resizing;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(renderHistory, 120); });

function openSignIn() {
  $("signinError").textContent = "";
  $("signin").showModal();
}
for (const { button } of controls) button.addEventListener("click", () => { if (st.user) send(button.dataset.action); else openSignIn(); });
// While the slider moves, the dial shows what the new time would look like. It is saved when released.
$("pumpMin").addEventListener("input", (e) => { st.wish = Number(e.target.value); renderStatus(); });
$("pumpMin").addEventListener("change", (e) => save({ pumpMin: Number(e.target.value) }));
$("cycleMin").addEventListener("change", (e) => save({ cycleMin: Number(e.target.value) }));
$("developer").addEventListener("change", (e) => save({ developer: e.target.checked }));
$("range").addEventListener("change", (e) => { st.rangeSet = true; st.hours = Number(e.target.value); renderHistory(); });
$("metrics").addEventListener("change", (e) => { st.metric = e.target.value; history.replaceState(null, "", `#history/${st.metric}`); renderHistory(); });
for (const b of all("[data-reload-history]")) b.addEventListener("click", () => { st.historyState = "loading"; renderHistory(); loadHistory(); });
$("retry").addEventListener("click", () => location.reload());

$("account").addEventListener("click", () => { if (st.user) source.signOut(); else openSignIn(); });
for (const b of all("[data-signin]")) b.addEventListener("click", openSignIn);
$("cancel").addEventListener("click", () => $("signin").close());
$("signin").addEventListener("click", (e) => { if (e.target === $("signin")) $("signin").close(); });   // a tap outside the sheet
$("signinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target, f = new FormData(form);
  $("signinGo").disabled = true;
  setText("signinGo", "Signing in");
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
  $("signinGo").disabled = false;
  setText("signinGo", "Sign in");
});

// ---------- Appearance and installing ----------
const dark = matchMedia("(prefers-color-scheme: dark)");
const themeChoice = () => { try { return localStorage.getItem("theme") || "light"; } catch { return "light"; } };
function applyTheme(choice) {
  document.documentElement.dataset.theme = choice === "system" ? (dark.matches ? "dark" : "light") : choice;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.body).backgroundColor;
}
for (const r of all("[name=theme]")) r.checked = r.value === themeChoice();
applyTheme(themeChoice());
$("theme").addEventListener("change", (e) => { try { localStorage.setItem("theme", e.target.value); } catch { /* lasts until the app closes */ } applyTheme(e.target.value); });
dark.addEventListener("change", () => applyTheme(themeChoice()));

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let askInstall;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  askInstall = e;
  setText("installText", "Opens like any other app, with its own icon.");
  $("installRow").hidden = $("install").hidden = false;
});
addEventListener("appinstalled", () => { $("installRow").hidden = true; });
$("install").addEventListener("click", async () => { askInstall.prompt(); await askInstall.userChoice; $("installRow").hidden = true; });
if (!installed && /iPhone|iPad/.test(navigator.userAgent)) {   // iPhones have no install button to offer
  setText("installText", "In Safari, choose Share, then Add to Home Screen.");
  $("installRow").hidden = false;
  $("install").hidden = true;
}
if (!demo && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Offline use isn't available:", e.message));
