// Home: what to do next, what is new and how far the setup is.
const Setup = (() => {
  /** The steps that make applying work, in the order they help. */
  function steps(person) {
    const profile = person.profile, screen = profile.screening || {};
    const list = [
      {id:'resume',tab:'documents',title:'Add your résumé',text:'AutoApply reads your details from it, in this browser.',done:person.resumes.length > 0},
      {id:'history',tab:'history',title:'Check your work history',text:'Each job then gets a résumé that puts the right points first.',done:!!profile.history?.at},
      {id:'wants',tab:'preferences',title:'Say what you’re looking for',text:'Places, roles, level and pay for your matches.',done:!!(person.search.places?.length && (person.search.keywords.length || person.search.categories?.length || profile.currentTitle))},
      {id:'answers',tab:'personal',title:'Answer the common questions once',text:'Work permit, relocation, notice period. Employers ask them every time.',done:!!(screen.countryCode && screen.authorized && profile.phone)},
      {id:'pilot',tab:'autopilot',title:'Turn on Autopilot',text:'One press fills in and sends an application.',done:person.oneClick === true},
      {id:'first',tab:'matches',title:'Send your first application',text:'Start with your best match.',done:person.jobs.some(job => job.state === 'submitted')}
    ];
    // The store updates it by itself. One that was loaded by hand has to be replaced by hand.
    const old = Extension.connected() && !Extension.listing && Extension.older(Extension.info().version,EXTENSION_VERSION);
    if (extensionOffered() && !matchMedia('(pointer:coarse)').matches) list.splice(5,0,{id:'extension',tab:'extension',title:old ? 'Update the browser extension' : 'Add the browser extension',
      text:old ? `Version ${EXTENSION_VERSION} is ready.` : 'It fills in forms on employers’ own websites.',done:Extension.connected() && !old});
    return list;
  }
  /** What the profile still lacks, with a share for each part. */
  function strength(person) {
    const profile = person.profile, history = profile.history || {};
    const parts = [
      [15,'Add your contact info','personal',!!(profile.firstName && profile.lastName && profile.email && profile.phone)],
      [15,'Add your résumé','documents',person.resumes.length > 0],
      [20,'Add your work experience','history',!!(history.at && history.work?.length)],
      [10,'Add your education','history',!!(history.at && history.schools?.length || profile.education?.school)],
      [10,'Add your skills','history',(profile.skills?.length || 0) >= 5],
      [10,'Choose your job preferences','preferences',!!(person.search.places?.length && person.search.levels?.length)],
      [10,'Answer screening questions','personal',!!(profile.screening?.countryCode && profile.screening?.authorized)],
      [5,'Add your address','personal',!!(profile.location?.city && profile.location?.postalCode)],
      [5,'Add your LinkedIn','personal',!!profile.links?.linkedin]
    ];
    return {parts:parts.map(([points,title,tab,done]) => ({points,title,tab,done})),percent:parts.reduce((sum,[points,,,done]) => sum + (done ? points : 0),0)};
  }
  return {steps,strength};
})();

