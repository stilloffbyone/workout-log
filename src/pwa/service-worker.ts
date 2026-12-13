/**
 * Classic service worker source. Asset URLs are relative to the worker
 * (for example "./assets/index-abc.js") so the same build works at
 * https://stilloffbyone.github.io/workout-log/ and at the site root.
 * Cross-origin requests, including Google APIs, are not intercepted.
 */
export function renderServiceWorker(cacheId: string, assets: readonly string[]): string {
  const unique = [...new Set(assets)].filter((asset) => asset !== './sw.js');
  if (!unique.includes('./')) unique.unshift('./');
  if (!unique.includes('./index.html')) unique.push('./index.html');
  return `/* Iron Log service worker. Generated. Cache ${cacheId}. */
const CACHE = ${JSON.stringify(`workout-log-${cacheId}`)};
const ASSETS = ${JSON.stringify(unique)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function cached(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  if (request.mode !== 'navigate') return null;
  const indexUrl = new URL('./index.html', self.registration.scope).href;
  const scopeUrl = self.registration.scope;
  const keys = await cache.keys();
  for (const key of keys) {
    if (key.url === indexUrl || key.url === scopeUrl) {
      const fallback = await cache.match(key);
      if (fallback) return fallback;
    }
  }
  return null;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  // Google sign-in and the Sheets API stay on the network.
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const hit = await cached(request);
      if (hit) return hit;
      return fetch(request);
    })(),
  );
});
`;
}
