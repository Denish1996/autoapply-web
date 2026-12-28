// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v10-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./style.css?v=10",
  "./fonts/figtree-latin.woff2",
  "./country-index-v1.js",
  "./job-countries-v1.js?v=10",
  "./job-search-v1.js?v=10",
  "./places-v1.js?v=10",
  "./job-facts.js?v=10",
  "./search-catalog-v1.js?v=10",
  "./fresh-jobs-v1.js?v=10",
  "./local-store.js?v=10",
  "./vault.js?v=10",
  "./application-materials.js?v=10",
  "./skill-list-v1.js?v=10",
  "./job-keywords.js?v=10",
  "./application-kit.js?v=10",
  "./form-answers.js?v=10",
  "./direct-apply.js?v=10",
  "./letter-file.js?v=10",
  "./resume-file.js?v=10",
  "./resume-tailor.js?v=10",
  "./bridge.js?v=10",
  "./extension-link.js?v=10",
  "./device-queue.js?v=10",
  "./copilot.js?v=10",
  "./copilot.html",
  "./dashboard.js?v=10",
  "./job-view.js?v=10",
  "./jobs.js?v=10",
  "./matches.js?v=10",
  "./home.js?v=10",
  "./tracker.js?v=10",
  "./application.js?v=10",
  "./autopilot.js?v=10",
  "./documents.js?v=10",
  "./people.js?v=10",
  "./vendor/jszip.min.js",
  "./resume-reader.js?v=10",
  "./profile-reader.js?v=10",
  "./profiles.js?v=10",
  "./work-history.js?v=10",
  "./resume-review.js?v=10",
  "./autofill-engine.js?v=10",
  "./autofill.js?v=10",
  "./extension-page.js?v=10",
  "./onboarding.js?v=10",
  "./device-data.js?v=10",
  "./plans.js?v=10",
  "./admin.js?v=10",
  "./vendor/supabase.min.js",
  "./accounts.js?v=10",
  "./start.js?v=10",
  "./practice.js?v=10",
  "./career-index-v1.js?v=10",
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