VIEWS.home = view => {
  view.className = 'page full';
  const name = S.user.profile.firstName || '';
  view.innerHTML = `<div class="hero"><div><h1>Welcome${name ? `, ${esc(name)}` : ''}</h1><div class="card" id="homeMatches"></div></div></div><div class="home"><div id="homeRun"></div><section class="card" id="homeSteps"></section><div id="homeStats"></div>
    <section class="card promo"><div><h2>Let AutoApply fill in the forms</h2><p>Press Autopilot on a job. It picks your résumé, answers the questions from your profile, writes the letter and sends it. You are asked only when something is missing.</p>${tabButton('autopilot','Open Autopilot','primary')}</div>
      <div class="art" aria-hidden="true">${[['#0b7c98','Business Analyst'],['#6244b4','Data Analyst'],['#1a7a43','Project Coordinator']].map(([color,title]) => `<div class="art-row"><i style="background:${color}"></i>${title}${ICON.checked}</div>`).join('')}</div></section></div>`;
  let shown = '';
  function matches(state) {
    const person = S.user;
    const ready = person.resumes.length || person.search.keywords.length || person.profile.currentTitle || person.search.categories?.length;
    const best = state?.rows.slice(0,3) || [];
    const html = !ready ? `<div class="badge-ico" style="margin:0">${ICON.matches}</div><div><h2>Get your job matches</h2><p class="muted">Tell us what you’re looking for and we recommend jobs that fit.</p></div>${button('wizard','Fill out job preferences','primary')}` :
      !state || state.busy && !best.length ? `<div class="badge-ico" style="margin:0">${ICON.matches}</div><div><h2>Finding jobs for you…</h2><p class="muted">Reading today’s public postings on this device.</p></div>` :
      best.length ? `<div style="width:100%"><div class="row"><h2>${state.rows.length}${state.more ? '+' : ''} jobs match your profile</h2><span class="spacer"></span>${tabButton('matches','See your matches','primary')}</div>
        <div class="mini-jobs">${best.map((job,i) => `<button type="button" class="mini-job" data-home-job="${i}">${logoOf(job,'sm')}<b>${esc(job.title)}</b><small>${esc(job.company)}</small><small>${esc(whereText(job,36))}</small>${job.pay ? `<small>${esc(JobFacts.payText(job.pay))}</small>` : ''}</button>`).join('')}</div></div>` :
      `<div class="badge-ico" style="margin:0">${ICON.matches}</div><div><h2>No matches yet</h2><p class="muted">${state.note || 'Add more places or roles to see more jobs.'}</p></div>${tabButton('preferences','Job preferences','primary')}`;
    paintMarkup($('#homeMatches'),html);
    shown = best;
  }
  function rest() {
    const person = S.user, steps = Setup.steps(person), done = steps.filter(step => step.done).length;
    const status = DeviceQueue.counts(person);
    paintMarkup($('#homeRun'),status.busy.length || status.stopped && status.all.length ? `<div class="card">${progressView(status)}</div>` : status.need ? `<section class="card row"><span class="chip warn">${ICON.bell}${status.need}</span><strong>${status.need === 1 ? 'application needs' : 'applications need'} you</strong><span class="spacer"></span>${tabButton('autopilot','Continue','primary')}</section>` : '');
    const box = $('#homeSteps');
    box.hidden = done === steps.length;
    paintMarkup(box,`<div class="todo-head"><h2>Get started with AutoApply</h2><span class="meter" role="img" aria-label="${done} of ${steps.length} done"><i style="width:${done / steps.length * 100}%"></i></span><b>${done}/${steps.length}</b></div>
      <div class="todo">${steps.map((step,i) => `<button type="button" data-tab="${step.tab}" class="${step.done ? 'done' : ''}"><span class="mark">${step.done ? ICON.check : i + 1}</span><span><b>${step.title}</b><small>${step.text}</small></span>${ICON.next}</button>`).join('')}</div>`);
    const sent = person.jobs.filter(job => job.state === 'submitted'), week = sent.filter(job => Date.now() - job.submittedAt < 7 * 86400000);
    const at = stage => sent.filter(job => job.stage === stage).length;
    const quiet = sent.filter(job => quietDays(job) >= 14).length;
    paintMarkup($('#homeStats'),person.jobs.length ? `<div class="stats">${[[sent.length,'Applications sent'],[week.length,'In the last 7 days'],[at('interviewing') + at('offer'),'Interviews and offers'],[person.jobs.filter(job => job.state === 'saved').length,'Saved for later']].map(([value,label]) => `<button type="button" class="stat" data-tab="tracker"><b>${value}</b><small>${label}</small></button>`).join('')}</div>
      ${quiet ? `<p class="note" style="margin-top:12px">${ICON.clock}<span><b>${plural(quiet,'application')}</b> had no reply for two weeks. A short follow-up can help. ${linkTo('tracker','Open tracker')}</span></p>` : ''}` : '');
  }
  const draw = S.redraw = () => {
    if (S.tab !== 'home' || !view.isConnected) return;
    const person = S.user;
    const state = person.resumes.length || person.search.keywords.length || person.profile.currentTitle || person.search.categories?.length ? Matches.read(draw) : null;
    matches(state);
    if (state && !state.busy) Autopilot.pick(state.rows);
  };
  view.addEventListener('click',event => {
    const card = event.target.closest('[data-home-job]');
    if (!card) return;
    S.firstMatch = JobSearch.identity(shown[Number(card.dataset.homeJob)]);
    visit('matches');
  });
  S.onChange = () => {
    rest();
    draw();
  };
  S.onPaint = rest;
  rest();
  draw();
};
