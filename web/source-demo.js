// Made-up readings, so the page can be tried without Firebase or the ESP32.
// Add ?demo=1 to the address: the board is asleep between hourly checks.
// &awake=1 shows it awake, &pumping=1 in its pump run, &offline=1 after a missed check, &updating=1 installing firmware,
// &nopower=1 without the current sensor, &nosensors=1 without the water sensors' 5 V, &restarts=1 after repeated power losses, &busy=1 with a week of minute readings, &drop=1 with a short loss of connection.
export function createSource(on) {
  const q = new URLSearchParams(location.search), start = Date.now(), MIN = 60000, H = 60 * MIN;
  const wave = (t, period, size) => size * Math.sin(t / period);
  // The last hourly check, and the hour it belongs to
  const checked = start - (q.has("offline") ? 95 : q.has("pumping") || q.has("updating") ? 3 : 23) * MIN;
  const s = { relay2: false, developer: false, ackId: "", pumpMin: 12, cycleMin: 60, update: q.has("updating") ? "Installing" : "Up to date" };
  let settings = { developer: false, pumpMin: 12, cycleMin: 60 };
  let awake = q.has("awake"), pumpAt = 0, timer;

  const sample = (t) => {
    const r = {
      ts: t,
      tempC: 24 + wave(t, 5.2e6, 2.4) + wave(t, 4e5, 0.2),
      hum: 47 + wave(t, 7e6, 8) + wave(t, 6e5, 0.8),
      tdsPpm: 88 + wave(t, 3e7, 9) + wave(t, 5e6, 3),
      wet: t < start - 10 * H || t > start - 4 * H,   // one dry spell
    };
    if (q.has("nosensors") && t > start - 5 * H) { delete r.wet; delete r.tdsPpm; }
    if (!q.has("nopower")) r.mA = 30 + wave(t, 8e6, 9) + wave(t, 8e5, 3);
    return r;
  };

  function report(t) {
    const RUN = s.pumpMin * MIN;
    if (s.relay2 && t - pumpAt >= RUN) s.relay2 = false;
    const r = sample(t), left = s.relay2 ? Math.ceil((RUN - (t - pumpAt)) / 1000) : 0;
    if (s.relay2 && r.mA) { r.mA += 90; }
    on.live({ ...r, ...s, relay1: awake, inaOk: !q.has("nopower"), sensorPower: true, rssi: -58, version: "3f9c2a1", pumpLeftS: left,
      pumpUntilS: awake ? left : RUN / 1000, nextInS: Math.max(0, Math.round((checked + s.cycleMin * MIN - t) / 1000)), uptimeS: Math.round((t - start) / 1000) });
  }
  const wake = () => { awake = true; clearInterval(timer); report(Date.now()); timer = setInterval(() => report(Date.now()), 2000); };

  setTimeout(() => {
    on.connection(true);
    on.user(null);
    on.settings(settings);
    on.firmware({ md5: q.has("updating") ? "9d41b07c0b7e4c5a8f6e2d1c0b9a8f7e" : "3f9c2a1d0b7e4c5a8f6e2d1c0b9a8f7e" });
    if (awake) wake(); else report(checked);
    if (q.has("drop")) { setTimeout(() => on.connection(false), 1500); setTimeout(() => on.connection(true), 4500); }
  });

  return {
    now: () => Date.now(),
    watchHistory(from) {
      const list = [];
      for (let t = checked, i = 0; t >= from; t -= H, i++) if (i !== 7 && i !== 8) list.unshift(sample(t));   // two missed checks, to show a gap
      if (q.has("busy")) for (let t = checked - 7 * 24 * H; t < checked; t += MIN) list.push(sample(t));
      if (q.has("restarts")) for (const i of [2, 4, 5, 9]) list.at(-i).boot = "power";
      on.history(list.sort((a, b) => a.ts - b.ts));
    },
    async send(id, action) {
      setTimeout(() => {
        if (action === "pump_on" && !s.relay2) { s.relay2 = true; pumpAt = Date.now(); }
        if (action === "pump_off") s.relay2 = false;
        s.ackId = id;
        report(Date.now());
      }, 400);
    },
    async saveSettings(next) {
      settings = next;
      on.settings(next);
      setTimeout(() => { Object.assign(s, settings); if (s.developer) wake(); else if (awake) report(Date.now()); }, 4000);   // the demo wakes quickly
    },
    async signIn(email) { on.user({ email }, "operator"); },
    async signOut() { on.user(null); },
  };
}
