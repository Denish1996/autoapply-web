// Ad hoc searches are scoped to the workspace. Only editing preferences, saved
// exclusions or an explicit Save action changes the user's regular board search.
const searchGlyph = {
  pin: ico('<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
  plus: ico('<path d="M5 12h14M12 5v14"/>'),
  chevron: ico('<path d="m6 9 6 6 6-6"/>'),
  sliders: ico('<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'),
  refresh: ico('<path d="M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6"/>')
};
const extraFilterIds = ['companies','min','exclude','titleOnly','noclear'];
function filterControl(id) {
  const [, kind] = FILTERS.find(([key]) => key === id);
  if (kind === 'toggle') return `<button class="fchip-btn" type="button" data-toggle="${id}" aria-pressed="false"></button>`;
  return `<details class="fchip ${id === 'sort' ? 'result-sort' : ''}" data-f="${id}" data-kind="${kind}">
    <summary></summary><div class="pop ${kind === 'multi' ? 'msel' : ''}" data-pop="${id}"></div></details>`;
}
const selectedOrder = f => f.query ? f.searchSort ?? 'relevance' : f.sort;
function displayDay(value) {
  const date = new Date(value);
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
}
/** Which of a posting's keywords the applicant has, once its text was read. The index holds titles
    only, so boards that answer with a few kilobytes are asked for the rows on screen. */
const Fits = (() => {
  const texts = new Map();
  const tried = new Set();
  let rows = [];
  let busy = 0;
  const id = job => JobSearch.identity(job);
  const comparable = person => !!(person.profile.skills?.length || person.profile.history?.at || person.resumes.some(file => file.text || file.skills?.length));
  function note(job, description) {
    if (!description) return;
    texts.set(id(job),description);
    if (texts.size > 400) texts.delete(texts.keys().next().value);
  }
  const of = job => {
    const description = texts.get(id(job));
    return description && comparable(S.user) ? JobKeywords.compare(S.user,{...job,description}) : null;
  };
  const allowed = () => S.tab === 'jobs' && !document.hidden && navigator.onLine && !navigator.connection?.saveData && navigator.connection?.type !== 'cellular';
  async function work() {
    while (rows.length && allowed()) {
      const job = rows.shift();
      if (tried.has(id(job))) continue;
      tried.add(id(job));
      const detail = await ApplicationKit.glance(job,AbortSignal.timeout(9000)).catch(() => ({}));
      if (!detail.description) continue;
      note(job,detail.description);
      const at = S.feedData?.rows.findIndex(row => id(row) === id(job));
      const line = at >= 0 && $(`#feedList [data-index-row="${at}"] .jk`);
      if (line) line.innerHTML = rowFacts(S.feedData.rows[at]);
    }
  }
  /** Reads on in the background, two at a time, for what is on the first screens. */
  function fill(list) {
    if (!S.user || !comparable(S.user) || !allowed()) return;
    rows = list.slice(0,24).filter(job => !tried.has(id(job)));
    while (busy < 2 && rows.length) {
      busy++;
      work().catch(() => {}).finally(() => { busy--; });
      if (rows.length < 2) break;
    }
  }
  return {note,of,fill,comparable};
})();
function rowFacts(job) {
  const providers = {jobbankca:'Job Bank',workday:'Workday',phenom:'Employer site',greenhouse:'Greenhouse',ashby:'Ashby',lever:'Lever',recruitee:'Recruitee',manatal:'Manatal'};
  const oneClick = ApplicationKit.oneClick(job);
  const label = providers[job.catalog] || 'Job site';
  const source = `Daily index from Stapply, updated ${displayDay(job.indexedAt)}. Check the original posting before applying.`;
  const stamp = job.freshness.live ? '<span class="good">Verified open</span>' : `Indexed ${esc(displayDay(job.indexedAt))}`;
  const fit = Fits.of(job);
  const match = fit ? `<span class="${fit.percent >= 45 ? 'good' : ''}" title="Keywords from the posting that are on your résumé">${fit.have.length} of ${fit.list.length} keywords</span> · ` : !job.score ? '' : `<span class="good">${job.score}% title fit</span> · `;
  return `${oneClick ? '<span class="oneclick" title="AutoApply can fill in and send this application">1-click apply</span> ' : ''}${match}<span title="${esc(source)}">${esc(label)} · ${stamp}</span>${job.evidence?.term ? ` · ${esc(job.evidence.reason)}: ${esc(job.evidence.term)}` : ''}`;
}
function indexRow(job, i) {
  const oneClick = ApplicationKit.oneClick(job);
  const style = job.workplace && !job.location.toLowerCase().includes(job.workplace) ? ` · ${esc(job.workplace)}` : '';
  const link = `href="${esc(job.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"`;
  return `<div class="jrow index-row" data-index-row="${i}">${logoFor(job.company)}
    <div class="jmain"><a class="jt" data-preview ${link}>${esc(job.title)}</a>
      <div class="jm">${esc(job.company)} · ${esc(job.location.slice(0,95))}${style} · ${esc(postedText(job))}</div>
      <div class="jk">${rowFacts(job)}</div>
    </div>
    <div class="listing-actions">
      <button class="tbtn quiet" data-pick="hide" aria-label="Hide ${esc(job.title)}">Hide</button>
      <button class="tbtn" data-pick="queue" title="Prepare this job in the queue without sending it">＋ Queue</button>
      <button class="tbtn send" data-pick="apply" title="${oneClick ? 'Fill in and send this application' : 'Prepare this application for the employer’s own page'}">Apply ${ICON.arrowUp}</button>
    </div>
  </div>`;
}
const postedText = job => job.freshness.estimated ? job.freshness.label : `Posted ${displayDay(job.postedAt)}`;
let redrawLocation;
/** Roles to browse before anything is typed: saved searches, then the applicant's own titles. */
function browseTerms(person, f) {
  if (person.search.keywords.length) return person.search.keywords;
  if (f.everything) return [];
  return ownRoles(person);
}
function ownRoles(person) {
  const titles = [person.profile.currentTitle,...person.resumes.flatMap(resume=>resume.targetTitles)].filter(Boolean);
  const seen = new Map(titles.map(title=>[JobSearch.clean(title),title.replace(/[,"|]+/g,' ').trim()]));
  return [...seen.values()].filter(Boolean).slice(0,4);
}
actions.browseAll = (id) => {
  S.feed.everything = id === 'all';
  saveFeed();
  CareerIndex.cancel();
  refreshFeed();
};
/** Read a posting without leaving the page. No profile data is sent to fetch it. */
async function previewJob(job) {
  closeDrawer();
  const person = S.user;
  const controller = new AbortController();
  S.preview = {job,controller};
  document.body.classList.add('drawer-open');
  const facts = [job.location.slice(0,120),job.workplace && !job.location.toLowerCase().includes(job.workplace) ? job.workplace : '',
    postedText(job)].filter(Boolean);
  $('#drawer').innerHTML = `<div class="drawer-bg" data-do="close"></div><div class="drawer job-panel preview" role="dialog" aria-modal="true" aria-labelledby="previewTitle">
    <div class="row drawer-head">${job.freshness.live ? '<span class="chip submitted">Verified open</span>' : `<span class="chip">Indexed ${esc(displayDay(job.indexedAt))}</span>`}
      <span class="spacer"></span><button class="btn sm ghost" data-do="close" aria-label="Close">${ICON.x}</button></div>
    <div class="preview-title">${logoFor(job.company)}<div><h1 id="previewTitle">${esc(job.title)}</h1><div>${esc(job.company)}</div></div></div>
    <p class="muted">${facts.map(esc).join(' · ')}</p>
    <div class="row preview-actions"><button class="btn primary" data-preview-pick="apply">${ApplicationKit.oneClick(job) ? '1-click apply' : 'Apply'}</button>
      <button class="btn" data-preview-pick="queue">＋ Queue</button><button class="btn ghost" data-preview-pick="hide">Hide</button>
      <span class="spacer"></span><a class="original-link online-only" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">Original posting ${ICON.ext}</a></div>
    <div id="previewFit"></div>
    <div id="previewText" aria-busy="true"><div class="skeleton text">${'<i></i>'.repeat(7)}</div></div></div>`;
  $('.drawer .drawer-head [data-do="close"]').focus();
  $('.preview-actions').onclick = async event => {
    const pick = event.target.closest('[data-preview-pick]')?.dataset.previewPick;
    if (!pick) return;
    const done = await pickJob(job,pick,person.id).catch(fail);
    if (done !== false && S.preview?.job === job) closeDrawer();
  };
  updateOnlineControls();
  let detail = {};
  try { detail = await ApplicationKit.describe(job,controller.signal); }
  catch { /* The original posting is always one tap away. */ }
  if (controller.signal.aborted || S.preview?.job !== job || !$('#previewText')) return;
  const box = $('#previewText');
  box.removeAttribute('aria-busy');
  if (!detail.description) {
    box.innerHTML = '<p class="muted">The full description isn’t available here. Open the original posting to read it.</p>';
    return;
  }
  Fits.note(job,detail.description);
  S.preview.description = detail.description;
  paintPreviewWords();
  // Some feeds mark bold text with asterisks.
  box.innerHTML = `<h2>About this job</h2><div class="posting-text">${esc(detail.description.replace(/\*{2,}|_{3,}/g,''))}</div>`;
}
/** The posting's keywords beside what the applicant has. */
function paintPreviewWords() {
  const box = $('#previewFit');
  if (!box || !S.preview?.description) return;
  const {job,description} = S.preview;
  if (!Fits.comparable(S.user)) {
    box.innerHTML = `<p class="autofill-tip">${ICON.info}<span>Add your résumé to see which keywords of this job it covers.</span>${tabButton('resumes','Add résumé')}</p>`;
    return;
  }
  const found = JobKeywords.compare(S.user,{...job,description});
  box.innerHTML = found ? ResumeReview.words(found.list) : '';
}
/** One go-ahead covers every later click on Apply. It can be changed in Job preferences. */
async function oneClickOn(owner, jobs) {
  const person = S.user;
  // The employer's own page needs its own go-ahead: AutoApply presses Submit there.
  const pages = Extension.connected() && jobs.some(job => !ApplicationKit.direct(job) && Extension.covers(job));
  const settled = person.oneClick === false || person.oneClick === true && (!pages || person.autoSubmit !== undefined);
  if (settled) return person.oneClick;
  const again = person.oneClick === true;
  const onPages = 'The form opens in a background tab. If the employer needs an account, AutoApply creates one or signs in with your application email and saved employer password.';
  const on = await modal({title:again ? 'Submit on employers’ own pages too?' : 'Turn on 1-click apply?',
    body:`AutoApply fills in the form from your profile, résumé and saved answers, writes a cover letter for that job, and sends it to the employer as soon as you press Apply. ${pages ? `${onPages} ` : ''}If a question needs you, it asks before sending. Questions like “Why do you want this job?” are answered with text from that job’s cover letter. At most ${person.search.dailyCap} applications go out per day.`,
    ok:'Turn on and apply',cancel:again ? 'Fill in only' : 'Let me review each one'});
  if (owner !== S.userId) throw new Error('Profile changed. Check the selected person.');
  await Desk.change(owner,saved => {
    if (again) saved.autoSubmit = on;
    else saved.oneClick = on;
    if (on && pages && saved.autoSubmit === undefined) saved.autoSubmit = true;
  });
  return again || on;
}
/** Shared by the list and the preview. */
async function pickJob(job, pick, owner) {
  if (owner !== S.userId) return false;
  if (pick === 'hide') {
    await Desk.change(owner,person => {
      person.hidden = [...new Set([...person.hidden, JobSearch.identity(job)])].slice(-1000);
    });
    toast('Hidden. Manage hidden jobs in Job preferences.');
    return true;
  }
  const auto = pick === 'apply' && ApplicationKit.oneClick(job) && await oneClickOn(owner,[job]);
  const id = await DeviceQueue.add([job],{auto});
  if (id && auto) {
    S.awaiting = id;
    offerQuestions(S.user);
    return true;
  }
  if (id && pick === 'apply') {
    openJob(id);
    return false;
  }
  return true;
}
/** Applies to several listed jobs at once, or queues them for review. */
async function applyTop(rows, owner) {
  const auto = rows.some(job => ApplicationKit.oneClick(job)) && await oneClickOn(owner,rows);
  await DeviceQueue.add(rows,{auto});
}
/** Autopilot is off unless switched on in Job preferences. Only while Jobs is open, only
    1-click jobs that are confirmed open and fit the applicant's own titles. */
function autopilot(rows) {
  const person = S.user;
  if (!person.autopilot || !person.oneClick || person.stopped || !DeviceQueue.usable() || !person.resumes.length || S.feedUi.piloting) return;
  const today = new Date().toDateString();
  const waiting = person.jobs.filter(job => job.auto && ['queued','preparing','sending'].includes(job.state)).length;
  const added = person.jobs.filter(job => job.pilot && new Date(job.pilot).toDateString() === today).length;
  const room = Math.min(person.search.dailyCap - added,person.search.dailyCap - DeviceQueue.sentToday(person) - waiting);
  const picks = room > 0 ? rows.filter(job => job.freshness.live && !job.freshness.changed && job.score != null &&
    job.score >= Math.max(65,person.search.minScore) && (ApplicationKit.direct(job) || person.autoSubmit === true && Extension.covers(job))).slice(0,room) : [];
  if (!picks.length) return;
  S.feedUi.piloting = true;
  const ui = S.feedUi;
  DeviceQueue.add(picks,{auto:true,pilot:true}).catch(fail).finally(() => { ui.piloting = false; });
}
function addJobDialog(initial='') {
  const owner = S.userId;
  const root = $('#modal');
  root.innerHTML = `<div class="modal-bg"><form class="modal" id="linkForm" role="dialog" aria-modal="true" aria-labelledby="linkTitle">
    <h2 id="linkTitle">Add a job by link</h2>
    <p class="muted">Use the public posting, not a private invitation or verification link.</p>
    <label class="f"><span>Job posting URL</span><input type="url" required maxlength="2048" id="postingLink" value="${esc(initial)}" placeholder="https://careers.example.com/jobs/…"></label>
    <div class="form linked-fields">
      <label class="f"><span>Job title (optional)</span><input id="postingTitle" maxlength="210"></label>
      <label class="f"><span>Employer (optional)</span><input id="postingEmployer" maxlength="140"></label>
    </div>
    <div class="row"><button class="btn" data-cancel type="button">Cancel</button><button class="btn primary" id="addPosting">Add to queue</button></div>
    </form></div>`;
  const field = $('#postingLink');
  const close = () => { root.replaceChildren(); $('#addOwn')?.focus(); };
  $('[data-cancel]',root).onclick = close;
  field.focus();
  const relabel = () => { $('#addPosting').textContent = ApplicationKit.oneClick({url:field.value}) ? 'Apply now' : 'Add to queue'; };
  field.oninput = () => {
    field.setCustomValidity('');
    relabel();
  };
  relabel();
  $('#linkForm').onsubmit = async event => {
    event.preventDefault();
    if (!ApplicationKit.safeLink(field.value)) {
      field.setCustomValidity('Use a public HTTPS job posting link.');
      return field.reportValidity();
    }
    try {
      const job = {url:field.value,title:$('#postingTitle').value,company:$('#postingEmployer').value};
      const label = $('#addPosting').textContent;
      close();
      const auto = label === 'Apply now' && ApplicationKit.oneClick(job) && await oneClickOn(owner,[job]);
      const id = await DeviceQueue.add([job],{auto});
      if (owner !== S.userId) return;
      if (auto) S.awaiting = id;
      visit('queue');
      if (id && !DeviceQueue.work.has(byId(id)?.state)) openJob(id);
    } catch (error) { fail(error); }
  };
}
actions.add = () => addJobDialog();
const FEED_DEFAULT = { query: "", country: "", countryMode: "", where: "", view: "all", days: 0, verified: false, titleOnly: false, loc: [], workplace: "", companies: [], exclude: [], min: 0, sort: "newest", maxexp: 0, visa: false, noclear: false, emp: [], pay: 0, degree: "", autoOnly: false, descriptions: false };
function loadFeed() { try { return { ...FEED_DEFAULT, ...JSON.parse(store.get(Desk.pref(`feed.${S.userId}`)) || "{}") }; } catch { return { ...FEED_DEFAULT }; } }
function saveFeed() { store.set(Desk.pref(`feed.${S.userId}`), JSON.stringify(S.feed)); }
const EMP = [["fulltime", "Full-time"], ["contract", "Contract"], ["parttime", "Part-time"], ["internship", "Internship"]];
// filter row: [id, kind, label(f)] — "multi" menus apply each tick at once and stay open; "one" menus close on pick
const FILTERS = [
  ["days", "one", (f) => f.days ? (f.days === 1 ? "Past 24 hours" : `Past ${f.days} days`) : "Date posted"],
  ["verified", "toggle", () => "Verified open"],
  ["titleOnly", "toggle", () => "Title matches only"],
  ["workplace", "one", (f) => f.workplace ? { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" }[f.workplace] : "Workplace"],
  ["companies", "multi", () => "Companies"],
  ["noclear", "toggle", () => "No clearance jobs"],
  ["min", "one", (f) => f.min ? `Title fit ${f.min}%+` : "Title fit"],
  ["emp", "multi", () => "Job type"],
  ["exclude", "multi", () => "Saved exclusions"],
  ["sort", "one", f => selectedOrder(f) === 'newest' ? 'Newest first' : selectedOrder(f) === 'relevance' ? 'Most relevant' : 'Best title fit'],
];
const ONE = {
  days: [[0, "Any time"], [1, "Past 24 hours"], [3, "Past 3 days"], [7, "Past week"], [30, "Past month"]],
  workplace: [["", "Any"], ["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"]],
  min: [[0, "Any"], [50, "50%+"], [60, "60%+"], [70, "70%+"], [80, "80%+"], [90, "90%+"]],
  sort: [["relevance", "Most relevant"], ["", "Best title fit"], ["newest", "Newest first"]],
};
const filterOn = (f, id) => (Array.isArray(f[id]) ? f[id].length : f[id] ? 1 : 0);

VIEWS.jobs = async (v) => {
  if (S.feed?.uid !== S.userId) S.feed = { ...loadFeed(), uid: S.userId };
  if (S.feed.view === "saved") S.feed.view = "all"; // the queue has its own page now
  const f = S.feed;
  JobCountries.initialize(f, S.user);
  if (Object.hasOwn(f,'all')) delete f.all;
  f.exclude = S.user.search.titleExclude ?? f.exclude; // Exclude = the person's saved exclude words
  S.feedUi = { q: {}, shown:60 };
  const me = S.user.profile;
  // the page is drawn once; filters and search terms only refresh the parts below (refreshFeed)
  v.innerHTML = `<div class="feedgrid"><div class="feedmain">
    <div class="feedhead"><div class="views" id="views"></div>
      <span class="spacer"></span>
      <div class="headicons"><button type="button" id="addOwn" title="Add a job by link" aria-label="Add a job by link">${searchGlyph.plus}<span class="add-label">Add by link</span></button><button class="hicon" data-tab="questions" title="For you: things that need your attention" aria-label="For you">${ICON.questions}${DeviceQueue.counts(S.user).need ? `<span class="dot">${DeviceQueue.counts(S.user).need > 9 ? "9+" : DeviceQueue.counts(S.user).need}</span>` : ""}</button><button class="hicon" data-tab="mail" title="Email" aria-label="Email">${ICON.mail}</button><button class="avatar sm" data-menu title="Profile and settings" aria-label="Profile and settings">${esc(`${(me.firstName ?? "?")[0] ?? ""}${(me.lastName ?? "")[0] ?? ""}`.toUpperCase())}</button></div></div>
    <div id="jobSearchBar">
      <form class="job-search" id="jobSearch" role="search" aria-label="Search jobs">
        <div class="search-field">${ICON.search}
          <input type="search" id="termIn" name="keywords" maxlength="300" aria-describedby="jobSearchTips" autocomplete="off" placeholder="Job title, skill or company" aria-label="Job title, skill or company" value="${esc(f.query)}">
          <button class="erase" type="button" data-erase="termIn" aria-label="Clear keywords">${ICON.x}</button>
        </div>
        <div class="search-field" id="countryPicker">
          <button type="button" id="placeIn" aria-haspopup="dialog" aria-expanded="false" aria-controls="countryMenu">
            ${searchGlyph.pin}<span id="countrySelected">${esc(JobCountries.label(f.country))}</span>${searchGlyph.chevron}
          </button>
          <div id="countryMenu" hidden role="dialog" aria-label="Choose job country">
            <div class="country-input">${ICON.search}
              <input type="search" id="countrySearch" role="combobox" autocomplete="off" spellcheck="false"
                placeholder="Search countries" aria-label="Search countries" aria-controls="countryList" aria-autocomplete="list" aria-expanded="false">
            </div>
            <div class="country-locate">${searchGlyph.pin}<button type="button" id="detectCountry">Use my location</button></div>
            <div id="countryHint" role="status"></div>
            <div id="countryList" role="listbox" aria-label="Countries and territories"></div>
            <div class="country-help">Your device finds your country. AutoApply never sends your coordinates.</div>
          </div>
        </div>
        <button class="btn primary" type="submit" id="searchJobs">Search<span class="search-noun"> jobs</span></button>
      </form>
      <div id="filters">
        <div class="quick-filters">
          ${['days','workplace','emp','verified'].map(filterControl).join('')}
          <button class="fchip-btn" type="button" id="moreFilters" aria-expanded="false" aria-controls="morePanel">${searchGlyph.sliders}More filters<span class="extra-count" hidden></span></button>
          <button type="button" class="search-action" id="clearF" hidden>Reset filters</button>
          <button type="button" id="saveKeyword" class="search-action" title="Save these keywords on this device" hidden>Save search</button>
        </div>
        <div id="morePanel" hidden>
          <p id="jobSearchTips">Use commas for alternatives or quotes for an exact phrase. Role searches match titles and companies. Title fit compares the posting with your profile and résumé target titles.</p>
          <div class="extra-group">
            <label for="cityFilter"><strong>City or region</strong></label>
            <input type="search" id="cityFilter" placeholder="Any city or region" value="${esc(f.where)}" autocomplete="off">
          </div>
          <div class="extra-group"><strong>Employer and match</strong><div class="extra-fields">${extraFilterIds.slice(0,3).map(filterControl).join('')}</div></div>
          <div class="extra-group"><strong>Eligibility</strong><div class="extra-fields">${extraFilterIds.slice(3).map(filterControl).join('')}</div></div>
          <div class="extra-actions"><button class="search-action" type="button" data-tab="preferences">Job preferences</button>
            <button type="button" class="btn sm" id="doneFilters">Done</button>
          </div>
        </div>
      </div>
      <div class="results-bar">
        <div class="linkrow" id="linkrow"></div>
        <div class="fresh-tools"><span id="freshState" role="status">Loading jobs…</span>
          <button class="search-action" id="refreshJobs" type="button" aria-label="Refresh jobs" title="Refresh jobs">${searchGlyph.refresh}</button>
        </div>
        ${filterControl('sort')}
      </div>
    </div>
    <div id="countryScope"></div>
    <div id="indexInfo" aria-live="polite"></div>
    <div id="feedList"></div>
    <div id="indexFooter"></div>
    <div class="leftpill" id="leftpill"></div>
  </div>
  <aside class="fside" id="fside"></aside></div>`;

  // ---- static wiring (once) ----
  $("#views").onclick = (e) => { const b = e.target.closest("[data-view]"); if (!b) return; f.view = b.dataset.view; saveFeed(); refreshFeed(); };
  const query = $('#termIn');
  const locationInput = $('#cityFilter');
  redrawLocation = null;
  JobCountries.mount(f, (code, manual, different) => {
    saveFeed();
    // Refilter the last complete index batch before deciding what can be queued.
    // An older request can finish later, but always uses the current selection.
    const capped = redrawLocation?.();
    if (different && (manual || capped || f.query)) refreshFeed(true);
  });
  const changeCity = () => {
    const city = locationInput.value.trim();
    if (city === f.where || f !== S.feed || !locationInput.isConnected) return;
    f.where = city;
    saveFeed();
    redrawLocation?.();
  };
  let cityTimer;
  locationInput.oninput = () => {
    clearTimeout(cityTimer);
    cityTimer = setTimeout(changeCity, 200);
  };
  locationInput.onchange = changeCity;
  locationInput.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      changeCity();
      displayFilters(false);
    }
  };
  const form = $('#jobSearch');
  function runSearch() {
    const value = query.value.trim();
    if (/^https?:\/\//i.test(value)) {
      addJobDialog(value);
      query.value = f.query;
      return;
    }
    const different = value !== f.query;
    f.query = value;
    if (different) {
      S.feedUi.shown = 60;
      redrawLocation = null;
      CareerIndex.cancel();
    }
    f.where = locationInput.value.trim();
    f.loc = [];
    query.value = f.query;
    locationInput.value = f.where;
    saveFeed();
    refreshFeed();
  }
  form.onsubmit = event => {
    event.preventDefault();
    runSearch();
  };
  form.onclick = event => {
    const clear = event.target.closest('[data-erase]');
    if (clear) {
      const field = document.getElementById(clear.dataset.erase);
      field.value = '';
      field.focus();
      runSearch();
    } else if (!event.target.closest('input,button')) {
      event.target.closest('.search-field:not(#countryPicker)')?.querySelector('input')?.focus();
    }
  };
  query.addEventListener('search', () => {
    if (!query.value && f.query) runSearch();
  });
  const more = $('#moreFilters');
  const panel = $('#morePanel');
  const displayFilters = opened => {
    panel.hidden = !opened;
    more.setAttribute('aria-expanded', String(opened));
    if (!opened) {
      panel.querySelectorAll('details[open]').forEach(item => { item.open = false; });
      more.focus();
    }
  };
  more.onclick = () => displayFilters(panel.hidden);
  $('#doneFilters').onclick = () => displayFilters(false);
  $('#jobSearchBar').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden && !panel.querySelector('details[open]')) displayFilters(false);
  });
  $('#clearF').onclick = () => {
    locationInput.value = '';
    Object.assign(f, { where: '', days: 0, verified: false, titleOnly: false, loc: [], workplace: '', companies: [], min: 0,
      maxexp: 0, visa: false, noclear: false, emp: [], pay: 0, degree: '', autoOnly: false, descriptions:false });
    S.feedUi.q = {};
    saveFeed();
    refreshFeed();
  };
  $('#saveKeyword').onclick = async event => {
    const button = event.currentTarget;
    const owner = S.userId;
    const request = f.query;
    if (!request || button.disabled) return;
    button.disabled = true;
    try {
      await Desk.change(owner,person => {
        const terms = JobSearch.compile(request).terms;
        const existing = new Set(person.search.keywords.map(JobSearch.clean));
        person.search.keywords.push(...terms.filter(term=>!existing.has(JobSearch.clean(term))));
      });
      toast('Saved on this device');
    } catch (error) { fail(error); }
    finally { button.disabled = false; }
  };
  $('#refreshJobs').onclick = () => refreshFeed(false,true);
  $('#addOwn').onclick = () => addJobDialog();
  // filter row (delegated, so it survives refreshes)
  const fl = $("#jobSearchBar");
  fl.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle]");
    if (t) {
      const id = t.dataset.toggle;
      f[id] = !f[id];
      if (id === 'titleOnly' && f[id]) f.descriptions = false;
      if (id === 'descriptions' && f[id]) f.titleOnly = false;
      saveFeed();
      return refreshFeed();
    }
    const one = e.target.closest('[data-one]');
    if (one) {
      const id = one.dataset.one === 'sort' && f.query ? 'searchSort' : one.dataset.one;
      f[id] = /^\d+$/.test(one.dataset.v) ? Number(one.dataset.v) : one.dataset.v;
      one.closest('details').open = false;
      saveFeed();
      return refreshFeed();
    }
    const clr = e.target.closest("[data-clear]");
    if (clr) { e.preventDefault(); return setMulti(clr.dataset.clear, []); }
    const done = e.target.closest("[data-done]");
    if (done) { e.preventDefault(); done.closest("details").open = false; return; }
    const rmw = e.target.closest("[data-rmw]");
    if (rmw) { e.preventDefault(); return setMulti("exclude", f.exclude.filter((w) => w !== rmw.dataset.rmw)); }
    const addw = e.target.closest("[data-addw]");
    if (addw) { e.preventDefault(); return addExclude(); }
  });
  fl.addEventListener("change", (e) => {
    const box = e.target.closest("input[data-multi]"); if (!box) return;
    const id = box.dataset.multi;
    const next = box.checked ? [...new Set([...f[id], box.value])] : f[id].filter((x) => x !== box.value);
    setMulti(id, next);
  });
  fl.addEventListener("input", (e) => {
    const q = e.target.closest("input[data-search]"); if (!q) return;
    S.feedUi.q[q.dataset.search] = q.value;
    q.closest(".pop").querySelectorAll(".mrow").forEach((r) => { r.style.display = r.dataset.name.includes(q.value.toLowerCase()) ? "" : "none"; });
  });
  fl.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest("[data-wordin]")) { e.preventDefault(); addExclude(); } });
  fl.querySelectorAll("details.fchip").forEach((dt) => dt.addEventListener("toggle", () => {
    if (!dt.open) return;
    fl.querySelectorAll("details.fchip[open]").forEach((o) => { if (o !== dt) o.open = false; });
    const pop = dt.querySelector(".pop"); pop.classList.remove("alignright");
    pop.style.transform = '';
    if (pop.getBoundingClientRect().right > window.innerWidth - 8) pop.classList.add('alignright');
    const left = pop.getBoundingClientRect().left;
    if (left < 8) pop.style.transform = `translateX(${8 - left}px)`;
    setTimeout(() => dt.querySelector(".pop input[data-search], .pop input[data-wordin]")?.focus(), 0);
  }));
  $('#indexInfo').onclick = event => {
    if (event.target.closest('[data-expand-jobs]')) CareerIndex.more();
  };
  $('#indexFooter').onclick = event => {
    if (event.target.closest('[data-expand-jobs]')) CareerIndex.more();
    if (event.target.closest('[data-show-next]')) {
      S.feedUi.shown = (S.feedUi.shown || 60) + 60;
      redrawLocation?.();
    }
  };
  $('#feedList').onclick = async event => {
    const row = event.target.closest('[data-index-row]');
    const job = row && S.feedData?.rows[Number(row.dataset.indexRow)];
    if (!job || f.uid !== S.userId) return;
    // A plain click reads the posting here. Ctrl, Shift or middle click still opens it in a tab.
    if (event.target.closest('[data-preview]')) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
      event.preventDefault();
      return previewJob(job).catch(fail);
    }
    const action = event.target.closest('[data-pick]');
    if (!action) return;
    action.disabled = true;
    try { await pickJob(job,action.dataset.pick,f.uid); }
    catch (error) { fail(error); }
    finally { action.disabled = false; }
  };
  $('#linkrow').onclick = event => {
    if (event.target.id === 'top5' && f.uid === S.userId) applyTop(S.feedData.top,f.uid).catch(fail);
  };
  $('#fside').onclick = event => {
    const term = event.target.closest('[data-saved-query]');
    if (term) {
      query.value = term.dataset.savedQuery;
      f.view = 'all';
      runSearch();
    }
  };
  refreshFeed();
};
async function setMulti(id,next) {
  const f = S.feed;
  if (id === 'exclude') {
    try { await Desk.change(f.uid,p => { p.search.titleExclude = next; }); }
    catch (error) { return fail(error); }
  }
  f[id] = next;
  saveFeed();
  refreshFeed();
}
function addExclude() {
  const inp = document.querySelector("[data-wordin]"); if (!inp) return;
  const vals = inp.value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean); if (!vals.length) return;
  inp.value = "";
  setMulti("exclude", [...new Set([...S.feed.exclude, ...vals])]);
}

