// Offline support and updates.
// Each release is saved as one complete set. The app always opens from that set, so a server problem or a
// half-loaded page can never replace a working version.
// On every release, raise VERSION here and APP_VERSION in app.js together: that is what makes phones update.
const VERSION = '1.6';
const CACHE = 'healthy-living-v' + VERSION;
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'foods.js', 'voice-parse.js', 'insights.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

// Fetch past every cache, and refuse anything that isn't this release (an error page, or files from the last one).
async function fresh(path) {
  const res = await fetch(`${path}?v=${VERSION}`, { cache: 'reload' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  if (path === 'app.js' && !(await res.clone().text()).includes(`APP_VERSION = '${VERSION}'`)) throw new Error('app.js is not this version yet');
  if (path === 'index.html' && !(await res.clone().text()).includes('app.js')) throw new Error('not the app page');
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const files = await Promise.all(SHELL.map(fresh)); // one failure stops the install and the old version stays
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map((path, i) => c.put(path, files[i])));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('healthy-living-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname.replace(new URL(self.registration.scope).pathname, '') || './';
  if (!SHELL.includes(path)) return; // not part of the app: leave it to the browser
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(path))
    .then((hit) => hit || fetch(e.request)));
});
