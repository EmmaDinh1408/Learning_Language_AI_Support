const { version, assets } = self.EVE_BUILD;
const cacheName = "eve-aac-shell-" + version;
const scope = new URL(self.registration.scope);
const urls = new Set(assets.map((path) => new URL(path, scope).href));
const shell = new URL("index.html", scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...urls])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((names) => Promise.all(names
      .filter((name) => name.startsWith("eve-aac-shell-") && name !== cacheName)
      .map((name) => caches.delete(name)))),
    self.clients.claim(),
  ]));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin) return;
  if (event.request.mode === "navigate" && url.pathname === scope.pathname
      && url.search === "?mode=pwa") {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(cacheName)).match(shell)));
    return;
  }
  if (urls.has(url.href) && event.request.destination !== "document") {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(url.href)) ?? fetch(event.request)));
  }
});
