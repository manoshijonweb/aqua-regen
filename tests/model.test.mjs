import test from "node:test";
import assert from "node:assert/strict";
import { METRICS, readMetric, linkState, segments, niceScale, controlBlock, accountBlock, developerText, firmwareText, ago, duration, verdict } from "../web/model.js";

test("missing or bad values are never shown as a number", () => {
  for (const live of [undefined, null, {}, { tempC: null }, { tempC: NaN }]) assert.equal(readMetric("tempC", live).text, "No reading");
  assert.equal(readMetric("wet", {}).text, "No reading");
  assert.equal(readMetric("mA", { mA: 0 }).text, "0");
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
  assert.equal(v({}, "asleep", 60000).title, "Air pump running"); assert.match(v({}, "asleep", 60000).detail, /should be running/);   // planned, not confirmed
  assert.equal(v({}, "asleep", 800000).title, "All is well"); assert.match(v({}, "asleep", 800000).detail, /next check is at about/);
  assert.match(v({}, "asleep", 3100000).detail, /due now/); assert.match(v({}, "offline", H * 2).detail, /missed its check/);
  assert.equal(v({}, "offline").title, "No new readings"); assert.equal(v(undefined, "waiting").title, "Connecting");
});
test("developer mode says what the board has really done", () => {
  const d = (wanted, developer, link) => developerText({ wanted, live: { ...full, developer }, link });
  assert.match(d(true, true, "live"), /^On/); assert.match(d(true, false, "asleep"), /next wake-up/); assert.match(d(true, false, "live"), /Switching on/);
  assert.match(d(true, false, "offline"), /back online/); assert.match(d(false, true, "live"), /Switching off/); assert.match(d(false, false, "asleep"), /^Off/);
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
