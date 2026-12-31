import test from "node:test";
import assert from "node:assert/strict";
import { METRICS, readMetric, linkState, segments, niceScale, controlBlock, accountBlock, developerText, firmwareText, ago, duration, verdict, planOf, gapMs, everyText, thin, restarts, checks, settingText, cycleParts, dialText, facts, defaultHours, valueText } from "../web/model.js";

test("missing or bad values are never shown as a number", () => {
  for (const live of [undefined, null, {}, { tempC: null }, { tempC: NaN }]) assert.equal(readMetric("tempC", live).text, "No reading");
  assert.equal(readMetric("wet", {}).text, "No reading");
  assert.equal(readMetric("mA", { mA: 0 }).text, "0");
  assert.equal(readMetric("mA", { mA: -0.2 }).text, "0");   // never "-0"
  assert.equal(readMetric("mA", { mA: -3 }).text, "-3");
});
test("power and voltage are not on the page, current is", () => { assert.deepEqual(Object.keys(METRICS), ["tempC", "hum", "wet", "tdsPpm", "mA"]); });
test("values format with their units", () => {
  assert.deepEqual(readMetric("tempC", { tempC: 23.6 }), { ok: true, text: "23.6", unit: "°C" });
  assert.equal(readMetric("wet", { wet: false }).text, "Dry");
});
test("offline after 10 seconds", () => {
  const s = (age, browserOnline = true) => linkState({ live: { ts: 100000 }, now: 100000 + age, browserOnline }).state;
  assert.equal(s(2000), "live"); assert.equal(s(10000), "live"); assert.equal(s(10001), "offline"); assert.equal(s(0, false), "offline");
  assert.equal(linkState({ live: undefined, now: 0, browserOnline: true }).state, "waiting");
  assert.equal(linkState({ live: null, now: 0, browserOnline: true }).state, "offline");
});
test("history breaks at gaps and missing values", () => {
  const H = 3600000, p = [{ ts: 0, mA: 1 }, { ts: H, mA: 2 }, { ts: 2 * H }, { ts: 3 * H, mA: 3 }, { ts: 5 * H, mA: 4 }];   // the 4th check was missed
  assert.deepEqual(segments(p, "mA").map((r) => r.length), [2, 1, 1]);
  assert.deepEqual(segments([{ ts: 0, wet: true }], "wet"), [[{ ts: 0, v: 1 }]]);
});
test("scale covers the data, including a flat line", () => {
  for (const [a, b] of [[23.6, 23.6], [0, 0], [70, 92], [-5, 3], [0.01, 0.02]]) {
    const s = niceScale(a, b, 0); assert.ok(s.lo <= a && s.hi >= b && s.ticks.length >= 2 && s.ticks.length < 9, `${a}-${b}`);
  }
});
test("small noise is not drawn as a swing", () => {
  const s = niceScale(92, 93, 0, 40);
  assert.ok(s.hi - s.lo >= 40 && s.lo >= 0 && s.lo <= 92 && s.hi >= 93);
  assert.equal(niceScale(0.1, 0.2, 0, 2).lo, 0);
});
test("controls need sign-in, the right role and a live board", () => {
  assert.match(controlBlock({ user: null, link: "live" }), /Sign in/);
  assert.match(controlBlock({ user: {}, role: null, link: "live" }), /can't use/);
  assert.match(controlBlock({ user: {}, role: "operator", link: "offline" }), /back online/);
  assert.match(controlBlock({ user: {}, role: "operator", link: "asleep" }), /while the board is awake/);
  assert.equal(accountBlock({ user: {}, role: "operator" }), null); assert.match(accountBlock({ user: {}, role: null }), /can't use/);
  assert.equal(controlBlock({ user: {}, role: "operator", link: "live" }), null);
});
test("ages read naturally", () => { assert.equal(ago(2000), "2 s ago"); assert.equal(ago(120000), "2 min ago"); });
const H = 3600000, full = { ts: 0, tempC: 20, hum: 50, tdsPpm: 90, wet: true, mA: 1, relay2: false, sensorPower: true, developer: false, nextInS: 3000, pumpUntilS: 720 };
test("a sleeping board is not called offline until it misses a wake-up", () => {
  const s = (now, x = {}) => linkState({ live: { ...full, ...x }, now, browserOnline: true }).state;
  assert.equal(s(5000), "live"); assert.equal(s(60000), "asleep"); assert.equal(s(3000000 + 599000), "asleep"); assert.equal(s(3000000 + 601000), "offline");
  assert.equal(s(60000, { developer: true }), "offline"); assert.equal(s(60000, { nextInS: undefined }), "offline");
});
test("the verdict never overclaims", () => {
  const v = (x, link = "live", now = 0) => verdict({ live: x && { ...full, ...x }, link, now });
  assert.equal(v({}).title, "All is well"); assert.equal(v({ wet: false }).title, "All is well");   // dry soil is not a fault
  assert.equal(v({ mA: undefined }).title, "One sensor is silent"); assert.match(v({ mA: undefined }).detail, /current sensor isn't/);
  assert.equal(v({ mA: undefined, tempC: undefined }).title, "Some sensors are silent"); assert.match(v({ mA: undefined, tempC: undefined }).detail, /air sensor and current sensor aren't/);
  assert.equal(v({ sensorPower: false, wet: undefined, tdsPpm: undefined }).title, "Water sensors are off");
  assert.match(v({ relay2: true, pumpLeftS: 602 }, "live", 2000).detail, /stops in 10 min/);
  assert.equal(v({}, "asleep", 60000).title, "All is well"); assert.match(v({}, "asleep", 60000).detail, /should be running/);   // planned, not confirmed
  // The pump runs for a good part of every cycle, and must not hide a silent sensor
  assert.equal(v({ relay2: true, pumpLeftS: 602 }).title, "All is well"); assert.equal(v({ relay2: true, pumpLeftS: 602, mA: undefined }).title, "One sensor is silent");
  assert.match(v({ tdsPpm: undefined }).detail, /dissolved solids sensor isn't/);   // the same name as its row
  assert.equal(v({}, "asleep", 800000).title, "All is well"); assert.match(v({}, "asleep", 800000).detail, /next check is at about/);
  assert.match(v({}, "asleep", 3100000).detail, /due now/); assert.match(v({}, "offline", H * 2).detail, /missed its check/);
  assert.equal(v({}, "offline").title, "No new readings"); assert.equal(v(undefined, "waiting").title, "Connecting");
});
test("developer mode says what the board has really done", () => {
  const d = (wanted, developer, link) => developerText({ wanted, live: { ...full, developer }, link });
  assert.match(d(true, true, "live"), /^On/); assert.match(d(true, false, "asleep"), /next wake-up/); assert.match(d(true, false, "live"), /Switching on/);
  assert.match(d(true, false, "offline"), /back online/); assert.match(d(false, true, "live"), /Switching off/); assert.match(d(false, false, "asleep"), /^Off/);
  assert.match(d(true, true, "offline"), /^On when the board was last seen/);   // it is on already, not about to be
  assert.doesNotMatch(developerText({ wanted: true, live: { ...full, developer: true }, link: "live", locked: true }), /Switch it off/);
});
test("durations read naturally", () => { assert.equal(duration(45), "45 s"); assert.equal(duration(720), "12 min"); assert.equal(duration(61), "2 min"); });
test("firmware row says what is running and what is waiting", () => {
  const f = (live, offer, link = "live") => firmwareText({ live: { ...full, ...live }, offer, link });
  assert.match(f({}, null), /hasn't reported/);
  assert.equal(f({ version: "abc1234" }, { md5: "abc1234ffff" }), "Version abc1234. Up to date.");
  assert.equal(f({ version: "abc1234" }, null), "Version abc1234. Up to date.");
  assert.match(f({ version: "abc1234" }, { md5: "def5678aaaa" }), /def5678 is waiting and installs within a minute/);
  assert.match(f({ version: "abc1234", nextInS: 600 }, { md5: "def5678aaaa" }, "asleep"), /next wake-up/);
  assert.match(f({ version: "abc1234", update: "Update failed, kept the old firmware" }, { md5: "def5678aaaa" }), /went back to abc1234/);
  assert.match(f({ version: "abc1234", update: "Update download failed, will retry" }, { md5: "def5678aaaa" }), /didn't finish/);
});
test("firmware row explains an update that was given up, and one in progress", () => {
  const f = (update) => firmwareText({ live: { ...full, version: "abc1234", update }, offer: { md5: "def5678aaaa" }, link: "live" });
  assert.match(f("Update stopped, the board kept restarting"), /lost power.*Fix its power supply/); assert.match(f("Installing"), /Installing version def5678/);
});
test("a board that goes quiet to install firmware is not called offline", () => {
  const s = (age, update = "Installing") => linkState({ live: { ...full, developer: true, update }, now: age, browserOnline: true }).state;
  assert.equal(s(5000), "live"); assert.equal(s(120000), "updating"); assert.equal(s(16 * 60000), "offline"); assert.equal(s(120000, "Up to date"), "offline");
  assert.match(verdict({ live: { ...full, update: "Installing" }, link: "updating", now: 1000 }).title, /Updating/);
  assert.match(controlBlock({ user: {}, role: "operator", link: "updating" }), /installing/);
});
test("the page follows the board's own pump time and check interval", () => {
  assert.deepEqual(planOf({}), { pumpMin: 12, cycleMin: 60 }); assert.deepEqual(planOf({ pumpMin: 5, cycleMin: 120 }), { pumpMin: 5, cycleMin: 120 }); assert.deepEqual(planOf(null), { pumpMin: 12, cycleMin: 60 });
  assert.deepEqual([30, 60, 120].map(everyText), ["every 30 minutes", "every hour", "every 2 hours"]);
  assert.equal(gapMs({ cycleMin: 30 }), 90 * 60000); assert.equal(gapMs({ cycleMin: 120 }), 180 * 60000);
  assert.equal(segments([{ ts: 0, mA: 1 }, { ts: 2 * H, mA: 1 }], "mA", 3 * H).length, 1);
});
test("a changed setting says when the board will use it", () => {
  const s = (wanted, used, link) => settingText({ wanted, used, live: full, link, help: "How long it runs." });
  assert.equal(s(12, 12, "live"), "How long it runs."); assert.match(s(10, 12, "live"), /few seconds/); assert.match(s(10, 12, "asleep"), /next check, at about/); assert.match(s(10, 12, "offline"), /back online/);
});
test("the cycle bar places the pump run and now", () => {
  const c = (x, now) => cycleParts({ ...full, nextInS: 3600, pumpUntilS: 780, ...x }, now);
  const a = c({}, 0); assert.equal(Math.round(a.pumpFrom * 60), 1); assert.equal(Math.round(a.pumpTo * 60), 13); assert.equal(a.at, 0);
  assert.equal(c({}, H / 2).at, 0.5); assert.equal(c({}, 2 * H).at, 1); assert.equal(cycleParts({ ts: 0 }, 0), null);
  const m = c({ relay2: true, pumpUntilS: 720, nextInS: 1800 }, 0); assert.ok(Math.abs(m.pumpFrom - 0.5) < 0.01 && Math.abs(m.pumpTo - 0.7) < 0.01);   // started by hand, mid-cycle
});
test("long histories are thinned to real readings, gaps kept", () => {
  const run = Array.from({ length: 1000 }, (_, i) => ({ ts: i * 60000, v: i % 7 })), t = thin(run, 30 * 60000);
  assert.ok(t.length <= 70 && t.every((p) => run.includes(p))); assert.equal(t.at(-1), run.at(-1));
  const few = [{ ts: 0, v: 1 }, { ts: H, v: 2 }]; assert.deepEqual(thin(few, 1000), few);
});
test("restarts are counted over one day and change the verdict", () => {
  const now = 100 * H, h = [{ ts: now - 30 * H, boot: "power" }, { ts: now - H, boot: "power" }, { ts: now - 2 * H, boot: "voltage" }, { ts: now - 3 * H, boot: "software" }, { ts: now }];
  assert.equal(restarts(h, now), 2);
  assert.equal(verdict({ live: full, link: "live", now: 0, restarts: 2 }).title, "All is well"); assert.match(verdict({ live: full, link: "live", now: 0, restarts: 3 }).title, /keeps restarting/);
});
test("what to check names the likely wire", () => {
  const c = (x, r = 0) => checks({ live: { ...full, rssi: -60, ...x }, restarts: r }).join(" ");
  assert.equal(c({}), ""); assert.match(c({ wet: undefined, tdsPpm: undefined }), /power and ground.*pin 27/); assert.match(c({ tdsPpm: undefined }), /signal wire.*pin 32/);
  assert.equal(c({ wet: undefined, tdsPpm: undefined, sensorPower: false }), ""); assert.match(c({ tempC: undefined }), /pin 33/); assert.match(c({ mA: undefined }), /pins 26 and 25/);
  assert.match(c({}, 3), /3 times/); assert.match(c({ rssi: -85 }), /Wi-Fi/);
});

test("a wet soil sensor shows as wet even when dissolved solids has no signal", () => {
  const live = { ts: 1, sensorPower: true, tempC: 27, hum: 55, mA: 0, wet: true, tdsMv: 0 };
  assert.equal(readMetric("wet", live).text, "Wet");
  assert.equal(checks({ live }).length, 1);
});
test("dissolved solids too low to measure says so instead of 0", () => {
  assert.deepEqual(readMetric("tdsPpm", { tdsPpm: 0 }), { ok: true, text: "Below 55", unit: "ppm" });
  assert.equal(readMetric("tdsPpm", { tdsPpm: 54 }).text, "Below 55"); assert.equal(readMetric("tdsPpm", { tdsPpm: 55 }).text, "55");
  assert.equal(valueText("tdsPpm", 0), "Below 55 ppm"); assert.equal(valueText("tdsPpm", 890), "890 ppm"); assert.equal(valueText("mA", 0), "0 mA");
  assert.equal(facts([{ ts: 1, tdsPpm: 0 }, { ts: 2, tdsPpm: 890 }], "tdsPpm", 0, 3)[0].value, "Below 55 ppm");
  assert.deepEqual(checks({ live: { ...full, tdsPpm: 0 } }), []);   // normal in filtered water, so not a thing to check
});
test("the page doesn't claim every sensor works while dissolved solids can't be measured", () => {
  // Pure water and a dirty or dry probe both arrive as 0
  for (const link of ["live", "asleep"]) for (const restarts of [0, 3]) {
    const v = verdict({ live: { ...full, tdsPpm: 0 }, link, now: 0, restarts }), text = `${v.title} ${v.detail}`;
    assert.doesNotMatch(text, /all is well|every sensor/i); assert.match(text, /too low to measure/);
  }
  assert.match(verdict({ live: { ...full, tdsPpm: 0 }, link: "live", now: 0 }).detail, /filtered water.*clean the probe/);
  assert.match(verdict({ live: { ...full, tdsPpm: 0 }, link: "live", now: 0, restarts: 3 }).detail, /^It restarted 3 times/);
  assert.equal(verdict({ live: { ...full, tdsPpm: 55 }, link: "live", now: 0 }).title, "All is well");
});

test("the middle of the dial says what happens next", () => {
  const live = { ts: 0, relay2: false, nextInS: 2040, pumpUntilS: 0, pumpLeftS: 0 }, at = (link, x = {}, now = 0) => dialText({ live: { ...live, ...x }, link, now });
  assert.deepEqual(at("asleep"), { big: "34 min", small: "to next check" });
  assert.deepEqual(at("live", { relay2: true, pumpLeftS: 540 }, 1000), { big: "9 min", small: "left to run" });
  assert.deepEqual(at("asleep", { pumpUntilS: 720 }, 120000), { big: "10 min", small: "left to run" });
  assert.deepEqual(at("asleep", {}, 2100000), { big: "Due", small: "next check" });
  assert.deepEqual(at("offline"), { big: "Offline", small: "Pump state not known" });
  assert.equal(at("updating").big, "Updating");
  assert.equal(at("live", { nextInS: undefined }).big, "Off");
  assert.equal(dialText({ live: undefined, link: "waiting", now: 0 }).small, "Connecting");
});

test("the facts under a chart come from every saved reading", () => {
  const h = [[1, 20], [2, 18.5], [3, 25], [4, 22]].map(([ts, tempC]) => ({ ts, tempC }));
  const f = facts(h, "tempC", 0, 10);
  assert.deepEqual(f.map((x) => [x.label, x.value, x.ts]), [["Lowest", "18.5 °C", 2], ["Highest", "25.0 °C", 3], ["Latest", "22.0 °C", 4]]);
  assert.deepEqual(facts(h, "tempC", 3, 10).map((x) => x.ts), [4, 3, 4]);   // only what is in the period
  assert.deepEqual(facts(h, "hum", 0, 10), []);
  const wet = facts([[1, true], [2, false], [3, true], [4, true]].map(([ts, w]) => ({ ts, wet: w })), "wet", 0, 10);
  assert.deepEqual(wet.map((x) => [x.label, x.value]), [["Latest", "Wet"], ["Changes", "2"]]);
  assert.equal(wet[0].ts, 3);                                              // wet since the third reading
  assert.equal(facts([{ ts: 1, wet: false }], "wet", 0, 10)[0].ts, null);   // no change seen, so no start time
});

test("a new setup opens on a period that has readings", () => {
  const H = 3600000, now = 100 * H, at = (...hours) => defaultHours(hours.map((h) => ({ ts: now - h * H })), now);
  assert.equal(at(1, 2, 20), 24);
  assert.equal(at(1, 2), 6);
  assert.equal(at(50, 90), 168);
  assert.equal(at(), 24);
});

test("losing this device's internet is not blamed on the board", () => {
  const live = { ts: 0, nextInS: 60 }, v = verdict({ live, link: "offline", now: 9e6, online: false });
  assert.equal(v.title, "You're offline");
  assert.doesNotMatch(v.detail, /board|ESP32/);
  assert.match(verdict({ live, link: "offline", now: 9e6 }).detail, /board missed/);
});

test("every file of the app is kept for offline use, with the right Firebase version", async () => {
  const { readdir, readFile } = await import("node:fs/promises"), web = new URL("../web/", import.meta.url);
  const sw = await readFile(new URL("sw.js", web), "utf8"), shell = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1]);
  const files = (await readdir(web, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll("\\", "/").split("/web/").pop().replace(/^\/+/, ""));
  assert.deepEqual(shell.filter((f) => f !== "./").sort(), files.filter((f) => !["index.html", "sw.js", "source-demo.js", "fonts/OFL.txt"].includes(f)).sort());
  const used = (await readFile(new URL("source-firebase.js", web), "utf8")).match(/firebasejs\/[\d.]+/g);
  assert.ok(used.length === 3 && used.every((v) => sw.includes(v)));
});

test("a chart's peaks and dips are never thinned away, so they match the facts under it", () => {
  const run = Array.from({ length: 1000 }, (_, i) => ({ ts: i * 60000, v: 20 + (i % 3) / 10 }));
  run[333].v = 31.5; run[612].v = 4;
  const t = thin(run, 30 * 60000), vs = t.map((p) => p.v);
  assert.equal(Math.max(...vs), 31.5);
  assert.equal(Math.min(...vs), 4);
  assert.ok(t.length <= 70);   // two for each stretch at most
  assert.ok(t.every((p, i) => !i || p.ts > t[i - 1].ts));   // in time order, none twice
});

test("an app without internet doesn't say the board is offline", () => {
  assert.match(linkState({ live: { ts: 1 }, now: 2, browserOnline: false }).text, /This app has lost its connection/);
  assert.doesNotMatch(verdict({ live: { ts: 1, developer: true, relay2: false, wet: true, tdsPpm: 1, tempC: 1, hum: 1, mA: 1 }, link: "live", now: 2 }).detail, /sleeping/);
});
