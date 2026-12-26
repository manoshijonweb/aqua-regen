// Lets the app open without internet. Its own files come from the network first, so a new version is used straight away.
const CACHE = "aqua-regen-2";
const SHELL = ["./", "app.js", "chart.js", "config.js", "dial.js", "model.js", "source-firebase.js", "styles.css", "manifest.webmanifest",
  "fonts/geist.woff2", "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];
const SDK = ["app", "auth", "database"].map((n) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${n}.js`);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all([c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))), c.addAll(SDK)])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

let savedUntil = 0;   // after one failure the other files also come from the saved copy, so old and new are never mixed
async function networkFirst(request) {
  const cache = await caches.open(CACHE), page = request.mode === "navigate";
  const saved = () => cache.match(page ? "./" : request, { ignoreSearch: true });
  if (Date.now() < savedUntil) { const hit = await saved(); if (hit) return hit; }
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), page ? 4000 : 10000);
  try {
    const fresh = await fetch(request, { signal: stop.signal });
    clearTimeout(timer);   // it answered, so a slow download may take its time
    if (fresh.ok) cache.put(page ? "./" : request, fresh.clone());
    return fresh;
  } catch {
    savedUntil = Date.now() + 10000;
    return await saved() || fetch(request);
  }
}

self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET") return;
  if (SDK.includes(request.url)) e.respondWith(caches.match(request).then((saved) => saved || fetch(request)));   // these never change
  else if (url.origin === location.origin && !url.searchParams.has("demo") && !url.pathname.startsWith("/__/")) e.respondWith(networkFirst(request));
});
