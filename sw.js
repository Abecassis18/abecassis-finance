/* Abecassis Finance — Service Worker v6.
   Sem cache de assets: evita servir CSS/JS antigos após actualizações no GitHub Pages. */
const SW_VERSION = "abecassis-finance-v6";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("abecassis-finance-") && key !== SW_VERSION).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Deixa o navegador obter sempre a versão publicada mais recente.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(fetch(event.request, { cache: "no-store" }));
});
