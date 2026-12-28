// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v11-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./style.css?v=11",
  "./fonts/figtree-latin.woff2",
  "./country-index-v1.js",
  "./job-countries-v1.js?v=11",
  "./job-search-v1.js?v=11",
  "./places-v1.js?v=11",
  "./job-facts.js?v=11",
  "./search-catalog-v1.js?v=11",
  "./fresh-jobs-v1.js?v=11",
  "./local-store.js?v=11",
  "./vault.js?v=11",
  "./application-materials.js?v=11",
  "./skill-list-v1.js?v=11",
  "./job-keywords.js?v=11",
  "./application-kit.js?v=11",
  "./form-answers.js?v=11",
  "./direct-apply.js?v=11",
  "./letter-file.js?v=11",
  "./resume-file.js?v=11",
  "./resume-tailor.js?v=11",
  "./bridge.js?v=11",
  "./extension-link.js?v=11",
  "./device-queue.js?v=11",
  "./copilot.js?v=11",
  "./copilot.html",
  "./dashboard.js?v=11",
  "./job-view.js?v=11",
  "./jobs.js?v=11",
  "./matches.js?v=11",
  "./home.js?v=11",
  "./tracker.js?v=11",
  "./application.js?v=11",
  "./autopilot.js?v=11",
  "./documents.js?v=11",
  "./people.js?v=11",
  "./vendor/jszip.min.js",
  "./resume-reader.js?v=11",
  "./profile-reader.js?v=11",
  "./profiles.js?v=11",
  "./work-history.js?v=11",
  "./resume-review.js?v=11",
  "./autofill-engine.js?v=11",
  "./autofill.js?v=11",
  "./extension-page.js?v=11",
  "./onboarding.js?v=11",
  "./device-data.js?v=11",
  "./plans.js?v=11",
  "./admin.js?v=11",
  "./vendor/supabase.min.js",
  "./accounts.js?v=11",
  "./start.js?v=11",
  "./practice.js?v=11",
  "./career-index-v1.js?v=11",
  "./vendor/column-reader-v1.js",
  "./config.json"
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
    } else await clients.openWindow(local('./#autopilot'));
  })());
});
