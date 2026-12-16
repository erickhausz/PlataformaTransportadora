/* Service Worker do app do motorista (escopo /).
 * - Documentos do porta-luvas e BOL/POD (/api/driver/documents/*): rede primeiro (sempre a
 *   versão atual e com a sessão conferida), cópia guardada só para abrir sem sinal numa balança
 *   ou fiscalização do DOT. O logout limpa tudo (Clear-Site-Data).
 * - Respostas de redirecionamento (sessão expirada) nunca entram no cache.
 * - Telas do motorista (/driver/*): rede primeiro, com a última versão guardada como reserva.
 * - Arquivos estáticos do Next (/_next/static): imutáveis, cache primeiro.
 * Nada do escritório é interceptado.
 */
const VERSION = "v2";
const DOCS = `driver-docs-${VERSION}`;
const PAGES = `driver-pages-${VERSION}`;
const STATIC = `driver-static-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("driver-") && !k.endsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && !res.redirected && res.type !== "opaqueredirect") cache.put(request, res.clone());
  return res;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(request)) || (await cache.match("/driver/documents"));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/driver/documents/")) {
    event.respondWith(networkFirst(request, DOCS));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
  } else if (request.mode === "navigate" && url.pathname.startsWith("/driver")) {
    event.respondWith(networkFirst(request, PAGES));
  }
});

// A tela de documentos pede para baixar tudo de uma vez ("salvar offline")
self.addEventListener("message", (event) => {
  if (event.data?.type !== "CACHE_DOCS" || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    caches.open(DOCS).then((cache) =>
      Promise.all(
        event.data.urls.map((u) =>
          cache.match(u).then((hit) => hit || fetch(u, { credentials: "same-origin" }).then((r) => (r.ok && !r.redirected ? cache.put(u, r) : null)).catch(() => null)),
        ),
      ),
    ),
  );
});
