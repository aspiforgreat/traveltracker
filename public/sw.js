// Lets the app open without a connection. Pages and the design library come
// from the network first, so updates show at once; hashed assets never change.
const CACHE = "app-v2";
const LIBRARY = "https://aspiforgreat-liquid-glass.vercel.app";
const SHELL = ["/", `${LIBRARY}/v1/glass.css`, `${LIBRARY}/v1/glass.js`];
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((url) => c.add(url)))));
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const ours = url.origin === location.origin && !url.pathname.startsWith("/api/");
  if (e.request.method !== "GET" || !(ours || url.origin === LIBRARY)) return;
  const fetchAndStore = async () => {
    const res = await fetch(e.request);
    if (res.ok && !res.redirected) (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  };
  const offline = async () =>
    (await caches.match(e.request)) ?? (e.request.mode === "navigate" ? await caches.match("/") : undefined) ?? Response.error();
  e.respondWith(
    ours && url.pathname.startsWith("/assets/")
      ? caches.match(e.request).then((hit) => hit ?? fetchAndStore())
      : fetchAndStore().catch(offline),
  );
});
