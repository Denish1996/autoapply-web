// One posting as it is shown in Jobs, Matches and the tracker, and the things that can be done
// with it. Reading a posting is anonymous: no profile data is sent to fetch it.
const EMP = [['fulltime','Full-time'],['parttime','Part-time'],['contract','Contract or temporary'],['internship','Internship']];
const STYLES = [['remote','Remote'],['hybrid','Hybrid'],['onsite','On-site']];
const styleName = key => STYLES.find(([id]) => id === key)?.[1] || '';
const typeName = key => EMP.find(([id]) => id === key)?.[1] || '';
const SOURCES = {jobbankca:'Job Bank',workday:'Workday',phenom:'Employer site',greenhouse:'Greenhouse',ashby:'Ashby',lever:'Lever',recruitee:'Recruitee',manatal:'Manatal'};
const postedText = job => job.freshness?.estimated ? job.freshness.label : job.postedAt ? `Posted ${ago(new Date(job.postedAt).getTime())}` : 'Date not stated';
const placeText = (job, max = 90) => job.location.length > max ? `${job.location.slice(0,max - 2)}…` : job.location;
/** Place and work arrangement in one line, without saying Remote twice. */
const whereText = (job, max) => {
  const style = styleName(job.workplace);
  return [placeText(job,max),job.location.toLowerCase().includes(style.toLowerCase()) ? '' : style].filter(Boolean).join(' · ');
};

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
  const text = job => texts.get(id(job)) || '';
  const of = job => {
    const description = text(job);
    return description && comparable(S.user) ? JobKeywords.compare(S.user,{...job,description}) : null;
  };
  const allowed = () => ['jobs','matches','home'].includes(S.tab) && !document.hidden && navigator.onLine && !navigator.connection?.saveData && navigator.connection?.type !== 'cellular';
  async function work(done) {
    while (rows.length && allowed()) {
      const job = rows.shift();
      if (tried.has(id(job))) continue;
      tried.add(id(job));
      const detail = await ApplicationKit.glance(job,AbortSignal.timeout(9000)).catch(() => ({}));
      if (!detail.description) continue;
      note(job,detail.description);
      done?.(job);
    }
  }
  /** Reads on in the background, two at a time, for what is on the first screens. */
  function fill(list, done) {
    if (!S.user || !comparable(S.user) || !allowed()) return;
    rows = list.slice(0,24).filter(job => !tried.has(id(job)));
    while (busy < 2 && rows.length) {
      busy++;
      work(done).catch(() => {}).finally(() => { busy--; });
      if (rows.length < 2) break;
    }
  }
  return {note,text,of,fill,comparable};
})();

