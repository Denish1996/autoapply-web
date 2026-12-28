// Autopilot: what runs now, what waits for the applicant, and how much AutoApply may do by itself.
// Nothing here runs on a server. Work goes on while AutoApply is open in this browser.
const quickMail = () => {
  const email = S.user.profile.email || '';
  const domain = email.split('@')[1]?.toLowerCase();
  // Gmail can open straight at the newest verification messages for this address.
  const gmail = `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#search/${encodeURIComponent('newer_than:1h (verify OR verification OR confirm OR code OR activate)')}`;
  const provider = { 'gmail.com':gmail, 'googlemail.com':gmail,
    'outlook.com':'https://outlook.live.com/mail/', 'hotmail.com':'https://outlook.live.com/mail/',
    'live.com':'https://outlook.live.com/mail/', 'icloud.com':'https://www.icloud.com/mail/',
    'yahoo.com':'https://mail.yahoo.com/', 'proton.me':'https://mail.proton.me/', 'protonmail.com':'https://mail.proton.me/' };
  const link = Object.hasOwn(provider,domain) ? provider[domain] : '';
  return `<div class="row">${email ? `<b style="min-width:0;overflow-wrap:anywhere">${esc(email)}</b>` : tabButton('personal','Set contact email')}
    ${link ? `<a target="_blank" rel="noreferrer noopener" class="btn sm primary online-only" href="${esc(link)}">${link === gmail ? 'Open newest verification email' : 'Open inbox'} ${ICON.ext}</a>` : ''}</div>`;
};
const verifyHint = 'Request a fresh code or link on the employer’s site only when your inbox is open. Use the newest email there. If it expires or you went offline, choose Resend on that site. Never paste a code here.';

/** One application as a line: what it is, where it stands and the next step. */
function taskRow(item) {
  const waiting = DeviceQueue.waiting.has(item.state);
  let main = button('open',esc(nextStep(item)),waiting && !item.capped ? 'primary' : '',item.id);
  if (item.parked && Extension.connected()) main = button('showTab','Show tab','primary',item.id);
  else if (item.state === 'ready' && item.refused && Extension.covers(item)) main = button('open','Details','',item.id);
  else if (canApplyNow(item)) main = button('applyNow',`${ICON.pilot} Apply`,'primary',item.id);
  const note = Extension.status(item.id) || (item.state === 'tailored' && item.cv?.total ? `Résumé made for this job. ${item.cv.covered} of ${item.cv.total} keywords.` : item.note);
  return `<article class="task">${logoOf(item)}<div class="what"><button type="button" data-do="open" data-job="${esc(item.id)}">${esc(item.title)}</button><small>${esc([item.company,item.location.slice(0,60)].filter(Boolean).join(' · '))}</small>${note ? `<small>${esc(note)}</small>` : ''}</div>
    <div class="acts">${main}${['approved','sending'].includes(item.state) ? '' : `<button type="button" class="icon-btn" data-do="remove" data-job="${esc(item.id)}" title="Remove" aria-label="Remove ${esc(item.title)}">${ICON.x}</button>`}</div></article>`;
}

