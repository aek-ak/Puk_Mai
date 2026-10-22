// Cache only the app shell and hashed public assets. Private API responses are
// never cached; the signed-in user's draft/choices live in their IndexedDB keys.
const SHELL = 'pukmai-shell-v4';
const APP_PATHS=new Set(['/','/record','/history','/dev','/demo','/staff','/favorites','/corrections','/tasks','/members','/requests','/inspections','/receiving','/reports','/registry','/amendments','/settings','/notifications','/login','/setup','/account']);
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const response = await fetch('/');
    const html = await response.clone().text();
    await cache.put('/', response);
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"<>]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
    for (const path of assets.filter((p) => p.endsWith('.css'))) {
      const css = await (await cache.match(path)).text();
      const fonts = [...css.matchAll(/url\((?:"|')?([^)'"\s]+)(?:"|')?\)/g)].map((m) => new URL(m[1], new URL(path, location.origin)).href).filter((p) => p.startsWith(location.origin + '/assets/') && p.endsWith('.woff2'));
      await cache.addAll([...new Set(fonts)]);
    }
  })());
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(async (keys) => {
    await Promise.all(keys.filter((key) => key.startsWith('pukmai-shell-') && key !== SHELL).map((key) => caches.delete(key)));
    await self.clients.claim();
  }));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;
  if (event.request.mode === 'navigate') {
    if (!APP_PATHS.has(url.pathname)) return;
    event.respondWith(fetch(event.request).then(async (response) => {
      if (response.ok) (await caches.open(SHELL)).put('/', response.clone());
      return response;
    }).catch(async () => (await caches.match('/')) || Response.error()));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then(async (response) => {
      if (response.ok) (await caches.open(SHELL)).put(event.request, response.clone());
      return response;
    })));
  }
});
