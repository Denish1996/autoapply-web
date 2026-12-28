// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v8-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./device.css?v=8",
  "./country-index-v1.js",
  "./job-countries-v1.js",
  "./job-search-v1.js?device=3",
  "./search-catalog-v1.js?v=8",
  "./fresh-jobs-v1.js?device=3",
  "./local-store.js?v=8",
  "./vault.js?v=8",
  "./application-materials.js?v=8",
  "./skill-list-v1.js?v=8",
  "./job-keywords.js?v=8",
  "./application-kit.js?v=8",
  "./form-answers.js?v=8",
  "./direct-apply.js?v=8",
  "./device-queue.js?v=8",
  "./dashboard.js?v=8",
  "./jobs.js?v=8",
  "./tracker.js?v=8",
  "./vendor/jszip.min.js",
  "./letter-file.js?v=8",
  "./resume-file.js?v=8",
  "./resume-tailor.js?v=8",
  "./resume-reader.js?v=8",
  "./profile-reader.js?v=8",
  "./profiles.js?v=8",
  "./work-history.js?v=8",
  "./resume-review.js?v=8",
  "./autofill-engine.js?v=8",
  "./autofill.js?v=8",
  "./onboarding.js?v=8",
  "./device-data.js?v=8",
  "./vendor/supabase.min.js",
  "./accounts.js?v=8",
  "./start.js?v=8",
  "./bridge.js?v=8",
  "./extension-link.js?v=8",
  "./extension-page.js?v=8",
  "./practice.js?v=8",
  "./career-index-v1.js?v=8",
  "./vendor/column-reader-v1.js",
  "./config.json",
  "./job-search-v1.js"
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