const Autopilot = (() => {
  let adding = false;
  /** Off unless switched on. Only 1-click jobs that are confirmed open, match the applicant's
      titles and preferences, and fit in today's limit. */
  function choose(rows, person) {
    const today = new Date().toDateString();
    const waiting = person.jobs.filter(job => job.auto && ['queued','preparing','sending'].includes(job.state)).length;
    const added = person.jobs.filter(job => job.pilot && new Date(job.pilot).toDateString() === today).length;
    const room = Math.min(person.search.dailyCap - added,person.search.dailyCap - DeviceQueue.sentToday(person) - waiting);
    const known = new Set([...person.jobs.map(job => JobSearch.identity(job)),...person.hidden]);
    const fits = rows.filter(job => job.freshness.live && !job.freshness.changed && job.score != null && job.score >= Math.max(65,person.search.minScore) &&
      !known.has(JobSearch.identity(job)) && (ApplicationKit.direct(job) || person.autoSubmit === true && Extension.covers(job)) && Matches.wanted(job,person));
    return {fits,room:Math.max(0,room)};
  }
  function pick(rows) {
    const person = S.user;
    if (adding || !person.autopilot || !person.oneClick || person.status === 'off' || person.stopped || !DeviceQueue.usable() || !person.resumes.length) return;
    const {fits,room} = choose(rows,person);
    if (!room || !fits.length) return;
    adding = true;
    DeviceQueue.add(fits.slice(0,room),{auto:true,pilot:true}).catch(fail).finally(() => { adding = false; });
  }
  function side(person) {
    const cap = person.search.dailyCap, sent = DeviceQueue.sentToday(person);
    const places = startPlaces(person), roles = person.search.keywords.length ? person.search.keywords : ownRoles(person);
    const levels = person.search.levels || [];
    return `<section class="card"><h2>What it may do</h2>${switches(person,['oneClick',...(extensionOffered() ? ['autoSubmit'] : []),'autopilot','tailor','checkResume'])}</section>
      <section class="card"><div class="row"><div style="flex:1"><b>Daily limit</b><br><small class="muted">${sent} of ${cap} sent today</small></div><span class="stepper"><button type="button" data-cap="-1" aria-label="Fewer" ${cap <= 1 ? 'disabled' : ''}>−</button><output>${cap}</output><button type="button" data-cap="1" aria-label="More" ${cap >= 50 ? 'disabled' : ''}>＋</button></span></div></section>
      <section class="card"><div class="row"><h2>What it looks for</h2><span class="spacer"></span>${tabButton('preferences','Edit')}</div>
        <div class="chips" style="margin-top:12px">${[...roles,...places.map(Places.label),...levels.map(JobFacts.levelName),...(person.search.minPay ? [`At least ${person.search.minPay.toLocaleString('en')} ${person.search.payPer === 'HOUR' ? 'an hour' : 'a year'}`] : [])].map(text => `<span class="chip">${esc(text)}</span>`).join('') || '<span class="muted">Choose roles and places first.</span>'}</div></section>`;
  }
  function next(person, found) {
    if (!person.autopilot || !person.oneClick) return '';
    if (person.status === 'off') return `<section class="card row"><span>Your status is “Not looking”, so no new jobs are added.</span><span class="spacer"></span>${tabButton('profile','Change it')}</section>`;
    if (!person.resumes.length) return `<section class="card row"><span>Add a résumé to start.</span><span class="spacer"></span>${tabButton('documents','Add résumé','primary')}</section>`;
    const {fits,room} = found ? choose(found.rows,person) : {fits:[],room:0};
    const text = !found || found.busy ? 'Looking for jobs that fit…' : !room ? 'Today’s limit is reached. It goes on tomorrow.' : fits.length ? '' : 'No new confirmed-open jobs fit right now. It keeps looking while AutoApply is open.';
    return `<section class="card"><h2>Next up</h2>${text ? `<p class="muted">${text}</p>` : `<div class="task-list">${fits.slice(0,4).map(job => `<article class="task">${logoOf(job)}<div class="what"><b>${esc(job.title)}</b><small>${esc([job.company,placeText(job).slice(0,60)].join(' · '))}</small></div></article>`).join('')}</div>`}</section>`;
  }
  VIEWS.autopilot = view => {
    view.className = 'page';
    view.innerHTML = `<div class="page-head"><h1>Autopilot</h1><button type="button" class="btn sm" data-do="add">${ICON.plus} Add a job by link</button></div>
      <p class="sub">${Extension.connected() ? 'Works while AutoApply is open, also in a background tab.' : 'Works while this page is open.'} Close it or go offline, and it goes on when you return.</p>
      <div class="two"><div class="stack"><div id="pilotRun"></div><div id="askedList"></div><div id="pilotTasks"></div><div id="pilotNext"></div></div><aside class="stack" id="pilotSide"></aside></div>`;
    let found = null;
    const draw = () => {
      if (S.tab !== 'autopilot' || !view.isConnected) return;
      const person = S.user, status = DeviceQueue.counts(person);
      $('#pilotRun').hidden = !status.busy.length && !status.stopped;
      paintMarkup($('#pilotRun'),$('#pilotRun').hidden ? '' : `<section class="card">${progressView(status)}</section>`);
      const asked = $('#askedList');
      if (!asked.contains(document.activeElement)) paintMarkup(asked,historyPrompt(person) + askedView());
      asked.hidden = !asked.innerHTML;
      const waiting = status.all.filter(job => DeviceQueue.waiting.has(job.state)).sort((a,b) => Number(!!a.capped) - Number(!!b.capped)), busy = status.busy;
      const checks = waiting.filter(job => job.state === 'tailored').length, ready = waiting.filter(canApplyNow).length;
      const done = person.jobs.filter(job => job.state === 'submitted' && job.receipt).sort((a,b) => b.submittedAt - a.submittedAt).slice(0,5);
      paintMarkup($('#pilotTasks'),`${waiting.length ? `<section class="card"><div class="row"><h2>${plural(waiting.length,'application')} ${waiting.length === 1 ? 'needs' : 'need'} you</h2><span class="spacer"></span>${checks > 1 ? button('approveAllCv',`Approve all ${checks} résumés`) : ''}${ready > 1 ? button('applyAll',`Apply to all ${ready}`,'primary') : ''}</div><div class="task-list" style="margin-top:8px">${waiting.map(taskRow).join('')}</div></section>` : ''}
        ${busy.length ? `<section class="card" style="margin-top:${waiting.length ? 16 : 0}px"><h2>In line</h2><div class="task-list">${busy.slice(0,12).map(taskRow).join('')}</div>${busy.length > 12 ? `<p class="fine">${busy.length - 12} more after these.</p>` : ''}</section>` : ''}
        ${!waiting.length && !busy.length ? `<div class="card empty"><div class="big">${ICON.pilot}</div><h2>Nothing is running</h2><p>Press Autopilot on a job, or let it find jobs by itself with the switch on this page.</p>${tabButton('matches','See your matches','primary')}</div>` : ''}
        ${done.length ? `<section class="card" style="margin-top:16px"><div class="row"><h2>Sent lately</h2><span class="spacer"></span>${tabButton('tracker','All applications')}</div><div class="task-list">${done.map(job => `<article class="task">${logoOf(job,'sm')}<div class="what"><button type="button" data-do="open" data-job="${esc(job.id)}">${esc(job.title)}</button><small>${esc(job.company)}</small></div><span class="chip good">${esc(ago(job.submittedAt))}</span></article>`).join('')}</div></section>` : ''}`);
      paintMarkup($('#pilotNext'),next(person,found));
      $('#pilotNext').hidden = !$('#pilotNext').innerHTML;
      if (!$('#pilotSide').contains(document.activeElement) || document.activeElement.matches('[data-auto],[data-cap]')) {
        const focus = document.activeElement?.dataset;
        const key = focus?.auto ? `[data-auto="${focus.auto}"]` : focus?.cap ? `[data-cap="${focus.cap}"]` : '';
        paintMarkup($('#pilotSide'),side(person));
        if (key) $(key)?.focus();
      }
      updateOnlineControls();
    };
    const look = S.redraw = () => {
      if (S.tab !== 'autopilot' || !view.isConnected) return;
      const person = S.user;
      if (person.autopilot && person.oneClick && person.resumes.length) {
        found = Matches.read(look);
        if (!found.busy) pick(found.rows);
      } else found = null;
      draw();
    };
    view.addEventListener('click',event => {
      const by = Number(event.target.closest('[data-cap]')?.dataset.cap);
      if (by) Desk.change(S.userId,person => { person.search.dailyCap = Math.max(1,Math.min(50,person.search.dailyCap + by)); }).then(() => DeviceQueue.wake()).catch(fail);
    });
    S.onChange = look;
    S.onPaint = draw;
    look();
  };
  VIEWS.mail = view => {
    view.className = 'page narrow';
    view.innerHTML = `<h1>Verification emails</h1><p class="sub">Employers email codes and links. They are finished on the employer’s own site.</p>
      <section class="card stack"><h2>Ready to verify?</h2>${quickMail()}<p class="note">${ICON.info}<span>${verifyHint}</span></p></section><div id="mailRows" style="margin-top:16px"></div>`;
    const draw = () => {
      if (!view.isConnected) return;
      const rows = S.user.jobs.filter(job => job.state === 'verify');
      paintMarkup($('#mailRows'),rows.length ? `<section class="card"><h2>Waiting for a code or link</h2><div class="task-list">${rows.map(taskRow).join('')}</div></section>` : `<div class="card empty"><div class="big">${ICON.mail}</div><p>No application is waiting for an email.</p></div>`);
      updateOnlineControls();
    };
    S.onChange = S.onPaint = draw;
    draw();
  };
  return {pick,choose};
})();
