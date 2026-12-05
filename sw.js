const CACHE_NAME = 'jobteens-offline-v4';
const OFFLINE_ASSETS = [
  '/offline.html',
  '/assets/img/jobteens-logo.png',
  '/manifest.json'
];

// Install: Pre-cache the offline page and JobTeens logo
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        OFFLINE_ASSETS.map((url) => cache.add(url))
      );
    })
  );
});

// Activate: Clean up old caches and take control immediately
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Try network first; if offline, show offline.html for page navigations
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  e.respondWith(
    fetch(e.request).catch(() => {
      // If the user is trying to load a webpage and has no internet, show offline.html
      if (e.request.mode === 'navigate') {
        return caches.match('/offline.html');
      }
      // Otherwise check if the requested asset (like the logo) is in cache
      return caches.match(e.request);
    })
  );
});
