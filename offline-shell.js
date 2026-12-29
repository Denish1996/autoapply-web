// Cache only this release's public shell for reopening offline. Never cache
// profiles, tokens, queries, third-party responses or submissions. No work here.
const cacheName = 'autoapply-ui-v13-1';
const shell = [
  "./index.html",
  "./bridge.html",
  "./practice.html",
  "./device-guide.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./style.css?v=13",
  "./fonts/figtree-latin.woff2",
  "./country-index-v1.js",
  "./job-countries-v1.js?v=13",
  "./job-search-v1.js?v=13",
  "./places-v1.js?v=13",
  "./job-facts.js?v=13",
  "./search-catalog-v1.js?v=13",
  "./fresh-jobs-v1.js?v=13",
  "./local-store.js?v=13",
  "./vault.js?v=13",
  "./application-materials.js?v=13",
  "./skill-list-v1.js?v=13",
  "./job-keywords.js?v=13",
  "./application-kit.js?v=13",
  "./form-answers.js?v=13",
  "./direct-apply.js?v=13",
  "./letter-file.js?v=13",
  "./resume-file.js?v=13",
  "./resume-tailor.js?v=13",
  "./bridge.js?v=13",
  "./extension-link.js?v=13",
  "./device-queue.js?v=13",
  "./copilot.js?v=13",
  "./copilot.html",
  "./dashboard.js?v=13",
  "./job-view.js?v=13",
  "./jobs.js?v=13",
  "./matches.js?v=13",
  "./home.js?v=13",
  "./tracker.js?v=13",
  "./application.js?v=13",
  "./autopilot.js?v=13",
  "./documents.js?v=13",
  "./people.js?v=13",
  "./vendor/jszip.min.js",
  "./resume-reader.js?v=13",
  "./profile-reader.js?v=13",
  "./profiles.js?v=13",
  "./work-history.js?v=13",
  "./answer-book.js?v=13",
  "./resume-review.js?v=13",
  "./autofill-button.js?v=13",
  "./autofill.js?v=13",
  "./extension-page.js?v=13",
  "./onboarding.js?v=13",
  "./device-data.js?v=13",
  "./plans.js?v=13",
  "./admin.js?v=13",
  "./vendor/supabase.min.js",
  "./accounts.js?v=13",
  "./start.js?v=13",
  "./practice.js?v=13",
  "./career-index-v1.js?v=13",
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
