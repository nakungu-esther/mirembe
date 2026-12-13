/* Saves pages and public listings this phone has already opened, so a later visit does not need data. */
const CACHE = 'mirembe-offline-v3';

const PUBLIC_READ = [/^\/api\/public\//, /^\/api\/directory\//, /^\/api\/stats(?:\?|$)/];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          ['/', '/manifest.webmanifest', '/images/mirembe-dove-mark.png'].map((path) => cache.add(path).catch(() => undefined)),
        ),
      )
      .then(() => self.skipWaiting()),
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

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') && !PUBLIC_READ.some((pattern) => pattern.test(url.pathname))) return;

  event.respondWith(networkFirst(request, request.mode === 'navigate'));
});

async function networkFirst(request, isNavigation) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(isNavigation ? new Request(request, { cache: 'reload' }) : request);
    if (!assetIsUsable(request, response)) {
      return new Response('Missing application file', { status: 404, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
    }
    if (response.ok && cacheable(request, response)) await cache.put(request, response.clone());
    return response;
  } catch {
    const cached = (await cache.match(request)) || (isNavigation ? await cache.match('/') : undefined);
    if (cached) return cached;
    if (isNavigation) return offlineDocument();
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

/** An old script name must not be handed to the page as HTML, or saved for later. */
function assetIsUsable(request, response) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/assets/')) return true;
  if (!response.ok) return false;
  const type = response.headers.get('content-type') || '';
  return !type.includes('text/html');
}

/** A missing script must not be saved as the homepage. Netlify can answer an old file name with HTML. */
function cacheable(request, response) {
  const path = new URL(request.url).pathname;
  const type = response.headers.get('content-type') || '';
  if (path.startsWith('/assets/') && type.includes('text/html')) return false;
  return true;
}

function offlineDocument() {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mirembe</title>
</head>
<body style="margin:0;font-family:sans-serif;background:#f6f3fa;color:#2a2038">
  <main style="max-width:32rem;margin:0 auto;padding:3rem 1.25rem">
    <h1 style="font-size:1.5rem">Mirembe is not on this phone yet</h1>
    <p>There is no connection, and this page has not been opened here before. Open Mirembe once while you have a connection. After that, the pages you visited stay on the phone.</p>
  </main>
</body>
</html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
