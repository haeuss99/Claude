// Offline-Hülle der App. Daten von Discogs laufen nie über diesen Cache.
const PREFIX = "platten-";
const CACHE = PREFIX + "v1";
const SHELL = [
  "./", "./index.html", "./style.css", "./app.js", "./lib.js", "./tidal.js", "./manifest.json",
  "./vendor/zxing-reader-3.1.9.js", "./vendor/zxing-reader-3.1.9.wasm",
  "./icons/icon-192.png", "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // Nur eigene alte Caches löschen: andere Apps teilen sich dieselbe Domain.
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(url.pathname.includes("/vendor/") ? cacheFirst(e.request) : networkFirst(e.request));
});

async function store(req, res) {
  if (res.status === 200) (await caches.open(CACHE)).put(req, res.clone());
  return res;
}
async function cacheFirst(req) {
  return (await caches.match(req)) || store(req, await fetch(req));
}
async function networkFirst(req) {
  try {
    // no-cache: beim Server nachfragen, damit Updates sofort ankommen
    return await store(req, await fetch(req, { cache: "no-cache" }));
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
