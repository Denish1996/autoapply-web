// The dashboard itself needs only static files and browser storage.
async function boot() {
  const person = await Desk.first();
  showPerson(person);
  if (location.hash === '#queue') {
    history.replaceState(null,'',location.pathname);
    visit('queue');
  }
  Desk.listen(async id => {
    try {
      if (Desk.current() !== S.userId) {
        DeviceQueue.cancel();
        const person = await Desk.get(Desk.current());
        if (!person) return location.reload();
        showPerson(person);
        return;
      }
      if (id !== S.userId) return;
      const updated = await Desk.get(id);
      if (!updated) return location.reload();
      if (id !== S.userId || updated.revision <= S.user.revision) return;
      updateState(updated);
      DeviceQueue.sync(updated);
    } catch { DeviceQueue.cancel(); }
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./offline-shell.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
    navigator.serviceWorker.addEventListener('message',event=>{
      if (event.data === 'open-queue') visit('queue');
    });
  }
  if (person.id === 'primary' && !person.jobs.length && !person.profile.firstName &&
      store.get('aa.user') && !store.get('aa.v2.previous-notice')) {
    store.set('aa.v2.previous-notice','seen');
    const yes = await modal({title:'Your dashboard now runs on this device',
      body:'An older account was used in this browser. If you have a saved backup, import your profile and queue under Device data. Otherwise you can start fresh without signing in.',
      ok:'Device data',cancel:'Not now'});
    if (yes) visit('device');
  }
}
boot().catch(()=>{
  $('#main').innerHTML = `<section class="card"><h1>Device storage unavailable</h1><p>Allow site storage and reload this page in a regular browser window. Your queue cannot run without saving its progress.</p><a href="./">Reload AutoApply</a></section>`;
});
