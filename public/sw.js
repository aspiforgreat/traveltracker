// Lets the app open without a connection. Pages come from the network first so
// a new deployment shows up at once; hashed assets never change, so cache wins.
const CACHE = "app-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  const fetchAndStore = async () => {
    const res = await fetch(e.request);
    if (res.ok && !res.redirected) (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  };
  e.respondWith(
    url.pathname.startsWith("/assets/")
      ? caches.match(e.request).then((hit) => hit ?? fetchAndStore())
      : fetchAndStore().catch(async () => (await caches.match(e.request)) ?? (await caches.match("/")) ?? Response.error()),
  );
});
