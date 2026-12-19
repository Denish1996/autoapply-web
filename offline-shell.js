// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v4-1';
const shell = [
  "./index.html",
  "./device.css?kit=1",
  "./career-index-v1.js?kit=1",
  "./job-search-v1.js",
  "./vendor/column-reader-v1.js",
  "./country-index-v1.js",
  "./job-countries-v1.js",
  "./job-search-v1.js?device=2",
  "./search-catalog-v1.js?kit=1",
  "./fresh-jobs-v1.js?device=2",
  "./local-store.js?accounts=1",
  "./application-materials.js",
  "./application-kit.js?kit=1",
  "./device-queue.js?kit=1",
  "./dashboard.js?kit=1",
  "./jobs.js?accounts=1",
  "./tracker.js?kit=1",
  "./vendor/jszip.min.js",
  "./profile-reader.js",
  "./profiles.js?kit=1",
  "./onboarding.js",
  "./device-data.js?kit=1",
  "./config.json",
  "./vendor/supabase.min.js",
  "./accounts.js",
  "./start.js?accounts=1"
];
const local = path => new URL(path,self.registration.scope).href;
const known = new Set(shell.map(local));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache = await caches.open(cacheName);
  await cache.addAll(shell.map(path=>new Request(local(path),{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const name of await caches.keys()) {
    if (name.startsWith('autoapply-ui-') && name !== cacheName) await caches.delete(name);
  }
  await clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization')) return;
  const page = request.mode === 'navigate' && new URL(request.url).pathname === new URL(self.registration.scope).pathname;
  if (!page && !known.has(request.url)) return;
  event.respondWith((async()=>{
    try { return await fetch(request); }
    catch {
      const cache = await caches.open(cacheName);
      return await cache.match(page ? local('./index.html') : request.url) || Response.error();
    }
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows = await clients.matchAll({type:'window'});
    const tab = windows.find(client=>client.url.startsWith(self.registration.scope));
    if (tab) {
      await tab.focus();
      tab.postMessage('open-queue');
    } else await clients.openWindow(local('./#queue'));
  })());
});
