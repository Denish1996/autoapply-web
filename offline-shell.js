// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v9-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./style.css?v=9",
  "./fonts/figtree-latin.woff2",
  "./country-index-v1.js",
  "./job-countries-v1.js?v=9",
  "./job-search-v1.js?v=9",
  "./places-v1.js?v=9",
  "./job-facts.js?v=9",
  "./search-catalog-v1.js?v=9",
  "./fresh-jobs-v1.js?v=9",
  "./local-store.js?v=9",
  "./vault.js?v=9",
  "./application-materials.js?v=9",
  "./skill-list-v1.js?v=9",
  "./job-keywords.js?v=9",
  "./application-kit.js?v=9",
  "./form-answers.js?v=9",
  "./direct-apply.js?v=9",
  "./letter-file.js?v=9",
  "./resume-file.js?v=9",
  "./resume-tailor.js?v=9",
  "./bridge.js?v=9",
  "./extension-link.js?v=9",
  "./device-queue.js?v=9",
  "./copilot.js?v=9",
  "./copilot.html",
  "./dashboard.js?v=9",
  "./job-view.js?v=9",
  "./jobs.js?v=9",
  "./matches.js?v=9",
  "./home.js?v=9",
  "./tracker.js?v=9",
  "./application.js?v=9",
  "./autopilot.js?v=9",
  "./documents.js?v=9",
  "./people.js?v=9",
  "./vendor/jszip.min.js",
  "./resume-reader.js?v=9",
  "./profile-reader.js?v=9",
  "./profiles.js?v=9",
  "./work-history.js?v=9",
  "./resume-review.js?v=9",
  "./autofill-engine.js?v=9",
  "./autofill.js?v=9",
  "./extension-page.js?v=9",
  "./onboarding.js?v=9",
  "./device-data.js?v=9",
  "./plans.js?v=9",
  "./admin.js?v=9",
  "./vendor/supabase.min.js",
  "./accounts.js?v=9",
  "./start.js?v=9",
  "./practice.js?v=9",
  "./career-index-v1.js?v=9",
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
