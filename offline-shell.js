// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v12-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./style.css?v=12",
  "./fonts/figtree-latin.woff2",
  "./country-index-v1.js",
  "./job-countries-v1.js?v=12",
  "./job-search-v1.js?v=12",
  "./places-v1.js?v=12",
  "./job-facts.js?v=12",
  "./search-catalog-v1.js?v=12",
  "./fresh-jobs-v1.js?v=12",
  "./local-store.js?v=12",
  "./vault.js?v=12",
  "./application-materials.js?v=12",
  "./skill-list-v1.js?v=12",
  "./job-keywords.js?v=12",
  "./application-kit.js?v=12",
  "./form-answers.js?v=12",
  "./direct-apply.js?v=12",
  "./letter-file.js?v=12",
  "./resume-file.js?v=12",
  "./resume-tailor.js?v=12",
  "./bridge.js?v=12",
  "./extension-link.js?v=12",
  "./device-queue.js?v=12",
  "./copilot.js?v=12",
  "./copilot.html",
  "./dashboard.js?v=12",
  "./job-view.js?v=12",
  "./jobs.js?v=12",
  "./matches.js?v=12",
  "./home.js?v=12",
  "./tracker.js?v=12",
  "./application.js?v=12",
  "./autopilot.js?v=12",
  "./documents.js?v=12",
  "./people.js?v=12",
  "./vendor/jszip.min.js",
  "./resume-reader.js?v=12",
  "./profile-reader.js?v=12",
  "./profiles.js?v=12",
  "./work-history.js?v=12",
  "./answer-book.js?v=12",
  "./resume-review.js?v=12",
  "./autofill-button.js?v=12",
  "./autofill.js?v=12",
  "./extension-page.js?v=12",
  "./onboarding.js?v=12",
  "./device-data.js?v=12",
  "./plans.js?v=12",
  "./admin.js?v=12",
  "./vendor/supabase.min.js",
  "./accounts.js?v=12",
  "./start.js?v=12",
  "./practice.js?v=12",
  "./career-index-v1.js?v=12",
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
