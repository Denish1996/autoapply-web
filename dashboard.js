const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  jobs: ico(`<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>`),
  queue: ico(`<path d="M4 6h16M4 12h10M4 18h7"/><path d="m15 16 3 3 4-5"/>`),
  applications: ico(`<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>`),
  questions: ico(`<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>`),
  mail: ico(`<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>`),
  resumes: ico(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>`),
  search: ico(`<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>`),
  profile: ico(`<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`),
  preferences: ico(`<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`),
  team: ico(`<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>`),
  online: ico(`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>`),
  check: ico(`<path d="M20 6 9 17l-5-5"/>`),
  alert: ico(`<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>`),
  info: ico(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>`),
  lock: ico(`<rect x="4.5" y="11" width="15" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>`),
  key: ico(`<circle cx="7.5" cy="15.5" r="4"/><path d="m10.5 12.5 9-9M16.5 6.5l2.5 2.5M14 9l2 2"/>`),
  shield: ico(`<path d="M12 3 4.5 6v6c0 4.6 3.2 7.7 7.5 9 4.3-1.3 7.5-4.4 7.5-9V6z"/>`),
  eye: ico(`<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>`),
  eyeOff: ico(`<path d="M3 3l18 18M10.6 5.6A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.6 6.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 5-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2"/>`),
  ext: ico(`<path d="M7 17 17 7M8.5 7H17v8.5"/>`),
  x: ico(`<path d="M18 6 6 18M6 6l12 12"/>`),
  clock: ico(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  download: ico(`<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>`),
  inbox: ico(`<path d="M3 13h5l1.5 3h5l1.5-3h5"/><path d="M5.5 5h13L21 13v6H3v-6z"/>`),
  clipboard: ico(`<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3.5h6v3H9zM9 12h6M9 16h4"/>`),
  cloud: ico(`<path d="M7 18.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.4 1.6A3.7 3.7 0 0 1 17.5 18.5z"/>`),
  cloudOff: ico(`<path d="M3 3l18 18M8.5 8.6A4.5 4.5 0 0 0 7 18.5h10.5M20.6 16.4a3.7 3.7 0 0 0-2.7-5.3A6 6 0 0 0 10.6 6"/>`),
  code: ico(`<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>`),
  database: ico(`<ellipse cx="12" cy="5.5" rx="7.5" ry="2.5"/><path d="M4.5 5.5v13c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-13M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"/>`),
  route: ico(`<path d="M4.5 12a7.5 7.5 0 0 1 13.2-4.9M19.5 12a7.5 7.5 0 0 1-13.2 4.9"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/>`),
  plug: ico(`<path d="M9 2.5v5M15 2.5v5M6 7.5h12v3.5a6 6 0 0 1-12 0zM12 17v4.5"/>`),
  arrowUp: ico(`<path d="M12 19V5M6 11l6-6 6 6"/>`),
};
function toast(msg, err) {
  const el = document.createElement("div"); el.className = `toast ${err ? "err" : ""}`; el.textContent = msg;
  $("#toasts").append(el); setTimeout(() => el.remove(), err ? 6000 : 3000);
}
const fail = (e) => toast(e.message ?? String(e), true);

function modal({ title, body, ok = "OK", cancel = "Cancel" }) {
  return new Promise((resolve) => {
    $("#modal").innerHTML = `<div class="modal-bg"><div class="modal"><h2>${title}</h2><div class="muted" style="margin-top:6px">${body}</div>
      <div class="row">${cancel ? `<button class="btn" data-m="0">${cancel}</button>` : ""}<button class="btn primary" data-m="1">${ok}</button></div></div></div>`;
    $("#modal").querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { $("#modal").innerHTML = ""; resolve(b.dataset.m === "1"); });
  });
}
function closeMenu() { $("#acctMenu").hidden = true; }
function openMenu(trigger) {
  const m = $("#acctMenu");
  renderMenu(); m.hidden = false;
  const r = trigger.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  const left = r.left > innerWidth / 2 ? r.right - w : r.left;
  const top = r.bottom + 8 + h > innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8;
  m.style.left = `${Math.min(Math.max(8, left), innerWidth - w - 8)}px`; m.style.top = `${top}px`;
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-menu]");
  if (t) { e.stopPropagation(); return $("#acctMenu").hidden ? openMenu(t) : closeMenu(); }
  if (!e.target.closest("#acctMenu") || e.target.closest("[data-tab]")) closeMenu();
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
window.addEventListener("resize", closeMenu);

