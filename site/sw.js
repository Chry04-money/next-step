// Next-Step: service worker per l'app installabile.
// Regola: si prova sempre prima la rete, così prezzi e notizie sono sempre gli ultimi.
// La copia salvata serve solo quando manca la connessione.
// Prezzi crypto dal vivo (Binance) e foto delle notizie non passano di qui.
const CACHE = "nextstep-v2";
const BASE = ["./", "./index.html", "./data.js", "./chat-config.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== self.location.origin && !fonts) return; // Binance, foto, ecc.: direttamente in rete

  if (fonts) { // i caratteri non cambiano: prima la copia salvata
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r;
    })));
    return;
  }

  // Pagina, data.js e icone: prima la rete (senza cache del browser), poi la copia salvata.
  const key = url.pathname.endsWith("/data.js") ? new Request(url.origin + url.pathname) : req;
  e.respondWith(fetch(req, { cache: "no-store" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  }).catch(() => caches.match(key, { ignoreSearch: true })
    .then(hit => hit || (req.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
