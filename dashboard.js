// The frame around every page: icons, menus, dialogs, navigation and the line that shows running work.
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const ico = (d, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  matches: ico('<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5"/>'),
  search: ico('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  pilot: ico('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.4"/><path d="M9.7 11.2 3.4 9.6M14.3 11.2l6.3-1.6M12 14.4V21"/>'),
  bookmark: ico('<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4.2L6 21z"/>'),
  bookmarked: ico('<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4.2L6 21z"/>','full'),
  resumes: ico('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'),
  letter: ico('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  people: ico('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
  mail: ico('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  bell: ico('<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>'),
  plug: ico('<path d="M14.5 4.5a2 2 0 1 0-4 0V6H6v4.5h1.5a2 2 0 1 1 0 4H6V20h5v-1.5a2 2 0 1 1 4 0V20h4v-5.500h-1.500a2 2 0 1 1 0-4H19V6h-4.500z"/>'),
  profile: ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  id: ico('<rect x="3" y="4.5" width="18" height="15" rx="2.500"/><circle cx="9" cy="11" r="2.300"/><path d="M5.500 16.500a3.700 3.700 0 0 1 7 0M15 10h3.500M15 14h3.500"/>'),
  preferences: ico('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  settings: ico('<circle cx="12" cy="12" r="3.200"/><path d="M12 2.800v2.700M12 18.500v2.700M21.200 12h-2.700M5.500 12H2.800M18.500 5.500l-1.900 1.900M7.400 16.600l-1.900 1.900M18.500 18.500l-1.900-1.900M7.400 7.400 5.500 5.500"/>'),
  jobs: ico('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>'),
  school: ico('<path d="M12 4 2 9l10 5 10-5z"/><path d="M6 11.500V16c0 1.500 2.700 3 6 3s6-1.500 6-3v-4.500M22 9v5"/>'),
  queue: ico('<path d="M4 6h16M4 12h10M4 18h7"/><path d="m15 16 3 3 4-5"/>'),
  applications: ico('<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.500 6 1 1 2-2M3.500 12l1 1 2-2M3.500 18l1 1 2-2"/>'),
  check: ico('<path d="M20 6 9 17l-5-5"/>'),
  checked: ico('<circle cx="12" cy="12" r="9"/><path d="m8 12.300 2.700 2.700L16 9.500"/>'),
  alert: ico('<path d="M12 3.500 2.500 20h19z"/><path d="M12 10v4.500M12 17.500v.01"/>'),
  info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>'),
  lock: ico('<rect x="4.500" y="11" width="15" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 8 0V11"/>'),
  key: ico('<circle cx="7.500" cy="15.500" r="4"/><path d="m10.500 12.500 9-9M16.500 6.500l2.500 2.500M14 9l2 2"/>'),
  shield: ico('<path d="M12 3 4.500 6v6c0 4.600 3.200 7.700 7.500 9 4.300-1.300 7.500-4.400 7.500-9V6z"/>'),
  eye: ico('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: ico('<path d="M3 3l18 18M10.600 5.600A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-3 3.800M6.600 6.600A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 5-1.500M9.900 9.900a3 3 0 0 0 4.200 4.200"/>'),
  ext: ico('<path d="M7 17 17 7M8.500 7H17v8.500"/>'),
  x: ico('<path d="M18 6 6 18M6 6l12 12"/>'),
  clock: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  download: ico('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  upload: ico('<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>'),
  inbox: ico('<path d="M3 13h5l1.500 3h5l1.500-3h5"/><path d="M5.500 5h13L21 13v6H3v-6z"/>'),
  clipboard: ico('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3.500h6v3H9zM9 12h6M9 16h4"/>'),
  database: ico('<ellipse cx="12" cy="5.500" rx="7.500" ry="2.500"/><path d="M4.500 5.500v13c0 1.400 3.400 2.500 7.500 2.500s7.500-1.100 7.500-2.500v-13M4.500 12c0 1.400 3.400 2.500 7.500 2.500s7.500-1.100 7.500-2.500"/>'),
  arrowUp: ico('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  right: ico('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  left: ico('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  next: ico('<path d="m9 5 7 7-7 7"/>'),
  prev: ico('<path d="m15 5-7 7 7 7"/>'),
  down: ico('<path d="m6 9 6 6 6-6"/>'),
  up: ico('<path d="m6 15 6-6 6 6"/>'),
  more: ico('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>'),
  thumbUp: ico('<path d="M7 10.500 11 3a2.500 2.500 0 0 1 2.500 2.500V9h5.100a2 2 0 0 1 2 2.300l-1.200 7a2 2 0 0 1-2 1.700H7zM7 10.500H3.500V20H7"/>'),
  thumbDown: ico('<path d="M7 13.500 11 21a2.500 2.500 0 0 0 2.500-2.500V15h5.100a2 2 0 0 0 2-2.300l-1.200-7a2 2 0 0 0-2-1.700H7zM7 13.500H3.500V4H7"/>'),
  heart: ico('<path d="M12 20.500S3.500 15.400 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.100-8.500 11.200-8.500 11.200z"/>'),
  hearted: ico('<path d="M12 20.500S3.500 15.400 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.100-8.500 11.200-8.500 11.200z"/>','full'),
  pin: ico('<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
  money: ico('<rect x="2.500" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.600"/><path d="M6 9.500v.01M18 14.500v.01"/>'),
  laptop: ico('<rect x="4" y="5" width="16" height="11" rx="1.800"/><path d="M2 19.500h20"/>'),
  building: ico('<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M15 9h3a2 2 0 0 1 2 2v10M2.500 21h19M8 7h3M8 11h3M8 15h3"/>'),
  plus: ico('<path d="M5 12h14M12 5v14"/>'),
  sliders: ico('<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'),
  filter: ico('<path d="M4 6h16M7 12h10M10 18h4"/>'),
  refresh: ico('<path d="M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6"/>'),
  target: ico('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  spark: ico('<path d="M12 3.500 13.900 10l6.600 2-6.600 2L12 20.500 10.100 14l-6.600-2 6.600-2z"/>'),
  bolt: ico('<path d="M13 2.500 4.500 13.500H11l-1 8 8.500-11H12z"/>'),
  pencil: ico('<path d="M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z"/><path d="M14.500 6.500l3 3"/>'),
  trash: ico('<path d="M4 7h16M9 7V4.500h6V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500"/>'),
  archive: ico('<rect x="3" y="4" width="18" height="5" rx="1.500"/><path d="M5 9v9.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V9M10 13h4"/>'),
  flag: ico('<path d="M5 21V4M5 4.500h12.500l-2.500 4 2.500 4H5"/>'),
  share: ico('<circle cx="6" cy="12" r="2.600"/><circle cx="17.500" cy="6" r="2.600"/><circle cx="17.500" cy="18" r="2.600"/><path d="m8.400 10.900 6.800-3.700M8.400 13.100l6.800 3.700"/>'),
  board: ico('<rect x="3.500" y="4" width="5" height="16" rx="1.500"/><rect x="10" y="4" width="5" height="11" rx="1.500"/><rect x="16.500" y="4" width="4" height="7" rx="1.500"/>'),
  list: ico('<path d="M8 6h13M8 12h13M8 18h13M3.500 6h.01M3.500 12h.01M3.500 18h.01"/>'),
  chart: ico('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  phone: ico('<path d="M6 3h3l1.500 4.500L8.500 9a12 12 0 0 0 6.500 6.500l1.500-2L21 15v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/>')
};
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0b7c98"/><path d="M9.500 6.500h9.250L23.500 11.250V25.500h-14z" fill="#fff"/><path d="M18.750 6.500v4.750h4.750z" fill="#a9dce8"/><path d="m12.600 18.200 2.700 2.700 5.200-5.400" fill="none" stroke="#0b7c98" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function toast(msg, err) {
  const el = document.createElement("div");
  el.className = `toast ${err ? "err" : ""}`;
  el.textContent = msg;
  // Three at a time are enough to read.
  const box = $("#toasts");
  while (box.childElementCount > 2) box.firstElementChild.remove();
  box.append(el);
  setTimeout(() => el.remove(), err ? 6000 : 3200);
}
const fail = (e) => toast(e.message ?? String(e), true);

// ---- dialogs ----
/** Shows a dialog and returns its element. Closing it any way calls closed(). */
function dialog(html, {cls = '', label = '', closed = () => {}} = {}) {
  const root = $('#modal');
  const back = document.activeElement;
  root.innerHTML = `<div class="modal-bg"><div class="modal ${cls}" role="dialog" aria-modal="true" ${label ? `aria-label="${esc(label)}"` : 'aria-labelledby="modalTitle"'}><button type="button" class="icon-btn x" data-close-modal aria-label="Close">${ICON.x}</button>${html}</div></div>`;
  const box = $('.modal',root);
  let open = true;
  box.shut = () => {
    if (!open) return;
    open = false;
    if (box.isConnected) root.replaceChildren();
    if (back?.isConnected) back.focus({preventScroll:true});
    closed();
  };
  root.onclick = event => {
    if (event.target.closest('[data-close-modal]') || event.target.classList.contains('modal-bg') && !box.dataset.keep) box.shut();
  };
  (box.querySelector('[autofocus]') || box.querySelector('.btn.primary,input,textarea,select') || box.querySelector('button'))?.focus({preventScroll:true});
  return box;
}
/** A question with one or two answers. Resolves to true for the main one. */
function modal({ title, body, ok = "OK", cancel = "Cancel", icon = '', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const box = dialog(`${icon ? `<div class="badge-ico">${icon}</div>` : ''}<h2 id="modalTitle">${title}</h2><div class="body">${body}</div>
      <div class="row foot"><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-m="1">${ok}</button>${cancel ? `<button type="button" class="btn ghost" data-m="0">${cancel}</button>` : ""}</div>`,
      {cls:icon ? 'center' : '',closed:() => resolve(answer)});
    box.dataset.keep = '1';
    box.querySelectorAll("[data-m]").forEach((b) => { b.onclick = () => { answer = b.dataset.m === "1"; box.shut(); }; });
  });
}

// ---- changes that nobody has saved yet ----
/** Pages with a Save button tell here when something on them was changed. Leaving such a page asks first. */
const Unsaved = (() => {
  let form = null, tell = () => {};
  function mark(changed) {
    form = changed;
    form.classList.add('changed');
    tell(true);
  }
  function clear() {
    form?.classList.remove('changed');
    form = null;
    tell(false);
  }
  const open = () => form?.isConnected ? form : null;
  function watch(next, changed = () => {}) {
    form = null;
    tell = changed;
    for (const name of ['input','change']) next.addEventListener(name,event => { if (event.target.type !== 'search') mark(next); });
  }
  /** Save, throw away or stay. Resolves to true when the page may be left. */
  function ask() {
    const pending = open();
    if (!pending) return Promise.resolve(true);
    return new Promise(done => {
      let choice = '';
      const box = dialog(`<h2 id="modalTitle">Save your changes?</h2><p class="muted" style="margin-top:8px">This page has changes that are not saved yet.</p><div class="row foot"><button type="button" class="btn primary" data-choice="save">Save</button><button type="button" class="btn ghost" data-choice="drop">Don’t save</button></div>`,{closed:async () => {
        if (choice === 'drop') clear();
        if (choice === 'save') {
          pending.requestSubmit();
          for (let tries = 0; open() && tries < 40; tries++) await new Promise(wait => setTimeout(wait,100));
        }
        done(!!choice && !open());
      }});
      box.onclick = event => {
        choice = event.target.closest('[data-choice]')?.dataset.choice || '';
        if (choice) box.shut();
      };
    });
  }
  window.addEventListener('beforeunload',event => { if (open()) event.preventDefault(); });
  return {watch,mark,clear,open,ask};
})();

// ---- menus that open beside a button ----
const Pop = (() => {
  let box = null, anchor = null, options = {};
  const phone = () => matchMedia('(max-width:820px)').matches;
  function place() {
    if (!box || !anchor?.isConnected) return close();
    if (phone()) return;
    const at = anchor.getBoundingClientRect(), width = box.offsetWidth, height = box.offsetHeight;
    const left = options.align === 'left' || at.right - width < 8 ? at.left : at.right - width;
    const below = innerHeight - at.bottom - 12, above = at.top - 12;
    box.style.left = `${Math.max(8,Math.min(left,innerWidth - width - 8))}px`;
    if (height <= below || below >= above) box.style.top = `${at.bottom + 6}px`;
    else box.style.top = `${Math.max(8,at.top - Math.min(height,above) - 6)}px`;
    box.style.maxHeight = `${Math.max(180,Math.min(520,Math.max(below,above) - 8))}px`;
  }
  function close(focus = false) {
    if (!box) return;
    const {closed} = options, was = anchor;
    box.previousSibling?.classList?.contains('pop-back') && box.previousSibling.remove();
    box.remove();
    box = anchor = null;
    was?.setAttribute('aria-expanded','false');
    if (focus && was?.isConnected) was.focus({preventScroll:true});
    closed?.();
  }
  /** html: what is inside. click, input: called with the event. */
  function open(trigger, html, next = {}) {
    const again = anchor === trigger;
    close();
    if (again && !next.keep) return null;
    options = next;
    anchor = trigger;
    if (phone()) {
      const back = document.createElement('div');
      back.className = 'pop-back';
      document.body.append(back);
    }
    box = document.createElement('div');
    box.className = `pop float ${next.cls || ''}`;
    box.setAttribute('role',next.role || 'dialog');
    if (next.label) box.setAttribute('aria-label',next.label);
    box.innerHTML = html;
    document.body.append(box);
    trigger.setAttribute('aria-expanded','true');
    box.addEventListener('click',event => next.click?.(event,box));
    box.addEventListener('input',event => next.input?.(event,box));
    box.addEventListener('change',event => next.change?.(event,box));
    place();
    if (!next.still) (box.querySelector('[autofocus]') || box.querySelector('input,button,a'))?.focus({preventScroll:true});
    return box;
  }
  function redraw(html) {
    if (!box) return;
    const focused = document.activeElement?.id, top = box.scrollTop;
    box.innerHTML = html;
    box.scrollTop = top;
    if (focused) document.getElementById(focused)?.focus({preventScroll:true});
    place();
  }
  document.addEventListener('pointerdown',event => {
    if (box && !box.contains(event.target) && !anchor?.contains(event.target)) close();
  },true);
  document.addEventListener('keydown',event => {
    if (!box) return;
    if (event.key === 'Escape') {
      event.stopImmediatePropagation();
      close(true);
    }
    if (['ArrowDown','ArrowUp'].includes(event.key) && !event.target.matches('textarea,select')) {
      const items = [...box.querySelectorAll('.mi:not([disabled])')];
      if (!items.length) return;
      event.preventDefault();
      const now = items.indexOf(event.target.closest('.mi'));
      items[(now + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    }
  },true);
  window.addEventListener('resize',() => close());
  return {open,close,redraw,place,opened:trigger => !!box && (!trigger || anchor === trigger)};
})();

function closeMenu() {
  $("#acctMenu").hidden = true;
  $('#avatar')?.setAttribute('aria-expanded','false');
}
function openMenu(trigger) {
  const m = $("#acctMenu");
  renderMenu();
  m.hidden = false;
  trigger.setAttribute('aria-expanded','true');
  const r = trigger.getBoundingClientRect();
  m.style.left = `${Math.min(Math.max(8,r.right - m.offsetWidth),innerWidth - m.offsetWidth - 8)}px`;
  m.style.top = `${r.bottom + 8}px`;
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-menu]");
  if (t) { e.stopPropagation(); return $("#acctMenu").hidden ? openMenu(t) : closeMenu(); }
  if (!e.target.closest("#acctMenu") || e.target.closest("[data-tab],[data-do]")) closeMenu();
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
window.addEventListener("resize", closeMenu);

// ---------------- views ----------------
const VIEWS = Object.create(null);

// Theme: Light (default) / Dark / System
function paintThemeSwitch() { const t = document.documentElement.dataset.theme; document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === t)); }
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-theme-set]");
  if (!b) return;
  document.documentElement.dataset.theme = b.dataset.themeSet;
  store.set("aa.theme", b.dataset.themeSet);
  paintThemeSwitch();
});
document.documentElement.dataset.theme = store.get("aa.theme") || "light";
paintThemeSwitch();

/** Initials on a colour of their own, with the employer's icon on top when its own site is known. */
function logoFor(name = '?', {domain = '', size = ''} = {}) {
  let hue = 0;
  for (const letter of name) hue = (hue * 31 + letter.charCodeAt(0)) % 360;
  const short = name.replace(/[^\p{L}\p{N} ]/gu,'').split(/\s+/).filter(Boolean).slice(0,2).map(word => word[0]).join('').toUpperCase() || '?';
  const picture = domain && store.get('aa.logos') !== 'off' && /^[a-z0-9.-]+$/.test(domain) ? `<img src="https://icons.duckduckgo.com/ip3/${domain}.ico" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-logo="${domain}">` : '';
  return `<div class="logo ${size}" style="background:hsl(${hue} 42% 42%)" aria-hidden="true">${esc(short)}${picture}</div>`;
}
const logoOf = (job, size = '') => logoFor(job.company,{domain:JobFacts.domain(job),size});
// No picture there: the initials below it show. The icon service answers with an arrow of
// 48 pixels when it knows none, so that size counts only for employers known to have one.
document.addEventListener('error',event => { if (event.target.matches?.('img[data-logo]')) event.target.remove(); },true);
document.addEventListener('load',event => {
  const {target} = event;
  if (target.matches?.('img[data-logo]') && target.naturalWidth === 48 && !JobFacts.listed.has(target.dataset.logo)) target.remove();
},true);

const S = {account:null,user:null,userId:null,tab:'home',feed:null,drawer:null,onChange:null,onPaint:null,redraw:null};
const isAdmin = () => S.account?.role === 'admin';
const tabs = [['matches',ICON.matches,'Matches'],['jobs',ICON.search,'Jobs'],['autopilot',ICON.pilot,'Autopilot'],['tracker',ICON.bookmark,'Tracker'],
  ['documents',ICON.resumes,'Documents'],['referrals',ICON.people,'Referrals','wide-only']];
// Pages only the administrator can open. The database applies the same rule on its side.
const adminTabs = new Set(['admin']);
const moved = {queue:'autopilot',questions:'autopilot',applications:'tracker',resumes:'documents',setup:'personal',family:'admin',device:'settings'};
const initials = p => `${p.firstName?.[0] || ''}${p.lastName?.[0] || ''}`.toUpperCase() || (p.email?.[0] || 'Me').toUpperCase();
const fullName = person => ApplicationKit.fields(person).name || person.profile.email || 'My profile';
const byId = id => S.user?.jobs.find(item=>item.id === id);
const displayDate = at => at ? new Date(at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}) : '';
/** "today", "3 days ago" */
function ago(at) {
  const days = Math.floor((Date.now() - at) / 86400000);
  if (!(at > 0)) return '';
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return days < 60 ? `${Math.floor(days / 7)} weeks ago` : `${Math.floor(days / 30)} months ago`;
}
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const button = (action, name, style='', id='') => `<button type="button" class="btn sm ${style}" data-do="${esc(action)}" data-job="${esc(id)}">${name}</button>`;
const tabButton = (tab,label,style='') => `<button type="button" data-tab="${tab}" class="btn sm ${style}">${label}</button>`;
const linkTo = (tab,label) => `<button type="button" data-tab="${tab}" class="link">${label}</button>`;
const actions = Object.create(null);
function closeDrawer() {
  S.drawer = null;
  S.preview?.controller.abort();
  S.preview = null;
  $('#drawer').replaceChildren();
  document.body.classList.remove('drawer-open');
  paintProgress();
}
/** Shown once the applicant can actually install it, or already has. The administrator sees it before that. */
const extensionOffered = () => Extension.connected() || !!Extension.listing || isAdmin();
const allowedTab = tab => !!VIEWS[tab] && (!adminTabs.has(tab) || isAdmin()) && (tab !== 'extension' || extensionOffered());

function renderMenu() {
  if (!S.user) return;
  const admin = isAdmin();
  $('#menuHead').innerHTML = `<b>${esc(fullName(S.user))}${admin ? ' <span class="chip accent">Admin</span>' : ''}</b><small>${esc(S.account?.email || '')}</small>`;
  const item = ([id,icon,name]) => `<button type="button" class="mi ${S.tab === id ? 'on' : ''}" data-tab="${id}">${icon}<span>${name}</span></button>`;
  const own = [['profile',ICON.profile,'Profile'],['personal',ICON.id,'Personal info'],['preferences',ICON.preferences,'Job preferences'],['answers',ICON.clipboard,'Saved answers'],['referrals',ICON.people,'Referrals'],
    ...(extensionOffered() ? [['extension',ICON.plug,'Browser extension']] : []),['settings',ICON.settings,'Settings and data']];
  $('#menuNav').innerHTML = own.map(item).join('') + `<button type="button" class="mi" data-do="report">${ICON.flag}<span>Report a problem</span></button>` +
    (admin ? `<div class="pop-line"></div><div class="pop-head">Administrator</div>${item(['admin',ICON.shield,'Admin'])}
      <label class="as-who f"><span class="fine">Applying as</span><select id="userSel"></select></label>` : '');
  $('#acct').innerHTML = `<div class="pop-line"></div><button type="button" class="mi" data-do="signOut">${ICON.right}<span>Sign out</span></button>`;
  if (admin) listPeople().catch(fail);
}
/** Fills the administrator's list of profiles on this device. */
async function listPeople() {
  const account = S.account;
  if (S.user) $('#avatar').innerHTML = `<b>${esc(initials(S.user.profile))}</b>${ICON.down}`;
  if (!isAdmin() || !$('#userSel')) return;
  const people = await Desk.list();
  if (!account || account.id !== S.account?.id || !Desk.permitted() || !$('#userSel')) return;
  $('#userSel').innerHTML = people.map(person => `<option value="${esc(person.id)}" ${person.id === S.userId ? 'selected' : ''}>${esc(fullName(person))}</option>`).join('');
}
/** How many things wait for the applicant. */
const waitingFor = person => DeviceQueue.counts(person).need + (person.asked?.length || 0) + (WorkHistory.pending(person) ? 1 : 0);
function renderNav() {
  if (!S.user) return;
  const need = waitingFor(S.user);
  const count = need > 9 ? '9+' : need;
  $('#nav').innerHTML = tabs.map(([id,icon,label,cls = '']) => `<button type="button" data-tab="${id}" class="${id === S.tab ? 'on' : ''} ${cls}" ${id === S.tab ? 'aria-current="page"' : ''}>${icon}<span>${label}</span>
    ${id === 'autopilot' && need ? `<span class="n" aria-label="${need} waiting for you">${count}</span>` : ''}</button>`).join('');
  const sent = DeviceQueue.sentToday(S.user), cap = S.user.search.dailyCap;
  const part = Math.min(1,sent / cap) * 56.5;
  $('#topside').innerHTML = `<button type="button" class="tico wide-only" data-tab="autopilot" title="${sent} of ${cap} applications sent by AutoApply today" aria-label="${sent} of ${cap} sent today">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="var(--line-2)" stroke-width="2.600"/><circle cx="12" cy="12" r="9" stroke="var(--accent)" stroke-width="2.600" stroke-dasharray="${part.toFixed(1)} 57" transform="rotate(-90 12 12)"/></svg>${sent}</button>
    ${extensionOffered() ? `<button type="button" class="tico wide-only ${Extension.connected() ? 'live' : ''}" data-tab="extension" title="Browser extension${Extension.connected() ? ': connected' : ''}" aria-label="Browser extension">${ICON.plug}</button>` : ''}
    <button type="button" class="tico wide-only" data-tab="mail" title="Verification emails" aria-label="Verification emails">${ICON.mail}</button>
    <button type="button" class="tico" id="bell" title="Waiting for you" aria-label="${need ? `${need} waiting for you` : 'Nothing is waiting for you'}" aria-haspopup="dialog">${ICON.bell}${need ? `<span class="n">${count}</span>` : ''}</button>`;
  $('#avatar').innerHTML = `<b>${esc(initials(S.user.profile))}</b>${ICON.down}`;
}
/** What the bell shows: everything that waits for one step from the applicant. */
function bellList() {
  const person = S.user;
  const jobs = DeviceQueue.counts(person).all.filter(job => DeviceQueue.waiting.has(job.state));
  const rows = [
    ...(WorkHistory.pending(person) ? [`<button type="button" class="mi" data-tab="history">${ICON.jobs}<span><b>Check your work history</b><br><small class="muted">Then each job gets its own résumé.</small></span></button>`] : []),
    ...(person.asked?.length ? [`<button type="button" class="mi" data-tab="autopilot">${ICON.info}<span><b>${plural(person.asked.length,'question')} to answer once</b><br><small class="muted">Employers asked. Your answer is reused.</small></span></button>`] : []),
    ...jobs.slice(0,7).map(job => `<button type="button" class="mi" data-open-job="${esc(job.id)}">${logoOf(job,'sm')}<span><b>${esc(job.title.slice(0,60))}</b><br><small class="muted">${esc(nextStep(job))} · ${esc(job.company.slice(0,40))}</small></span></button>`)
  ];
  return rows.length ? `<div class="pop-head">Waiting for you</div>${rows.join('')}${jobs.length > 7 ? `<div class="pop-line"></div><button type="button" class="mi" data-tab="autopilot"><span class="link">See all ${jobs.length}</span></button>` : ''}` :
    `<div class="empty" style="padding:26px 14px"><div class="big">${ICON.check}</div><p style="margin-bottom:0">Nothing is waiting for you.</p></div>`;
}
document.addEventListener('click',event => {
  const bell = event.target.closest('#bell');
  if (bell) Pop.open(bell,bellList(),{label:'Waiting for you',cls:'bell-pop',click:clicked => {
    const job = clicked.target.closest('[data-open-job]');
    if (!job && !clicked.target.closest('[data-tab]')) return;
    Pop.close();
    if (job) openJob(job.dataset.openJob);
  }});
});

function render() {
  if (!S.user) return;
  S.onChange = S.onPaint = S.redraw = null;
  Pop.close();
  CareerIndex.pause();
  document.body.classList.remove('locked');
  renderNav();
  renderMenu();
  $('#main').innerHTML = '<div id="view"></div>';
  Promise.resolve(VIEWS[S.tab]($('#view'))).catch(fail);
  paintProgress();
}
function visit(name, {push = true} = {}) {
  const tab = moved[name] || name;
  if (!S.account || !allowedTab(tab)) return;
  if (Unsaved.open()) return void Unsaved.ask().then(go => { if (go) visit(name,{push}); });
  closeMenu();
  closeDrawer();
  const another = tab !== S.tab;
  S.tab = tab;
  store.set(Desk.pref(`tab.${S.userId}`),tab);
  if (push && (another || !history.state?.tab)) history[history.state?.tab ? 'pushState' : 'replaceState']({tab},'',`#${tab}`);
  render();
  window.scrollTo(0,0);
}
// The browser's Back closes what lies on top first, then goes to the page before.
window.addEventListener('popstate',event => {
  if (!S.user) return;
  const detail = $('.jobs-detail.open');
  if ($('#modal').childElementCount || S.drawer || detail || Pop.opened()) {
    history.pushState({tab:S.tab},'',`#${S.tab}`);
    if (Pop.opened()) Pop.close(true);
    else if ($('#modal').childElementCount) $('#modal .modal')?.shut?.();
    else if (S.drawer) closeDrawer();
    else closeDetail();
    return;
  }
  const tab = event.state?.tab || location.hash.slice(1);
  if (Unsaved.open()) {
    history.pushState({tab:S.tab},'',`#${S.tab}`);
    return visit(tab);
  }
  if (tab && allowedTab(moved[tab] || tab)) visit(tab,{push:false});
});
function showPerson(person) {
  closeDrawer();
  closeMenu();
  $('#modal').replaceChildren();
  CareerIndex.cancel(true);
  Desk.select(person.id);
  S.userId = person.id;
  S.user = person;
  S.drawer = S.feed = S.feedData = S.track = S.match = null;
  S.awaiting = null;
  S.dismissed = false;
  const prior = store.get(Desk.pref(`tab.${person.id}`));
  const before = moved[prior] || prior;
  // The first visit after the redesign starts on Home.
  const known = store.get(Desk.pref('home'));
  store.set(Desk.pref('home'),'seen');
  S.tab = known && before && allowedTab(before) ? before : 'home';
  history.replaceState({tab:S.tab},'',`#${S.tab}`);
  DeviceQueue.attach(person.id);
  render();
  const fresh = !person.setupDone && !person.profile.firstName && !person.jobs.length && !person.resumes.length;
  if (fresh || !person.setupDone && Onboarding.unfinished() !== null) Onboarding.open();
  Report.flush(person).catch(() => {});
  People.load().then(() => { if (S.userId === person.id && People.total()) S.redraw?.(); }).catch(() => {});
  readResumes(person,1500);
}
/** Text, jobs and schools of a résumé are read in the background, once for each file. */
let reading;
function readResumes(person, wait = 400) {
  if (!person.resumes.some(file => file.text === undefined) && !WorkHistory.unread(person)) return;
  clearTimeout(reading);
  reading = setTimeout(async () => {
    const now = await Desk.get(person.id).catch(() => null);
    if (now) WorkHistory.readSaved(now).catch(() => {});
  },wait);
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
  if (previous.resumes.length !== person.resumes.length || previous.profile.history?.read !== person.profile.history?.read) readResumes(person);
  if (DeviceQueue.counts(person).busy.length) S.dismissed = false;
  if (!Pop.opened($('#bell'))) renderNav();
  paintProgress();
  S.onChange?.(person,previous);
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
  if (tab) {
    if (tab.closest('#modal')) $('#modal .modal')?.shut?.();
    return visit(tab.dataset.tab);
  }
  const target = event.target.closest('[data-do]');
  if (!target || target.disabled || !actions[target.dataset.do]) return;
  if (target.closest('.pop')) Pop.close();
  try { Promise.resolve(actions[target.dataset.do](target.dataset.job,target,event)).catch(fail); }
  catch (error) { fail(error); }
});
document.addEventListener('keydown', event=>{
  if (event.key !== 'Escape') return;
  if ($('#modal').childElementCount) $('#modal .modal')?.shut?.();
  else if (S.drawer) closeDrawer();
  else if ($('.jobs-detail.open')) closeDetail();
});
document.addEventListener('change',async event => {
  if (event.target.id !== 'userSel' || !isAdmin()) return;
  DeviceQueue.cancel();
  try {
    const person = await Desk.get(event.target.value);
    if (person) showPerson(person);
    else location.reload();
  } catch (error) { fail(error); }
});
function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
async function copyText(text, done = 'Copied.') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return true;
  } catch {
    toast('This browser blocked copying.',true);
    return false;
  }
}
function notify(title, body) {
  toast(`${title} · ${body}`);
  if (store.get(Desk.pref('alerts')) !== 'on' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {tag:'autoapply-device',body};
  const native = () => {
    try {
      const n = new Notification(title,options);
      n.onclick = () => { window.focus(); visit('autopilot'); n.close(); };
    } catch { /* The page and its title always show it. */ }
  };
  if (!navigator.serviceWorker) return native();
  navigator.serviceWorker.getRegistration().then(sw=>sw ? sw.showNotification(title,options) : native()).catch(native);
}
window.addEventListener('queue:status', event=>notify(event.detail.title,event.detail.body));
window.addEventListener('queue:paint',()=>{
  if (S.user) {
    paintProgress();
    S.onPaint?.();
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
    toast(ok ? 'Device alerts are on.' : 'In-page updates will still appear.');
  }
  if (['autopilot','settings'].includes(S.tab)) render();
};
const alertsOn = () => 'Notification' in window && Notification.permission === 'granted' && store.get(Desk.pref('alerts')) === 'on';
actions.stop = () => DeviceQueue.stop();
actions.resume = () => DeviceQueue.resume();
actions.dismiss = () => { S.dismissed = true; paintProgress(); };
function progressView(status, compact=false) {
  const {busy,current,need,processed,total,sent,heading,stopped,offline} = status;
  const paused = !DeviceQueue.usable();
  const step = current && Extension.status(current.id);
  const label = stopped ? 'Press Resume to continue.' : offline && busy.length ? 'Saved. It goes on when you’re back online.' :
    paused && busy.length ? 'Saved. Return to this tab to continue.' : current ? `${step ? `${step} ` : ''}${current.title} · ${current.company}` : need ? `${need} waiting for your next step` : 'Nothing is running.';
  return `<section class="queue-progress ${compact ? 'card' : ''}" aria-label="Application progress">
    <div class="row"><strong>${!stopped && busy.length && !offline && !paused ? '<i class="run-dot"></i>' : ''}${heading}</strong>
      <span class="spacer"></span>${compact ? tabButton('autopilot','View') : ''}
      ${stopped ? button('resume','Resume','primary') : busy.length ? button('stop','Stop','danger') : ''}
      ${compact && !busy.length ? button('dismiss','Dismiss','ghost') : ''}</div>
    <div class="muted" role="status">${esc(label)}</div>
    ${total ? `<progress max="${total}" value="${processed}" aria-label="Jobs processed in this batch"></progress>
    <div class="run-count"><span>${processed} of ${total} processed</span><span>${sent} submitted</span></div>` : ''}
    </section>`;
}
function paintProgress() {
  if (!S.user) return;
  const s = DeviceQueue.counts(S.user);
  document.title = s.busy.length ? `${s.heading} · ${s.processed}/${s.total} · AutoApply` : s.need ? `(${s.need}) AutoApply` : 'AutoApply';
  const panel = $('#device-panel');
  // The page for running work shows it itself, and so does an open application.
  panel.hidden = ['autopilot','home'].includes(S.tab) || !!S.drawer || !!$('.wizard') || !s.busy.length && !(s.stopped && s.all.some(job => DeviceQueue.work.has(job.state))) || S.dismissed && !s.busy.length;
  paintMarkup(panel,panel.hidden ? '' : progressView(s,true));
  const drawerProgress = $('#drawerProgress');
  if (drawerProgress) paintMarkup(drawerProgress, progressView(s));
}
function paintMarkup(container, html) {
  if (container.lastMarkup === html) return;
  container.innerHTML = html;
  container.lastMarkup = html;
}
// The extension was added, removed or given more sites. More or fewer jobs are 1-click now.
window.addEventListener('extension:change',() => {
  if (!S.user) return;
  renderNav();
  renderMenu();
  DeviceQueue.wake();
  if (S.tab === 'extension') render();
  else S.redraw?.();
});
window.addEventListener('online',() => S.redraw?.());
window.addEventListener('offline',() => S.redraw?.());
document.addEventListener('visibilitychange',() => { if (!document.hidden && navigator.onLine) S.redraw?.(); });
