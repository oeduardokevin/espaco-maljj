/* Service worker do Espaço Maljj.
 *
 * - Navegação: rede primeiro; sem internet usa o app em cache e, por último, a página offline.
 * - Arquivos do próprio app (js/css/imagem/fonte): stale-while-revalidate.
 * - Push: SEMPRE mostra uma notificação. No iPhone, push que chega sem exibir nada
 *   conta como "silencioso" e, depois de alguns, o iOS cancela a inscrição sem avisar.
 */
const CACHE_NAME = 'maljj-v3';
const MAX_ENTRIES = 150; // a cada publicação entram arquivos novos; os antigos saem
// Registrado com ?dev=1 no "npm run dev": sem cache nenhum, só notificações.
const DEV = new URL(self.location.href).searchParams.has('dev');
const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/favicon.svg',
  '/brand/marca-maljj.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  if (!DEV) event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

async function trim(cache) {
  const keys = await cache.keys();
  const keep = new Set(PRECACHE_URLS.map((u) => new URL(u, self.location.origin).href));
  const old = keys.filter((k) => !keep.has(k.url));
  for (let i = 0; i < old.length - MAX_ENTRIES; i++) await cache.delete(old[i]);
}

self.addEventListener('fetch', (event) => {
  if (DEV) return;
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(req)) || (await cache.match('/')) || (await cache.match('/offline.html'));
      })
    );
    return;
  }

  if (sameOrigin && ['script', 'style', 'image', 'font'].includes(req.destination)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => { if (res && res.status === 200) cache.put(req, res.clone()).then(() => trim(cache)); return res; })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // APIs (Supabase etc.): só rede. Dados nunca vêm do cache.
});

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try { data = event.data.json(); }
    catch { try { data = { body: event.data.text() }; } catch { data = {}; } }
  }

  const options = {
    body: data.body || 'Você tem uma nova atualização no painel.',
    icon: data.icon || '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'maljj',
    renotify: true,
    timestamp: Date.now(),
    data: { url: data.url || '/admin' },
  };
  if (data.image) options.image = data.image;

  event.waitUntil(self.registration.showNotification(data.title || 'Espaço Maljj', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/admin';

  const isExternal = /^https?:\/\//.test(url) && !url.includes(self.location.origin);
  if (isExternal) {
    event.waitUntil(self.clients.openWindow(url));
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin)) {
          try { client.navigate(url); } catch { client.postMessage({ type: 'navigate', url }); }
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