// ---------------- views ----------------
const VIEWS = Object.create(null);

// Theme: Light (default, like Tsenta) / Dark / System
function paintThemeSwitch() { const t = document.documentElement.dataset.theme; document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === t)); }
document.addEventListener("click", (e) => { const b = e.target.closest("[data-theme-set]"); if (!b) return; document.documentElement.dataset.theme = b.dataset.themeSet; store.set("aa.theme", b.dataset.themeSet); paintThemeSwitch(); });
document.documentElement.dataset.theme = store.get("aa.theme") || "light";
paintThemeSwitch();

// Filter menus close when you click anywhere else or press Escape (like any dropdown).
document.addEventListener("click", (e) => { if (!e.target.closest("details.fchip")) document.querySelectorAll("details.fchip[open]").forEach((d) => { d.open = false; }); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll("details.fchip[open]").forEach((d) => { d.open = false; }); });
const logoFor = (name = "?") => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360; const ini = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?"; return `<div class="clogo" style="background:hsl(${h} 55% 45%)" title="${esc(name)}">${esc(ini)}</div>`; };

const S = {account:null,user:null,userId:null,tab:'jobs',feed:null,drawer:null};
const tabs = [
  ['jobs', ICON.jobs, 'Jobs'], ['queue',ICON.queue,'Queue'], ['applications',ICON.applications,'Applications'],
  ['questions',ICON.questions,'For you'], ['resumes',ICON.resumes,'Résumés'], ['profile',ICON.profile,'Profile']
];
const menuTabs = [['profile',ICON.profile,'Profile'],['setup',ICON.applications,'Application setup'],['preferences',ICON.preferences,'Job preferences'],
  ['history',ICON.jobs,'Work history'],['autofill',ICON.check,'Autofill button'],['mail',ICON.mail,'Verification email'],['device',ICON.database,'Device data and backup']];