/** The saved job for a posting, if there is one. */
const trackedOf = job => {
  const id = JobSearch.identity(job);
  return S.user.jobs.find(item => JobSearch.identity(item) === id) || null;
};
/** What the applicant's own years make of the levels. */
function ownLevels(person) {
  if (person.search.levels?.length) return person.search.levels;
  const years = person.profile.yearsExperience;
  return years == null ? [] : [JobFacts.levelFor(years)];
}
const wordName = word => /^[a-z][a-z /&’'-]+$/.test(word) ? word[0].toUpperCase() + word.slice(1) : word;

const JobView = (() => {
  const views = new WeakMap();
  const act = (name, icon, label, on = false) => `<button type="button" class="icon-btn ${on ? 'on' : ''}" data-jv="${name}" title="${label}" aria-label="${label}" ${['save','up','down'].includes(name) ? `aria-pressed="${on}"` : ''}>${icon}</button>`;
  /** The one main button, by what can happen to this job now. */
  function mainButton(job, saved) {
    if (saved && !['saved','skipped'].includes(saved.state)) {
      const name = saved.state === 'submitted' ? 'View application' : DeviceQueue.work.has(saved.state) ? 'In progress' : nextStep(saved);
      return `<button type="button" class="btn ${DeviceQueue.waiting.has(saved.state) ? 'primary' : 'soft'}" data-jv="open">${esc(name)}</button>`;
    }
    const pilot = ApplicationKit.oneClick(job);
    return `<span class="split"><button type="button" class="btn primary" data-jv="apply" title="${pilot ? 'AutoApply fills in and sends this application' : 'Prepare this application for the employer’s own page'}">${pilot ? `${ICON.pilot}Autopilot` : 'Apply'}</button>
      <button type="button" class="btn primary caret" data-jv="ways" aria-label="Other ways to apply" aria-haspopup="menu">${ICON.down}</button></span>`;
  }
  function head(view) {
    const {job} = view;
    const saved = trackedOf(job);
    const taste = S.user.taste || {}, id = JobSearch.identity(job);
    const liked = taste.up?.some(item => item.id === id), disliked = taste.down?.some(item => item.id === id);
    const kinds = JobFacts.categories(job.title).slice(0,1).map(JobFacts.categoryName);
    const open = job.freshness?.live ? '<span class="good">Confirmed open today</span>' : job.indexedAt ? `Seen open ${ago(job.indexedAt)}` : '';
    const paid = job.pay || view.facts?.pay;
    return `<header>
      <div class="jv-top">${view.back ? `<button type="button" class="icon-btn line only-phone" data-jv="back" aria-label="Back to the list">${ICON.left}</button>` : ''}${logoOf(job,'lg')}
        <div class="who"><b>${esc(job.company)}</b><small>${esc([kinds[0],SOURCES[job.catalog]].filter(Boolean).join(' · '))}</small></div>
        <div class="jv-acts">${act('more',ICON.more,'More')}${act('up',ICON.thumbUp,'More like this',liked)}${act('down',ICON.thumbDown,'Fewer like this',disliked)}
          ${act('save',saved ? ICON.bookmarked : ICON.bookmark,saved ? 'In your tracker' : 'Save for later',!!saved)}${mainButton(job,saved)}</div></div>
      <h1>${esc(job.title)}</h1>
      <p class="muted">${[esc(postedText(job)),open].filter(Boolean).join(' · ')}${saved?.state === 'submitted' ? ` · <span class="chip good">Applied ${esc(displayDate(saved.submittedAt))}</span>` : ''}</p>
      <div class="chips">${job.employment ? `<span class="chip">${esc(typeName(job.employment))}</span>` : ''}<span class="chip" title="${esc(job.location)}">${ICON.pin}${esc(placeText(job))}</span>
        ${paid ? `<span class="chip">${ICON.money}${esc(JobFacts.payText(paid))}</span>` : ''}${job.workplace ? `<span class="chip">${ICON.laptop}${styleName(job.workplace)}</span>` : ''}
        ${ApplicationKit.oneClick(job) ? `<span class="chip accent" title="AutoApply can fill in and send this application">${ICON.bolt}1-click</span>` : ''}</div>
      ${view.why ? `<div class="why">${view.why.map(text => `<span class="chip accent">${ICON.check}${esc(text)}</span>`).join('')}</div>` : ''}</header>`;
  }
  const docCards = saved => {
    const cv = saved?.cv && !saved.cv.off, letter = !!saved?.letterOverride;
    return `<div class="doc-cards"><div class="doc-card"><button type="button" data-jv="resume"><span class="sheet">${ICON.resumes}</span><span><b>${cv ? 'Résumé for this job' : 'New résumé'}</b><small>${cv ? `${saved.cv.total ? `${saved.cv.covered} of ${saved.cv.total} keywords` : 'Made'}` : 'From your profile'}</small></span><span class="plus">${cv ? ICON.next : ICON.plus}</span></button>
        <button type="button" class="more" data-jv="resumes" aria-label="Choose a résumé" aria-haspopup="menu">${ICON.down}</button></div>
      <div class="doc-card letter"><button type="button" data-jv="letter"><span class="sheet">${ICON.letter}</span><span><b>${letter ? 'Your cover letter' : 'New cover letter'}</b><small>${letter ? 'Saved for this job' : 'Written for this job'}</small></span><span class="plus">${letter ? ICON.next : ICON.plus}</span></button>
        <button type="button" class="more" data-jv="letters" aria-label="Cover letter choices" aria-haspopup="menu">${ICON.down}</button></div></div>`;
  };
  function referRow(job) {
    const known = People.at(job.company).length;
    return `<div class="refer-row">${ICON.people}<span><b>${known ? `You know ${plural(known,'person','people')} at ${esc(job.company)}` : `See who you know at ${esc(job.company)}`}</b><small>${known ? 'Ask for a referral before you apply.' : 'Someone there may be able to refer you.'}</small></span>
      <button type="button" class="btn sm" data-jv="refer">Get referred</button></div>`;
  }
  const bullets = (title, list) => list.length ? `<h3>${title}</h3><ul>${list.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : '';
  function about(view) {
    if (view.loading) return `<div class="skeleton" role="status" aria-label="Loading the posting">${'<div class="sk"></div><div class="sk"></div><div class="sk w"></div><div class="sk s"></div>'.repeat(3)}</div>`;
    if (!view.description) return `<p class="muted">The full text isn’t available here. <a href="${esc(view.job.url)}" target="_blank" rel="noopener noreferrer">Read it on the original posting</a>.</p>`;
    const {summary} = view.facts;
    const brief = !summary.thin;
    const full = view.mode === 'full' || !brief;
    return `<div class="jv-head2"><h2>About the job</h2>${brief ? `<div class="seg" role="group" aria-label="Length"><button type="button" class="${full ? '' : 'on'}" data-jv="brief">Summary</button><button type="button" class="${full ? 'on' : ''}" data-jv="full">Full posting</button></div>` : ''}</div>
      ${full ? `<div class="posting-text">${esc(view.description.replace(/\*{2,}|_{3,}/g,''))}</div>` :
        `<div class="brief">${bullets('Requirements',summary.must)}${bullets('Responsibilities',summary.duties)}${bullets('Desired qualifications',summary.nice)}</div>`}`;
  }
  const perks = list => list.length ? `<section class="jv-part"><h2>Benefits</h2><ul class="perks" style="margin-top:12px">${list.map(name => `<li>${ICON.check}<span>${esc(name)}</span></li>`).join('')}</ul></section>` : '';
  /** "Requirements at a glance", each with a tick when the profile meets it. */
  function glance(view) {
    const {facts,job} = view, person = S.user, profile = person.profile;
    const levels = facts.years ? [JobFacts.levelFor(facts.years.min)] : JobFacts.levels(job.title);
    const mine = ownLevels(person), years = profile.yearsExperience;
    const enough = facts.years && years != null ? years >= facts.years.min : mine.length ? levels.some(key => mine.includes(key)) : null;
    const span = facts.years ? facts.years.min < 1 ? ' · no experience needed' : ` · ${facts.years.min}${facts.years.max ? `–${facts.years.max}` : '+'} years` : '';
    const study = Math.max(JobFacts.schooling(profile.education?.degree),...(profile.history?.schools || []).map(school => JobFacts.schooling(school.degree)));
    const needs = profile.screening?.sponsorship === 'yes';
    const row = (name, value, ok, hint = '') => `<div><dt>${name}</dt><dd class="${ok === false ? 'no' : ''}" ${hint ? `title="${esc(hint)}"` : ''}>${value}${ok == null ? '' : ok ? ICON.checked : ICON.alert}</dd></div>`;
    return `<section><h3>Requirements at a glance</h3><dl>
      ${row('Experience level',esc(levels.map(JobFacts.levelName).join(' or ') + span),enough,enough === false ? 'More than your profile says' : '')}
      ${facts.education ? row('Education',esc(`${facts.education.label}${facts.education.flexible ? ' or equivalent' : ''}`),study ? study >= facts.education.rank || facts.education.flexible : null) : ''}
      ${facts.sponsorship ? row('Work authorization',facts.sponsorship === 'no' ? 'No visa sponsorship' : 'Visa sponsorship offered',needs ? facts.sponsorship === 'yes' : null) : ''}
      ${facts.clearance ? row('Security clearance','Asked for',null) : ''}
      ${facts.deadline ? row('Apply by',esc(new Date(facts.deadline).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})),facts.deadline > Date.now() - 86400000 ? null : false) : ''}</dl></section>`;
  }
  function words(view) {
    const person = S.user;
    if (!Fits.comparable(person)) return `<section class="fit-card"><p>${ICON.target}<span>Add your résumé to see how well it fits this job.</span></p>${tabButton('documents','Add résumé','primary wide')}</section>`;
    const found = JobKeywords.compare(person,{...view.job,description:view.description});
    if (!found) return '';
    const have = found.list.filter(word => word.have), missing = found.list.filter(word => !word.have);
    const share = Math.round(have.length / found.list.length * 100);
    return `<section><h3>Skills</h3><div class="chips">${found.list.slice(0,14).map(word => `<span class="kw-chip ${word.have ? 'have' : ''}">${word.have ? ICON.check : ''}${esc(wordName(word.name))}</span>`).join('')}</div></section>
      <section><h3>Improve your résumé</h3><div class="fit-card"><p>${ICON.target}<span><b>${have.length} of ${found.list.length} keywords</b> found on your résumé.${share >= 70 ? ' A strong match.' : ' Put the ones you have first.'}</span></p>
        <button type="button" class="btn primary sm wide" data-jv="resume">Tailor my résumé</button></div>
        ${missing.length ? `<p class="fine" style="margin:12px 0 8px">Press what you do have. It is added to your profile.</p><div class="chips">${missing.slice(0,8).map(word => `<button type="button" class="kw-chip" data-do="haveSkill" data-word="${esc(word.name)}" data-kind="${esc(word.kind)}">＋ ${esc(wordName(word.name))}</button>`).join('')}</div>` : ''}</section>`;
  }
  function past(view) {
    const {job} = view;
    const rows = [['Posted',job.freshness?.estimated ? job.freshness.label : job.postedAt ? displayDate(job.postedAt) : ''],['Checked',job.freshness?.live ? 'Today, still open' : job.indexedAt ? displayDate(job.indexedAt) : ''],['Found on',SOURCES[job.catalog] || '']].filter(([,value]) => value);
    return rows.length ? `<section><h3>History</h3><dl>${rows.map(([name,value]) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>` : '';
  }
  function company(view) {
    const {job,facts} = view, domain = JobFacts.domain(job);
    const find = `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(job.company)}`;
    return `<section class="jv-part"><div class="jv-head2"><h2>About the company</h2><span class="row" style="gap:4px">${domain ? `<a class="btn sm ghost" href="https://${esc(domain)}" target="_blank" rel="noopener noreferrer">${esc(domain)} ${ICON.ext}</a>` : ''}
        <a class="btn sm ghost" href="${esc(find)}" target="_blank" rel="noopener noreferrer">LinkedIn ${ICON.ext}</a></span></div>
      <div class="row" style="align-items:flex-start;flex-wrap:nowrap">${logoOf(job)}<div><b>${esc(job.company)}</b><p class="muted">${esc(facts?.summary.about || 'The posting doesn’t describe the employer.')}</p>
        ${view.host === 'jobs' ? `<button type="button" class="link" data-jv="same">More jobs at ${esc(job.company)}</button>` : ''}</div></div></section>`;
  }
  function others(view) {
    view.near = view.similar().slice(0,3);
    return view.near.length ? `<section class="jv-part"><div class="jv-head2"><h2>Recommended jobs for you</h2>${view.host === 'matches' ? tabButton('jobs','See more jobs') : ''}</div>
      <div class="mini-jobs">${view.near.map((job,i) => `<button type="button" class="mini-job" data-jv="near" data-near="${i}">${logoOf(job,'sm')}<b>${esc(job.title)}</b><small>${esc(job.company)}</small><small>${esc(whereText(job,42))}</small><small>${esc(postedText(job))}</small></button>`).join('')}</div></section>` : '';
  }
  function draw(root) {
    const view = views.get(root);
    if (!view) return;
    const ready = !view.loading && view.description;
    view.mark = mark(view.job);
    root.innerHTML = `<article class="jobview">${head(view)}
      <div class="jv-grid"><div>${docCards(trackedOf(view.job))}${referRow(view.job)}<section class="jv-about">${about(view)}</section>${ready ? perks(view.facts.benefits) : ''}</div>
        <aside class="jv-rail" aria-label="How it fits you">${ready ? glance(view) + words(view) : view.loading ? '<div class="skeleton"><div class="sk s"></div><div class="sk"></div><div class="sk w"></div><div class="sk b"></div></div>' : ''}${past(view)}</aside></div>
      ${view.loading ? '' : company(view) + others(view)}</article>`;
    updateOnlineControls();
  }
  /** Shows a posting in root. similar: other rows to suggest. why: reasons it was matched. */
  async function show(root, job, {similar = () => [], why = null, back = false, host = S.tab, pick = null, moved = null} = {}) {
    views.get(root)?.controller.abort();
    const controller = new AbortController();
    const known = Fits.text(job) || trackedOf(job)?.description || '';
    const view = {job,similar,why,back,host,pick,moved,controller,mode:'brief',loading:!known,description:known,facts:known ? JobFacts.read(job,known) : null};
    views.set(root,view);
    if (!root.wired) wire(root);
    draw(root);
    root.scrollTop = 0;
    if (known) return;
    const detail = await ApplicationKit.describe(job,controller.signal).catch(() => ({}));
    if (controller.signal.aborted || views.get(root) !== view || !root.isConnected) return;
    Fits.note(job,detail.description);
    view.loading = false;
    view.description = detail.description || '';
    view.facts = JobFacts.read(job,view.description);
    draw(root);
    view.moved?.();
  }
  /** What of the profile shows on this page. */
  function mark(job) {
    const saved = trackedOf(job), id = JobSearch.identity(job), {up = [],down = []} = S.user.taste || {};
    return JSON.stringify([saved?.state,saved?.cv?.at,saved?.cv?.off,!!saved?.letterOverride,saved?.needs?.length,up.some(item => item.id === id),down.some(item => item.id === id),S.user.settingsRevision,Extension.connected(),People.at(job.company).length]);
  }
  /** Draws again after something about the job or the profile changed. */
  function refresh(root, quiet = false) {
    const view = root && views.get(root);
    if (!view || quiet && view.mark === mark(view.job)) return;
    const top = root.scrollTop;
    draw(root);
    root.scrollTop = top;
  }
  /** Nothing is shown any more, and nothing is still loading for it. */
  function clear(root) {
    views.get(root)?.controller.abort();
    views.delete(root);
    root.replaceChildren();
  }
  const ways = (job, pilot) => `${pilot ? `<button type="button" class="mi" data-way="apply">${ICON.pilot}<span>Autopilot<br><small class="muted">Fills it in and sends it</small></span></button>` : ''}
    <button type="button" class="mi" data-way="queue">${ICON.eye}<span>Prepare it, I send it<br><small class="muted">Nothing goes out without you</small></span></button>
    <a class="mi" data-way="site" href="${esc(ApplicationKit.employerUrl(job) || job.url)}" target="_blank" rel="noopener noreferrer">${ICON.ext}<span>Apply on the employer’s site</span></a>
    <button type="button" class="mi" data-way="done">${ICON.check}<span>I already applied</span></button>`;
  async function handle(root, event) {
    const target = event.target.closest('[data-jv]');
    const view = views.get(root);
    if (!target || !view) return;
    const {job} = view, owner = S.userId, name = target.dataset.jv;
    switch (name) {
      case 'back': return closeDetail();
      case 'brief': case 'full':
        view.mode = name;
        return refresh(root);
      case 'near': return view.pick?.(view.near[Number(target.dataset.near)]);
      case 'same': return Jobs.company(job.company);
      case 'refer': return People.ask(job);
      case 'open': return openJob(trackedOf(job).id);
      case 'save': return toggleSaved(job);
      case 'up': case 'down': {
        await judge(job,name);
        if (name === 'down') view.moved?.('down');
        return;
      }
      case 'apply': target.disabled = true;
        try { await pickJob(job,'apply',owner); }
        finally { target.disabled = false; }
        return view.moved?.('apply');
      case 'ways': return Pop.open(target,ways(job,ApplicationKit.oneClick(job)),{role:'menu',click:async clicked => {
        const way = clicked.target.closest('[data-way]')?.dataset.way;
        if (!way) return;
        Pop.close();
        if (way === 'site') return openedOutside(job);
        await (way === 'done' ? alreadyApplied(job) : pickJob(job,way,owner)).catch(fail);
        view.moved?.(way);
      }});
      case 'resume': return JobDocs.resume(job,view.description);
      case 'letter': return JobDocs.letter(job,view.description);
      case 'resumes': return JobDocs.choices(target,job,view.description);
      case 'letters': return Pop.open(target,`<button type="button" class="mi" data-letter="new">${ICON.spark}<span>Write it for this job</span></button><button type="button" class="mi" data-letter="blank">${ICON.pencil}<span>Start blank</span></button>`,{role:'menu',click:clicked => {
        const kind = clicked.target.closest('[data-letter]')?.dataset.letter;
        if (!kind) return;
        Pop.close();
        JobDocs.letter(job,view.description,kind === 'blank').catch(fail);
      }});
      case 'more': return Pop.open(target,`<a class="mi" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">${ICON.ext}<span>Original posting</span></a>
        <button type="button" class="mi" data-more="copy">${ICON.share}<span>Copy link</span></button>
        <button type="button" class="mi" data-more="hide">${ICON.eyeOff}<span>Hide this job</span></button>
        <button type="button" class="mi" data-more="company">${ICON.building}<span>Hide all from ${esc(job.company.slice(0,40))}</span></button>`,{role:'menu',click:async clicked => {
        const what = clicked.target.closest('[data-more]')?.dataset.more;
        if (!what) return;
        Pop.close();
        if (what === 'copy') return copyText(job.url,'Link copied.');
        if (what === 'hide') await pickJob(job,'hide',owner).catch(fail);
        else await hideCompany(job.company).catch(fail);
        view.moved?.('hide');
      }});
    }
  }
  function wire(root) {
    root.wired = true;
    root.addEventListener('click',event => { handle(root,event).catch(fail); });
  }
  return {show,refresh,clear};
})();

// ---- what can be done with a posting ----
async function toggleSaved(job) {
  const saved = trackedOf(job);
  if (!saved) {
    await DeviceQueue.save(job,{description:Fits.text(job)});
    return toast('Saved. Find it in Tracker.');
  }
  if (saved.state !== 'saved') return openJob(saved.id);
  await DeviceQueue.remove(saved.id);
  toast('Removed from your tracker.');
}
/** Thumbs: more or fewer like this in Matches. */
async function judge(job, way) {
  const id = JobSearch.identity(job);
  const entry = {id,title:job.title.slice(0,160),company:job.company.slice(0,120),at:Date.now()};
  await Desk.change(S.userId,person => {
    const taste = person.taste = {up:[],down:[],...person.taste};
    const had = taste[way].some(item => item.id === id);
    for (const key of ['up','down']) taste[key] = taste[key].filter(item => item.id !== id);
    if (!had) taste[way] = [...taste[way],entry].slice(-200);
  });
}
async function hideCompany(name) {
  await Desk.change(S.userId,person => { person.search.skipCompanies = [...new Set([...person.search.skipCompanies,name])].slice(-200); });
  toast(`No more jobs from ${name}. Undo it in Job preferences.`);
}
async function alreadyApplied(job) {
  const id = await DeviceQueue.save(job,{description:Fits.text(job)});
  await DeviceQueue.edit(id,item => {
    if (item.state === 'submitted') return;
    Object.assign(item,{state:'submitted',submittedAt:Date.now(),stage:'applied',approval:null,parked:null,note:'Recorded by you.'});
  });
  toast('Recorded as applied.');
}
/** The employer's page was opened from here, so the tracker asks how it went. */
async function openedOutside(job) {
  const id = await DeviceQueue.save(job,{description:Fits.text(job)});
  await DeviceQueue.edit(id,item => {
    if (!['saved','ready','details'].includes(item.state)) return;
    Object.assign(item,{state:'opened',openedAt:Date.now(),note:'Employer page opened. Come back to record the result.'});
  });
}
/** One go-ahead covers every later press on Apply. It can be changed under Autopilot. */
async function oneClickOn(owner, jobs) {
  const person = S.user;
  // The employer's own page needs its own go-ahead: AutoApply presses Submit there.
  const pages = Extension.connected() && jobs.some(job => !ApplicationKit.direct(job) && Extension.covers(job));
  const settled = person.oneClick === false || person.oneClick === true && (!pages || person.autoSubmit !== undefined);
  if (settled) return person.oneClick;
  const again = person.oneClick === true;
  const onPages = 'The form opens in a background tab. If the employer needs an account, AutoApply creates one or signs in with your application email and saved employer password.';
  const on = await modal({title:again ? 'Submit on employers’ own pages too?' : 'Turn on Autopilot?',icon:ICON.bolt,
    body:`<p>AutoApply fills in the form from your profile, résumé and saved answers, writes a cover letter for that job, and sends it as soon as you press the button. ${pages ? `${onPages} ` : ''}If a question needs you, it asks before sending.</p><p>Questions like “Why do you want this job?” are answered with text from that job’s cover letter. At most ${person.search.dailyCap} applications go out per day.</p>`,
    ok:'Turn on and apply',cancel:again ? 'Fill in only' : 'Let me review each one'});
  if (owner !== S.userId) throw new Error('Profile changed. Check the selected person.');
  await Desk.change(owner,saved => {
    if (again) saved.autoSubmit = on;
    else saved.oneClick = on;
    if (on && pages && saved.autoSubmit === undefined) saved.autoSubmit = true;
  });
  return again || on;
}
/** Before an employer's own form is opened by hand: the extension can fill it in. Shown to
    people who can add it, until they say no. */
async function offerExtension(job) {
  if (Extension.connected() || !extensionOffered() || matchMedia('(pointer:coarse)').matches || store.get(Desk.pref('no-extension-tip'))) return true;
  return new Promise(resolve => {
    let go = false;
    const box = dialog(`<div class="badge-ico">${ICON.plug}</div><h2 id="modalTitle">Autofill your application</h2><div class="body"><p>Add the AutoApply extension before you apply.</p></div>
      <ul class="perks" style="grid-template-columns:1fr;margin:16px 0;text-align:left"><li>${ICON.check}<span>Fills in ${esc(job.company)}’s form from your profile</span></li><li>${ICON.check}<span>Attaches the right résumé and cover letter</span></li><li>${ICON.check}<span>Tracks the application by itself</span></li></ul>
      <label class="check" style="justify-content:center"><input type="checkbox" id="noTip"><span>Don’t show this again</span></label>
      <div class="row foot"><button type="button" class="btn primary" data-go="add">Add extension</button><button type="button" class="btn ghost" data-go="skip">Apply without extension</button></div>`,
      {cls:'center',closed:() => resolve(go)});
    box.onclick = event => {
      const pick = event.target.closest('[data-go]')?.dataset.go;
      if (!pick) return;
      if ($('#noTip',box).checked) store.set(Desk.pref('no-extension-tip'),'yes');
      go = pick === 'skip';
      box.shut();
      if (pick === 'add') Extension.listing ? window.open(Extension.listing,'_blank','noopener') : visit('extension');
    };
  });
}
/** Shared by the list, the matches and one posting. */
async function pickJob(job, pick, owner) {
  if (owner !== S.userId) return false;
  if (pick === 'hide') {
    await Desk.change(owner,person => {
      person.hidden = [...new Set([...person.hidden, JobSearch.identity(job)])].slice(-1000);
    });
    toast('Hidden. Bring it back in Job preferences.');
    return true;
  }
  const pilot = ApplicationKit.oneClick(job);
  if (pick === 'apply' && !pilot && !await offerExtension(job)) return false;
  const auto = pick === 'apply' && pilot && await oneClickOn(owner,[job]);
  const id = await DeviceQueue.add([job],{auto});
  if (id && auto) {
    S.awaiting = id;
    offerQuestions(S.user);
    return true;
  }
  if (id) openJob(id);
  return false;
}
/** Applies to several listed jobs at once, or prepares them for review. */
async function applyTop(rows, owner) {
  const auto = rows.some(job => ApplicationKit.oneClick(job)) && await oneClickOn(owner,rows);
  await DeviceQueue.add(rows,{auto});
}

// ---- résumé and letter for one posting ----
const JobDocs = (() => {
  /** The job has to be kept before something can be made for it. Nothing is sent. */
  async function keep(job, description) {
    const id = await DeviceQueue.save(job,{description:description || Fits.text(job)});
    if (!id) throw new Error('Could not save this job.');
    return id;
  }
  async function resume(job, description) {
    const person = S.user;
    if (!person.resumes.length && !person.profile.history?.at) return visit('documents');
    if (WorkHistory.pending(person) || !person.profile.history?.at) {
      if (await modal({title:'Check your work history first',body:'AutoApply builds each résumé from it, word for word. Look over what it read from your file once.',ok:'Check it now',cancel:'Later',icon:ICON.resumes})) visit('history');
      return;
    }
    const id = await keep(job,description);
    const made = byId(id)?.cv ? true : await DeviceQueue.described(id);
    if (!made) toast('The posting says too little to make a résumé for it. Paste the job description to go on.',true);
    openJob(id);
    if (!made) actions.description(id);
  }
  async function letter(job, description, blank = false) {
    const id = await keep(job,description);
    if (blank && !byId(id).letterOverride) S.blankLetter = id;
    openJob(id);
    const panel = $('.letter-panel');
    if (!panel) return;
    panel.open = true;
    panel.scrollIntoView({block:'start'});
    $('.cover-draft')?.focus({preventScroll:true});
  }
  function choices(anchor, job, description) {
    const files = S.user.resumes;
    const chosen = trackedOf(job)?.resumeId;
    Pop.open(anchor,`<button type="button" class="mi" data-cv-pick="new">${ICON.spark}<span>Make one for this job</span></button>${files.length ? '<div class="pop-head">Send my own file</div>' : ''}
      ${files.map(file => `<button type="button" class="mi" data-cv-pick="${esc(file.id)}">${ICON.resumes}<span>${esc(file.name)}</span>${file.id === chosen ? ICON.check : ''}</button>`).join('')}
      <div class="pop-line"></div><button type="button" class="mi" data-tab="documents">${ICON.upload}<span>Add a résumé</span></button>`,{role:'menu',click:async event => {
      const pick = event.target.closest('[data-cv-pick]')?.dataset.cvPick;
      if (event.target.closest('[data-tab]')) Pop.close();
      if (!pick) return;
      Pop.close();
      if (pick === 'new') return resume(job,description).catch(fail);
      const id = await keep(job,description);
      await DeviceQueue.edit(id,item => {
        item.resumeId = pick;
        if (item.cv) item.cv.off = true;
      });
      toast('This résumé goes with the application.');
    }});
  }
  return {resume,letter,choices};
})();
