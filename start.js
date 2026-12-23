// Login protects the profile picker; the queue still runs only in this browser.
let boundAccount;
let leaveDesk;
let dashboardReady = false;
async function syncProfile(id) {
  if (!Desk.permitted() || !S.user) return;
  try {
    const account = S.account.id;
    const selected = Desk.current();
    if (selected !== S.userId) {
      DeviceQueue.cancel();
      const person = await Desk.get(selected);
      if (account !== S.account?.id || !Desk.permitted()) return;
      if (!person) return location.reload();
      showPerson(person);
      return;
    }
    if (id !== S.userId) { await listPeople(); return; }
    const updated = await Desk.get(id);
    if (account !== S.account?.id || !Desk.permitted() || id !== S.userId) return;
    if (!updated) return location.reload();
    if (updated.revision <= S.user.revision) return;
    updateState(updated);
    DeviceQueue.sync(updated);
  } catch { DeviceQueue.cancel(); }
}
function lockDashboard(clear) {
  DeviceQueue.detach();
  Desk.close(clear);
  leaveDesk?.();
  leaveDesk = null;
  dashboardReady = false;
  CareerIndex.cancel(true);
  S.account = S.user = S.userId = S.drawer = S.feed = S.feedData = S.filter = null;
  $('#dashboard').hidden = true;
  $('#signin').hidden = false;
  closeDrawer();
  closeMenu();
  for (const selector of ['#main','#nav','#userSel','#modal','#toasts','#menuHead','#menuNav','#acct','#device-panel']) {
    $(selector).replaceChildren();
  }
  $('#avatar').textContent = '?';
  $('#device-panel').hidden = true;
  document.body.classList.remove('has-progress');
  document.title = 'Sign in · AutoApply';
}
async function openDashboard(account, active) {
  if (boundAccount && boundAccount !== account.id) {
    lockDashboard(false);
    location.reload();
    return;
  }
  if (dashboardReady && S.account?.id === account.id) {
    const changedRole = account.role !== S.account.role;
    S.account = account;
    if (changedRole && S.tab === 'family' && account.role !== 'admin') visit('jobs');
    else renderMenu();
    return;
  }
  boundAccount = account.id;
  Desk.bind(account.id);
  const allowed = () => active() && Desk.permitted();
  let warning = false;
  let restored = 0;
  async function restore() {
    if (!allowed() || account.offline) return;
    if (!store.get(Desk.pref('restored-browser'))) {
      try {
        await DeviceData.restoreDevice(account.email,allowed);
        if (allowed()) store.set(Desk.pref('restored-browser'),'yes');
      } catch { warning = true; }
    }
    if (allowed() && !store.get(Desk.pref('restored-backups'))) {
      try {
        restored = await DeviceData.restoreBackups(allowed);
        if (allowed()) store.set(Desk.pref('restored-backups'),'yes');
      } catch { warning = true; }
    }
  }
  if (navigator.locks?.request) await navigator.locks.request(`autoapply:restore:${account.id}`,restore);
  else await restore();
  if (!allowed()) return;
  if (!account.offline) await Vault.settle(account.email).catch(()=>{});
  const person = await Desk.first(account.email);
  if (!allowed()) return;
  S.account = account;
  leaveDesk?.();
  leaveDesk = Desk.listen(syncProfile);
  dashboardReady = true;
  showPerson(person);
  $('#signin').hidden = true;
  $('#signin').replaceChildren();
  $('#dashboard').hidden = false;
  if (location.hash === '#queue') {
    history.replaceState(null,'',location.pathname);
    visit('queue');
  }
  if (warning) toast('Some older profiles could not be loaded. Try “Check for saved profiles” under Device data.');
  else if (restored > 1) toast('Your saved profiles are available under Applying as.');
}
Account.start(openDashboard,lockDashboard);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./offline-shell.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
  navigator.serviceWorker.addEventListener('message',event=>{
    if (event.data === 'open-queue' && S.account) visit('queue');
  });
}
