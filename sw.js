import { createWorker } from './sw-core.js';

const worker = createWorker({ caches: self.caches, fetch: (r) => self.fetch(r), scope: self.registration.scope });

// Sin skipWaiting automatico: la version nueva espera a que la persona toque el aviso.
self.addEventListener('install', (e) => e.waitUntil(worker.install()));
self.addEventListener('activate', (e) => e.waitUntil(worker.activate().then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const res = worker.handleFetch(e.request);
  if (res) e.respondWith(res);
});
