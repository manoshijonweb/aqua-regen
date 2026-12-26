// Needs the Firebase emulator. See README, "Tests".
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { ref, get, set, serverTimestamp } from "firebase/database";
import { readFileSync } from "node:fs";
import test, { before, after } from "node:test";

const P = "devices/aqua-regen-1";
let env, anon, device, operator, stranger;
const command = (uid, extra = {}) => ({ id: "a1b2c3d4-abcd", action: "pump_on", ts: serverTimestamp(), uid, ...extra });
before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-aqua", database: { rules: readFileSync("database.rules.json", "utf8"), host: "127.0.0.1", port: 9000 } });
  await env.withSecurityRulesDisabled((c) => set(ref(c.database(), "roles"), { dev: "device", op: "operator" }));
  anon = env.unauthenticatedContext().database();
  device = env.authenticatedContext("dev").database();
  operator = env.authenticatedContext("op").database();
  stranger = env.authenticatedContext("who").database();
});
after(() => env.cleanup());

test("anyone can view readings, not commands or roles", async () => {
  await assertSucceeds(get(ref(anon, `${P}/live`)));
  await assertSucceeds(get(ref(anon, `${P}/history`)));
  await assertFails(get(ref(anon, `${P}/command`)));
  await assertFails(get(ref(anon, "roles")));
});
test("only the device writes readings", async () => {
  await assertSucceeds(set(ref(device, `${P}/live`), { tempC: 20 }));
  for (const db of [anon, stranger, operator]) await assertFails(set(ref(db, `${P}/live`), { tempC: 99 }));
});
test("only an operator sends commands", async () => {
  await assertSucceeds(set(ref(operator, `${P}/command`), command("op")));
  for (const [db, uid] of [[anon, "x"], [stranger, "who"], [device, "dev"]]) await assertFails(set(ref(db, `${P}/command`), command(uid)));
  await assertSucceeds(get(ref(device, `${P}/command`)));
});
test("bad commands are refused", async () => {
  for (const extra of [{ action: "explode" }, { action: "router_off" }, { ts: 1 }, { uid: "someone" }, { id: "x" }, { more: 1 }])
    await assertFails(set(ref(operator, `${P}/command`), command("op", extra)));
});
test("anyone sees the developer switch, only an operator sets it", async () => {
  const s = (uid, extra = {}) => ({ developer: true, ts: serverTimestamp(), uid, ...extra });
  await assertSucceeds(set(ref(operator, `${P}/settings`), s("op")));
  await assertSucceeds(get(ref(anon, `${P}/settings`)));
  for (const [db, uid] of [[anon, "x"], [stranger, "who"], [device, "dev"]]) await assertFails(set(ref(db, `${P}/settings`), s(uid)));
  for (const extra of [{ developer: "yes" }, { ts: 1 }, { uid: "someone" }, { more: 1 }]) await assertFails(set(ref(operator, `${P}/settings`), s("op", extra)));
});
test("pump time and check interval only take allowed values", async () => {
  const s = (extra) => set(ref(operator, `${P}/settings`), { developer: false, ts: serverTimestamp(), uid: "op", ...extra });
  for (const ok of [{ pumpMin: 5 }, { pumpMin: 15, cycleMin: 30 }, { cycleMin: 60 }, { pumpMin: 12, cycleMin: 120 }]) await assertSucceeds(s(ok));
  for (const bad of [{ pumpMin: 4 }, { pumpMin: 16 }, { pumpMin: 7.5 }, { pumpMin: "12" }, { cycleMin: 45 }, { cycleMin: 0 }, { cycleMin: "60" }]) await assertFails(s(bad));
});
test("nobody can give themselves a role", async () => {
  for (const [db, uid] of [[stranger, "who"], [operator, "op"]]) await assertFails(set(ref(db, `roles/${uid}`), "device"));
});
test("anyone sees which firmware is offered; only the board downloads it; nobody writes either", async () => {
  await env.withSecurityRulesDisabled((c) => set(ref(c.database(), `${P}/firmwareFiles/abc`), ["AAAA"]));
  await assertSucceeds(get(ref(anon, `${P}/firmware`)));
  await assertSucceeds(get(ref(device, `${P}/firmwareFiles/abc/0`)));
  for (const db of [anon, stranger, operator]) await assertFails(get(ref(db, `${P}/firmwareFiles/abc/0`)));
  for (const db of [anon, stranger, operator, device]) {
    await assertFails(set(ref(db, `${P}/firmware`), { md5: "x" }));
    await assertFails(set(ref(db, `${P}/firmwareFiles/abc`), ["BBBB"]));
  }
});