// Title overlap is deliberately separate from keyword evidence. Never display
// arbitrary keyword ranking as a résumé score or submission permission.
function roleMatcher(person) {
  const roles = [person.profile.currentTitle,...person.resumes.flatMap(r=>r.targetTitles)].filter(Boolean);
  const plan = JobSearch.compile(roles.join(', '));
  return job => {
    if (!plan.clauses.length) return null;
    const rank = JobSearch.evidence(job,plan,{titleOnly:true})?.rank || 0;
    return [0,0,45,65,80,90,100][rank];
  };
}
function refreshFeed(quiet=false,force=false) {
  if (S.tab !== 'jobs' || !$('#feedList')) return;
  const f = S.feed;
  if (!quiet) S.feedUi.shown = 60;
  if (force) CareerIndex.cancel(true);
  redrawLocation = () => {
    if (f.uid !== S.userId || S.tab !== 'jobs' || S.feed !== f || !$('#feedList')) return;
    const p = S.user;
    const query = f.query || browseTerms(p,f).join(', ');
    const current = CareerIndex.results({...f,query,direct:f.view === 'direct' && !Extension.connected()},p.search,redrawLocation);
    const plan = JobSearch.compile(query);
    const exclude = new Set(p.hidden);
    for (const item of p.jobs) {
      exclude.add(JobSearch.identity(item));
      if (item.state === 'submitted') exclude.add(JobSearch.jobShape(item));
    }
    const match = roleMatcher(p);
    const visible = current.rows.length ? CareerIndex.listed(current,plan) : [];
    const indexed = visible.map(item => ({...item,score:match(item)})).filter(job=>!f.min || job.score >= f.min);
    const all = JobSearch.combine([],indexed,selectedOrder(f),exclude);
    const strong = all.filter(j=>j.score != null && j.score >= p.search.minScore);
    const rows = f.view === 'foryou' ? strong : f.view === 'direct' ? all.filter(job => ApplicationKit.oneClick(job)) : all;
    const top = rows.filter(job=>!job.freshness.changed && (job.evidence?.rank >= 3 || job.score >= p.search.minScore)).slice(0,5);
    const companies = new Map(f.companies.map(name=>[name,{name,n:0}]));
    for (const job of all) {
      const key = job.company.toLowerCase();
      companies.set(key,{name:job.company,n:(companies.get(key)?.n || 0) + 1});
    }
    const status = CareerIndex.status(current,all.length);
    paintFeed({rows,top,total:rows.length,companies:[...companies.values()].sort((a,b)=>a.name.localeCompare(b.name)),
      counts:{all:all.length,foryou:strong.length},indexStatus:status,indexBusy:current.busy || current.checking});
    if (!current.busy && !current.checking) autopilot(rows);
  };
  redrawLocation();
}
window.addEventListener('online',()=>refreshFeed(true));
// The extension was added, removed or given more sites. More or fewer jobs are 1-click now.
window.addEventListener('extension:change',() => {
  if (!S.user) return;
  renderMenu();
  DeviceQueue.wake();
  if (S.tab === 'jobs') refreshFeed(true);
  if (S.tab === 'extension') render();
  if (['queue','applications','questions'].includes(S.tab)) updateTracker();
});
window.addEventListener('offline',()=>{ if ($('#freshState')) $('#freshState').textContent = 'Offline · showing loaded jobs'; });
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && navigator.onLine) refreshFeed(true);
});
function paintFeed(d) {
  S.feedData = d;
  const f = S.feed;
  const s = S.user.search;
  const order = selectedOrder(f);
  const terms = JobSearch.compile(f.query).terms;
  $('#saveKeyword').hidden = !terms.length || terms.every(term => s.keywords.some(word => JobSearch.clean(word) === JobSearch.clean(term)));
  $('#indexInfo').innerHTML = d.indexStatus;
  const shown = S.feedUi.shown || 60;
  const remaining = d.total - shown;
  $('#indexFooter').innerHTML = remaining > 0
    ? `<button type="button" class="btn sm" data-show-next>Show ${Math.min(60,remaining)} more jobs</button>`
    : d.indexStatus.includes('data-expand-jobs') && d.total > 8
      ? '<button class="search-action" type="button" data-expand-jobs>Search more employers</button>' : '';
  // views
  $("#views").innerHTML = [["all", "Jobs"], ["direct", "1-click apply"], ["foryou", "Top matches"]].map(([k, l]) => `<button data-view="${k}" class="${f.view === k ? "on" : ""}">${l}${"" }${k === "foryou" && d.counts.foryou ? `<span class="badge">${d.counts.foryou}</span>` : ""}</button>`).join("");
  // filters: labels always; menus rebuilt in place (the open one stays open)
  for (const [id, kind, label] of FILTERS) {
    const n = filterOn(f, id);
    if (kind === "toggle") { const b = $(`[data-toggle="${id}"]`); b.textContent = label(f); b.classList.toggle("on", !!f[id]); b.setAttribute("aria-pressed", String(!!f[id])); continue; }
    const dt = $(`details.fchip[data-f="${id}"]`);
    dt.classList.toggle("on", !!n && id !== "sort");
    dt.querySelector("summary").innerHTML = `${esc(label(f))}${kind === "multi" && n ? ` <span class="n">${n}</span>` : ""} ${searchGlyph.chevron}`;
    const choices = id === 'sort' && !f.query ? ONE.sort.slice(1) : ONE[id];
    const active = id === 'sort' ? order : f[id];
    dt.querySelector(".pop").innerHTML = kind === "one" ? choices.map(([k, l]) => `<button data-one="${id}" data-v="${k}" class="${String(active ?? "") === String(k) ? "on" : ""}">${l}${String(active ?? "") === String(k) ? '<span class="tick">✓</span>' : ""}</button>`).join("") : multiMenu(id, d);
    const q = S.feedUi.q[id]; if (q) { const inp = dt.querySelector("[data-search]"); if (inp) { inp.value = q; inp.dispatchEvent(new Event("input", { bubbles: true })); } }
  }
  const extraCount = extraFilterIds.filter(id => filterOn(f,id)).length + (f.where ? 1 : 0);
  const extraBadge = $('#moreFilters .extra-count');
  extraBadge.hidden = !extraCount;
  extraBadge.textContent = String(extraCount);
  $('#moreFilters').classList.toggle('on', extraCount > 0);
  $('#clearF').hidden = !f.where && !FILTERS.some(([id]) => id !== 'sort' && id !== 'exclude' && filterOn(f, id));
  const results = d.total.toLocaleString();
  const sendable = d.top.filter(job => ApplicationKit.oneClick(job)).length;
  const sendNow = sendable && sendable === d.top.length && S.user.oneClick !== false;
  $('#linkrow').innerHTML = `<span class="total-jobs" aria-live="polite">${results} ${d.total===1?'job':'jobs'}</span>
    ${d.top.length ? `<button class="blackbtn" id="top5" title="${sendNow ? 'Fill in and send these applications' : 'Prepare these jobs in the queue'}">${sendNow ? 'Apply to' : 'Queue'} top ${d.top.length}</button>` : ''}`;
  const verified = d.rows.filter(j=>j.freshness.live).length;
  $('#freshState').textContent = !navigator.onLine ? 'Offline' : `${verified} verified open`;
  $('#refreshJobs').disabled = d.indexBusy || !navigator.onLine;
  const roles = !f.query && !s.keywords.length ? ownRoles(S.user) : [];
  $('#countryScope').innerHTML = !f.query && s.keywords.length ? `Saved search: ${esc(s.keywords.join(', '))} · ${tabButton('preferences','Edit','ghost')}` :
    !roles.length ? '' : f.everything ? `Showing every role · ${button('browseAll',`Show jobs for ${esc(roles[0])}`,'ghost','mine')}` :
    `Recommended for <strong>${esc(roles.join(', '))}</strong> · ${button('browseAll','Show all jobs','ghost','all')}`;
  let empty = 'No results in this batch. Try Search more employers, a different title or a wider location.';
  if (f.view === 'direct') empty = 'No 1-click jobs for this search yet. Try a broader title, another date range or All countries.';
  if (f.view === 'foryou' || f.min) empty = 'No matching titles. Set your current role in Profile or add résumé target titles.';
  if (!navigator.onLine) empty = 'Reconnect to search. Your saved applications are still in Queue.';
  $('#feedList').innerHTML = d.total ? `<div class="jlist">${d.rows.slice(0,shown).map(indexRow).join('')}</div>` :
    d.indexBusy ? `<div class="skeleton" role="status" aria-label="Searching recent postings">${'<div class="sk-row"><b></b><span><i></i><i></i></span></div>'.repeat(6)}</div>` :
    `<div class="card empty"><div class="big">${ICON.search}</div><p>${empty}</p></div>`;
  if (d.total) Fits.fill(d.rows);
  $('#leftpill').innerHTML = `${button('add','＋ Add by link')} ${tabButton('queue','View queue')}`;
  const queue = DeviceQueue.counts(S.user);
  $('#fside').innerHTML = `<div class="sbox plain"><div class="shead">On this device</div>
    <div class="srow"><strong class="sname">${queue.all.length} in queue</strong>${tabButton('queue','View')}</div>
    <p class="muted">${queue.need ? `${queue.need} waiting for your next step.` : S.user.oneClick ? `1-click apply is on. ${DeviceQueue.sentToday(S.user)} of ${s.dailyCap} sent today.` : `Jobs are prepared while this tab is ${Extension.connected() ? 'open' : 'visible'}. Nothing is sent until you press Apply.`}</p></div>
    <div class="sbox plain"><div class="shead">Application details ${tabButton('profile','Edit','ghost')}</div>
      ${esc(fullName(S.user))}<p class="muted">${S.user.resumes.length ? `${S.user.resumes.length} résumé${S.user.resumes.length===1?'':'s'} on this device` : 'Add a résumé to reuse your details across jobs.'}</p>
      ${tabButton('resumes',S.user.resumes.length?'Manage résumés':'Add résumé')}</div>
    <div class="sbox plain"><div class="shead">Saved searches ${tabButton('preferences','Edit','ghost')}</div>
    <div class="row">${s.keywords.map(term=>`<button class="pillbtn" data-saved-query="${esc(term)}">${esc(term)}</button>`).join('') || '<small class="muted">Save a keyword search to use it again.</small>'}</div></div>`;
}
/** A multi-select menu: search (for long lists), options with counts, and a Clear all / Done footer. */
function multiMenu(id, d) {
  const f = S.feed;
  const row = (value, label, n, checked) => `<label class="mrow" data-name="${esc(String(label).toLowerCase())}"><input type="checkbox" data-multi="${id}" value="${esc(value)}" ${checked ? "checked" : ""}><span class="mbox"></span><span class="mlabel">${esc(label)}</span>${n != null ? `<span class="mcount">${n}</span>` : ""}</label>`;
  const foot = (n) => `<div class="mfoot"><button class="mclear" data-clear="${id}" ${n ? "" : "disabled"}>Clear all${n ? ` (${n})` : ""}</button><button class="blackbtn sm" data-done>Done</button></div>`;
  if (id === "companies") {
    return `<div class="mhead">Companies</div><input class="msearch" data-search="companies" placeholder="Search ${d.companies.length} companies…"><div class="mlist">${d.companies.map((c) => row(c.name.toLowerCase(), c.name, c.n, f.companies.includes(c.name.toLowerCase()))).join("") || `<div class="muted" style="padding:8px">No companies yet</div>`}</div>${foot(f.companies.length)}`;
  }
  if (id === "emp") {
    return `<div class="mhead">Employment type</div><div class="mlist">${EMP.map(([k, l]) => row(k, l, null, f.emp.includes(k))).join("")}</div>${foot(f.emp.length)}`;
  }
  // exclude: the person's own words (saved to preferences)
  return `<div class="mhead">Hide jobs whose title, company or location contains</div>
    <div class="mwords">${f.exclude.map((w) => `<span class="tchip"><span>${esc(w)}</span><button data-rmw="${esc(w)}" aria-label="Remove ${esc(w)}">×</button></span>`).join("") || `<span class="muted" style="font-size:12.5px">No words yet</span>`}</div>
    <div class="row" style="gap:6px;flex-wrap:nowrap"><input class="msearch" data-wordin placeholder="Type a word, press Enter (e.g. senior)"><button class="blackbtn sm" data-addw>Add</button></div>${foot(f.exclude.length)}`;
}