const initials = p => `${p.firstName?.[0] || ''}${p.lastName?.[0] || ''}`.toUpperCase() || 'Me';
const fullName = person => ApplicationKit.fields(person).name || person.profile.email || 'My profile';
const byId = id => S.user?.jobs.find(item=>item.id === id);
const displayDate = at => at ? new Date(at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}) : '';
const button = (action, name, style='', id='') => `<button type="button" class="btn sm ${style}" data-do="${esc(action)}" data-job="${esc(id)}">${name}</button>`;
const tabButton = (tab,label,style='') => `<button type="button" data-tab="${tab}" class="btn sm ${style}">${label}</button>`;
const actions = Object.create(null);
function closeDrawer() {
  S.drawer = null;
  S.preview?.controller.abort();
  S.preview = null;
  $('#drawer').replaceChildren();
  document.body.classList.remove('drawer-open');
  paintProgress();
}
/** Shown once the applicant can actually install it, or already has. Admins see it before that. */
const extensionOffered = () => Extension.connected() || !!Extension.listing || S.account?.role === 'admin';
function renderMenu() {
  if (!S.user) return;
  const admin = S.account?.role === 'admin';
  $('#menuHead').innerHTML = `<b>${esc(fullName(S.user))}${admin ? ' <span class="chip matched">Admin</span>' : ''}</b><small>${esc(S.account?.email || '')}</small>`;
  const links = [...menuTabs.slice(0,3),...(extensionOffered() ? [['extension',ICON.plug,'Browser extension']] : []),...menuTabs.slice(3),
    ...(admin ? [['family',ICON.profile,'Family & access']] : [])];
  $('#menuNav').innerHTML = links.map(([id,ic,name]) => `<button class="mitem ${S.tab === id ? 'on' : ''}" data-tab="${id}"><span class="mic">${ic}</span>${name}</button>`).join('');
  $('#acct').innerHTML = `<button class="btn sm" data-do="signOut">Sign out</button>`;
}
async function listPeople() {
  const account = S.account;
  const people = await Desk.list();
  if (!account || account.id !== S.account?.id || !Desk.permitted()) return;
  $('#userSel').innerHTML = people.map(person => `<option value="${esc(person.id)}" ${person.id === S.userId ? 'selected' : ''}>${esc(fullName(person))}</option>`).join('');
  if (S.user) $('#avatar').textContent = initials(S.user.profile);
}
function renderNav() {
  if (!S.user) return;
  const state = DeviceQueue.counts(S.user);
  const counts = {queue:state.all.length,questions:state.need + (S.user.asked?.length || 0) + (WorkHistory.pending(S.user) ? 1 : 0)};
  $('#nav').innerHTML = tabs.map(([id,ic,label]) => `<button data-tab="${id}" ${id === S.tab ? 'class="on" aria-current="page"' : ''}>
    <span class="ic">${ic}</span>${label}${counts[id] ? `<span class="n ${id==='queue' ? 'soft' : ''}">${counts[id]}</span>` : ''}</button>`).join('');
  $('#avatar').textContent = initials(S.user.profile);
}
function render() {
  if (!S.user) return;
  if (S.tab !== 'jobs') CareerIndex.cancel(true);
  renderNav();
  renderMenu();
  $('#main').innerHTML = '<div id="view"></div>';
  Promise.resolve(VIEWS[S.tab]($('#view'))).catch(fail);
  paintProgress();
}
function visit(tab) {
  if (!S.account || !VIEWS[tab] || tab === 'family' && S.account.role !== 'admin' || tab === 'extension' && !extensionOffered()) return;
  closeMenu();
  closeDrawer();
  S.tab = tab;
  store.set(Desk.pref(`tab.${S.userId}`),tab);
  render();
  window.scrollTo(0,0);
}
function showPerson(person) {
  closeDrawer();
  closeMenu();
  $('#modal').replaceChildren();
  CareerIndex.cancel(true);
  Desk.select(person.id);
  S.userId = person.id;
  S.user = person;
  S.drawer = S.feed = S.feedData = S.filter = S.stage = null;
  S.appQuery = '';
  S.awaiting = null;
  S.dismissed = false;
  const prior = store.get(Desk.pref(`tab.${person.id}`));
  const newApplicant = !person.setupDone && !person.profile.firstName && !person.jobs.length && !person.resumes.length;
  S.tab = VIEWS[prior] && (!['family','extension'].includes(prior) || S.account?.role === 'admin') ? prior : newApplicant ? 'setup' : 'jobs';
  DeviceQueue.attach(person.id);
  listPeople().catch(fail);
  render();
  if (person.resumes.some(file => file.text === undefined)) setTimeout(() => WorkHistory.readSaved(person).catch(() => {}),1500);
}
/** A job just applied to from the list may need one answer. Ask while the applicant is still there. */
function offerQuestions(person) {
  const item = S.awaiting && person.jobs.find(job => job.id === S.awaiting);
  if (!item || DeviceQueue.work.has(item.state)) return;
  S.awaiting = null;
  if (['details','tailored'].includes(item.state) && !S.drawer && !$('#modal').childElementCount) openJob(item.id);
}
function updateState(person) {
  if (!S.user || !Desk.permitted() || person.id !== S.userId || person.erased || person.revision <= S.user.revision) return;
  const previous = S.user;
  S.user = person;
  if (previous.settingsRevision !== person.settingsRevision) listPeople().catch(fail);
  if (DeviceQueue.counts(person).busy.length) S.dismissed = false;
  renderNav();
  paintProgress();
  if (['queue','applications','questions','mail'].includes(S.tab)) updateTracker();
  if (S.tab === 'jobs') redrawLocation?.();
  offerQuestions(person);
  if (S.drawer) {
    const last = previous.jobs.find(job => job.id === S.drawer);
    const now = byId(S.drawer);
    if (!now) closeDrawer();
    else if (now.state !== last?.state || now.resumeId !== last?.resumeId || now.note !== last?.note || now.parked !== last?.parked ||
        now.needs?.length !== last?.needs?.length || now.letterOverride !== last?.letterOverride || now.descriptionOverride !== last?.descriptionOverride ||
        now.cv?.at !== last?.cv?.at || now.cv?.ok !== last?.cv?.ok || now.cv?.off !== last?.cv?.off ||
        previous.stopped !== person.stopped || previous.settingsRevision !== person.settingsRevision) openJob(now.id,false);
  }
}
window.addEventListener('desk:change',event=>updateState(event.detail));
document.addEventListener('click',event=> {
  const tab = event.target.closest('[data-tab]');
  if (tab) return visit(tab.dataset.tab);
  const target = event.target.closest('[data-do]');
  if (!target || target.disabled || !actions[target.dataset.do]) return;
  try { Promise.resolve(actions[target.dataset.do](target.dataset.job,target,event)).catch(fail); }
  catch (error) { fail(error); }
});
document.addEventListener('keydown', event=>{
  if (event.key !== 'Escape') return;
  if ($('#modal').childElementCount) {
    $('#modal [data-m="0"], #modal [data-m="1"], #modal [data-cancel]')?.click();
  } else closeDrawer();
});
$('#userSel').onchange = async event => {
  const next = event.target.value;
  DeviceQueue.cancel();
  try {
    const person = await Desk.get(next);
    if (person) showPerson(person);
    else location.reload();
  } catch (error) { fail(error); }
};
function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
function notify(title, body) {
  toast(`${title} · ${body}`);
  if (store.get(Desk.pref('alerts')) !== 'on' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {tag:'autoapply-device',body};
  const native = () => {
    try {
      const n = new Notification(title,options);
      n.onclick = () => { window.focus(); visit('queue'); n.close(); };
    } catch { /* The queue and page title always work. */ }
  };
  if (!navigator.serviceWorker) return native();
  navigator.serviceWorker.getRegistration().then(sw=>sw ? sw.showNotification(title,options) : native()).catch(native);
}
window.addEventListener('queue:status', event=>notify(event.detail.title,event.detail.body));
window.addEventListener('queue:paint',()=>{
  if (S.user) {
    paintProgress();
    if (['queue','questions','mail'].includes(S.tab)) updateTracker();
    if (S.drawer && byId(S.drawer)) updateOnlineControls();
  }
});
actions.alerts = async () => {
  if (!('Notification' in window)) return toast('This browser supports in-page updates only.');
  if (store.get(Desk.pref('alerts')) === 'on' && Notification.permission === 'granted') {
    store.set(Desk.pref('alerts'),'off');
    toast('Only in-page notifications are on.');
  } else {
    const ok = await Notification.requestPermission() === 'granted';
    store.set(Desk.pref('alerts'),ok ? 'on' : 'off');
    toast(ok ? 'Device alerts enabled.' : 'In-page updates will still appear.');
  }
  if (S.tab === 'queue') render();
};
actions.stop = () => DeviceQueue.stop();
actions.resume = () => DeviceQueue.resume();
actions.dismiss = () => { S.dismissed = true; paintProgress(); };
function progressView(status, compact=false) {
  const {busy,current,need,processed,total,sent,heading,stopped,offline} = status;
  const paused = !DeviceQueue.usable();
  const step = current && Extension.status(current.id);
  const label = stopped ? 'Press Resume to continue.' : offline && busy.length ? 'Saved. We’ll resume when you’re back online.' :
    paused && busy.length ? 'Saved. Return to this tab to continue.' : current ? `${step ? `${step} ` : ''}${current.title} · ${current.company}` : need ? `${need} waiting for your next step` : 'No pending steps';
  if (compact && !stopped && !busy.length) return `<section class="queue-progress floating card idle" aria-label="Application progress"><div class="row">
    <strong>${need} ${need === 1 ? 'application' : 'applications'} ready for you</strong><span class="spacer"></span>${tabButton('queue','View')}${button('dismiss','Dismiss','ghost')}</div></section>`;
  return `<section class="queue-progress ${compact?'floating card':''}" aria-label="Application progress">
    <div class="row"><strong>${!stopped && busy.length && !offline && !paused ? '<i class="run-dot"></i>' : ''}${heading}</strong>
      <span class="spacer"></span>${compact ? tabButton('queue','Queue') : ''}
      ${stopped ? button('resume','Resume','primary') : busy.length ? button('stop','Stop','danger') : ''}
      ${compact && !busy.length ? button('dismiss','Dismiss','ghost') : ''}</div>
    <div class="run-info muted" role="status">${esc(label)}</div>
    ${total ? `<progress max="${total}" value="${processed}" aria-label="Jobs processed in this batch"></progress>
    <div class="run-count"><span>${processed} of ${total} processed</span><span>${sent} submitted</span></div>` : ''}
    </section>`;
}
function paintProgress() {
  if (!S.user) return;
  const s = DeviceQueue.counts(S.user);
  document.title = s.busy.length ? `${s.heading} · ${s.processed}/${s.total} · AutoApply` : s.need ? `(${s.need}) Ready for you · AutoApply` : 'AutoApply';
  const panel = $('#device-panel');
  panel.hidden = ['queue','questions','mail'].includes(S.tab) || !!S.drawer ||
    (!s.busy.length && (!s.need || S.dismissed));
  const html = panel.hidden ? '' : progressView(s,true);
  paintMarkup(panel, html);
  const drawerProgress = $('#drawerProgress');
  if (drawerProgress) paintMarkup(drawerProgress, progressView(s));
  document.body.classList.toggle('has-progress',!panel.hidden);
}

function paintMarkup(container, html) {
  if (container.lastMarkup === html) return;
  container.innerHTML = html;
  container.lastMarkup = html;
}
