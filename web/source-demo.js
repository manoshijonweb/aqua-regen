// Made-up readings, so the page can be tried without Firebase or the ESP32.
// Add ?demo=1 to the address: the board is asleep between hourly checks.
// &awake=1 shows it awake, &pumping=1 in its hourly pump run, &offline=1 after a missed check, &nopower=1 without the power monitor.
export function createSource(on) {
  const q = new URLSearchParams(location.search), start = Date.now(), MIN = 60000, H = 60 * MIN, RUN = 12 * MIN;
  const wave = (t, period, size) => size * Math.sin(t / period);
  // The last hourly check, and the hour it belongs to
  const checked = start - (q.has("offline") ? 95 : q.has("pumping") ? 3 : 23) * MIN;
  const s = { relay2: false, developer: false, ackId: "" };
  let awake = q.has("awake"), pumpAt = 0, timer;

  const sample = (t) => {
    const r = {
      ts: t,
      tempC: 24 + wave(t, 5.2e6, 2.4) + wave(t, 4e5, 0.2),
      hum: 47 + wave(t, 7e6, 8) + wave(t, 6e5, 0.8),
      tdsPpm: 88 + wave(t, 3e7, 9) + wave(t, 5e6, 3),
      wet: t < start - 10 * H || t > start - 4 * H,   // one dry spell
    };
    if (!q.has("nopower")) {
      r.busV = 12.1 + wave(t, 9e5, 0.08);
      r.mA = 180 + wave(t, 8e5, 14);
      r.W = r.busV * r.mA / 1000;
    }
    return r;
  };

  function report(t) {
    if (s.relay2 && t - pumpAt >= RUN) s.relay2 = false;
    const r = sample(t), left = s.relay2 ? Math.ceil((RUN - (t - pumpAt)) / 1000) : 0;
    if (s.relay2 && r.mA) { r.mA += 650; r.W = r.busV * r.mA / 1000; }
    on.live({ ...r, ...s, relay1: awake, inaOk: !q.has("nopower"), sensorPower: true, rssi: -58, version: "3f9c2a1", pumpLeftS: left,
      pumpUntilS: awake ? left : RUN / 1000, nextInS: Math.max(0, Math.round((checked + H - t) / 1000)), uptimeS: Math.round((t - start) / 1000) });
  }
  const wake = () => { awake = true; clearInterval(timer); report(Date.now()); timer = setInterval(() => report(Date.now()), 2000); };

  setTimeout(() => {
    on.connection(true);
    on.user(null);
    on.settings({ developer: false });
    on.firmware({ md5: "3f9c2a1d0b7e4c5a8f6e2d1c0b9a8f7e" });
    if (awake) wake(); else report(checked);
  });

  return {
    now: () => Date.now(),
    watchHistory(from) {
      const list = [];
      for (let t = checked, i = 0; t >= from; t -= H, i++) if (i !== 7 && i !== 8) list.unshift(sample(t));   // two missed checks, to show a gap
      on.history(list);
    },
    async send(id, action) {
      setTimeout(() => {
        if (action === "pump_on" && !s.relay2) { s.relay2 = true; pumpAt = Date.now(); }
        if (action === "pump_off") s.relay2 = false;
        s.ackId = id;
        report(Date.now());
      }, 400);
    },
    async setDeveloper(developer) {
      on.settings({ developer });
      setTimeout(() => { s.developer = developer; if (developer) wake(); else if (awake) report(Date.now()); }, 4000);   // the demo wakes quickly
    },
    async signIn(email) { on.user({ email }, "operator"); },
    async signOut() { on.user(null); },
  };
}
