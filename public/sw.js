const CACHE_NAME    = 'othman-gaming-v6-imgcache';
const IMG_CACHE     = 'othman-gaming-img-v1';
const IMG_CACHE_MAX = 400;

const isStorageImage = (url) =>
  url.startsWith('https://firebasestorage.googleapis.com/') ||
  /^https:\/\/[a-z0-9-]+\.firebasestorage\.app\//.test(url);

const isStaticAsset = (url) =>
  /\.(png|jpg|jpeg|webp|gif|ico|svg|woff2?|ttf)$/i.test(url.split('?')[0]);

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(names =>
      Promise.all(
        names
          .filter(n => n !== CACHE_NAME && n !== IMG_CACHE)
          .map(n => caches.delete(n))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url;

  if (isStorageImage(url)) {
    event.respondWith(cacheFirst(event.request, IMG_CACHE));
    return;
  }

  if (url.includes('firebase') || url.includes('googleapis') || url.includes('gstatic') ||
      /\.(html|js|css)(\?|$)/.test(url)) {
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(event.request, CACHE_NAME));
  }
});

async function cacheFirst(request, cacheName) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);

  if (response.ok || response.type === 'opaque') {
    await cache.put(request, response.clone());
    if (cacheName === IMG_CACHE) trimCache(cacheName, IMG_CACHE_MAX);
  }
  return response;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys  = await cache.keys();
  for (let i = 0; i < keys.length - maxEntries; i++) {
    await cache.delete(keys[i]);
  }
}
