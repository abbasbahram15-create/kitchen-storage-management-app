// Shows a plain page when there is no internet. Nothing else is stored, so an old version can never come back.
const PAGE = "/offline.html";
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open("offline").then((c) => c.add(new Request(PAGE, { cache: "reload" })))); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
