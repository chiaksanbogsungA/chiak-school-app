const version = new URL(self.location.href).searchParams.get("v");
const cacheName = `chiak-school-${version || "unversioned"}`;
const cachePrefix = "chiak-school-";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: "no-store" });
      if (response.ok && response.type === "basic") {
        try {
          const cache = await caches.open(cacheName);
          await cache.put(request, response.clone());
        } catch (error) {
          console.error("응답을 오프라인 캐시에 저장하지 못했습니다.", error);
        }
      }
      return response;
    } catch (error) {
      const cache = await caches.open(cacheName);
      const cachedResponse = await cache.match(request);
      if (cachedResponse) return cachedResponse;
      if (request.mode === "navigate") {
        return new Response("오프라인 상태입니다. 인터넷에 연결한 뒤 다시 시도해 주세요.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
      if (/(^|\/)api(?:\/|$)/.test(url.pathname)) {
        return new Response(JSON.stringify({ error: "offline" }), {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }
      throw error;
    }
  })());
});
