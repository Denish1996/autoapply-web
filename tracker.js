const STAGES = [["applied", "Applied"], ["viewed", "Viewed"], ["replied", "Replied"], ["interviewing", "Interview"], ["offer", "Offer"], ["rejected", "Rejected"], ["ghosted", "No reply"]];
const stageChip = (s = "applied") => `<span class="chip ${s === "offer" || s === "interviewing" ? "submitted" : s === "rejected" ? "failed" : s === "ghosted" ? "skipped" : "matched"}">${esc(Object.fromEntries(STAGES)[s] ?? s)}</span>`;
const stageSelect = (j) => `<select data-stage-for="${esc(j.id)}" style="width:auto;padding:5px 8px;font-size:12.5px">${STAGES.map(([k, l]) => `<option value="${k}" ${(j.stage ?? "applied") === k ? "selected" : ""}>${l}</option>`).join("")}</select>`;
const pipeline = (by, sent) => {
  const steps = STAGES.filter(([k]) => !["rejected", "ghosted"].includes(k));
  const lead = [...steps].reverse().find(([k]) => by[k])?.[0];
  const pct = (k) => (sent ? Math.round(((by[k] ?? 0) / sent) * 100) : 0);
  const cell = ([k, l], out) => `<button class="pstep ${k === lead ? "lead" : ""} ${out ? "out" : ""}" data-stagefilter="${k}"><span class="pl">${l}${sent && !out ? `<span>${pct(k)}%</span>` : ""}</span><span class="pn">${by[k] ?? 0}</span>${out ? `<span class="pr">${by.ghosted ?? 0} no reply</span>` : `<span class="pb"><i style="width:${pct(k)}%"></i></span>`}</button>`;
  return `<div class="pipe">${steps.map((s) => cell(s)).join("")}${cell(["rejected", "Rejected"], true)}</div>`;
};

const STATE = {
  queued:'Queued', preparing:'Preparing', ready:'Finish on site', details:'Add details',
  review:'Review & send', approved:'Approved', sending:'Sending', opened:'In progress',
  verify:'Verification', check:'Check receipt', submitted:'Applied', closed:'Closed', skipped:'Skipped'
};
const statusChip = state => `<span class="chip ${state === 'submitted' ? 'submitted' :
  ['verify','check','details'].includes(state) ? 'needs_input' : state === 'review' ? 'matched' : ''}">${esc(STATE[state])}</span>`;
const roleButton = item => `<button class="role-name" data-do="open" data-job="${esc(item.id)}">${esc(item.title)}</button>`;
const labels = {ready:'Finish application',opened:'Continue',review:'Review & send',verify:'Verify now',
  check:'Check status',details:'Add details',closed:'Details',submitted:'View details'};
function trackedRow(item) {
  const complete = item.state === 'submitted';
  const controls = [button('open',labels[item.state] || 'Details',DeviceQueue.waiting.has(item.state) ? 'primary' : '',item.id)];
  if (['queued','ready','details','preparing','review'].includes(item.state)) controls.unshift(button('remove','Remove','ghost',item.id));
  if (complete) controls.unshift(stageSelect(item));
  return `<article class="device-row">${logoFor(item.company)}
    <div class="role"><div class="row">${roleButton(item)}${statusChip(item.state)}</div>
      <div class="jm">${[item.company,item.location].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="muted row-note">${complete ? `${esc(item.receipt ? 'Employer receipt' : item.imported ? 'Imported' : 'Marked by you')} · ${esc(displayDate(item.submittedAt))}` : esc(item.note)}</div></div>
    <div class="row methods">${controls.join('')}</div></article>`;
}
const quickMail = () => {
  const email = S.user.profile.email || '';
  const domain = email.split('@')[1]?.toLowerCase();
  const provider = { 'gmail.com':'https://mail.google.com/', 'googlemail.com':'https://mail.google.com/',
    'outlook.com':'https://outlook.live.com/mail/', 'hotmail.com':'https://outlook.live.com/mail/',
    'live.com':'https://outlook.live.com/mail/', 'icloud.com':'https://www.icloud.com/mail/',
    'yahoo.com':'https://mail.yahoo.com/', 'proton.me':'https://mail.proton.me/', 'protonmail.com':'https://mail.proton.me/' };
  const link = Object.hasOwn(provider,domain) ? provider[domain] : '';
  return `<div class="row">${email ? `<span>${esc(email)}</span>` : tabButton('profile','Set contact email')}
    ${link ? `<a target="_blank" rel="noreferrer noopener" class="btn sm online-only" href="${link}">Open inbox ${ICON.ext}</a>` : ''}</div>`;
};
const verifyHint = 'Request a fresh code or link on the employer’s site only when your inbox is open. Use the newest email there. If it expires or you went offline, choose Resend on that site. Never paste a code here.';
function setTracker(tab,v) {
  const title = {queue:'Queue',questions:'For you',mail:'Verification email',applications:'Applications'}[tab];
  const active = 'Notification' in window && Notification.permission === 'granted' && store.get(Desk.pref('alerts')) === 'on';
  const info = {
    queue:'Jobs prepare one at a time while AutoApply is open and visible. Leave the page or go offline to pause. Return in this browser to resume.',
    questions:'Continue the jobs that need you. Other jobs keep moving while this tab is visible.',
    mail:'Verification happens on the employer’s site. AutoApply never requests codes, reads your email or creates employer accounts.',
    applications:'Track real submissions separately from prepared applications. Changing a stage only updates this device.'
  };
  v.innerHTML = `<div class="page-head"><h1>${title}</h1><div class="row">${tab === 'queue' ?
    `${'Notification' in window ? button('alerts',active?'Turn off alerts':'Enable alerts') : ''}${button('add','＋ Add by link')}` : ''}
    ${tab === 'questions' ? tabButton('profile','Edit saved answers') : ''}
    ${tab === 'applications' ? tabButton('queue','Open queue') : ''}</div></div>
    <p class="sub">${info[tab]}</p>
    ${tab === 'mail' ? `<section class="card reminder"><h2>Ready to verify?</h2>${quickMail()}<p>${verifyHint}</p></section>` : ''}
    <div id="trackerProgress"></div><div id="trackerList"></div>`;
  updateTracker();
}
for (const tab of ['queue','applications','questions','mail']) VIEWS[tab] = v => setTracker(tab,v);
function updateTracker() {
  const list = $('#trackerList');
  if (!list || !S.user) return;
  const progress = $('#trackerProgress');
  const state = DeviceQueue.counts(S.user);
  const show = S.tab === 'queue' || ['questions','mail'].includes(S.tab) && (state.busy.length || state.stopped);
  paintMarkup(progress, show && (state.total || state.all.length || state.stopped) ? `<div class="card run-card">${progressView(state)}</div>` : '');
  let rows = state.all;
  let notes = '';
  let empty = 'Choose ＋ Queue on a posting, or add a job by link.';
  if (S.tab === 'applications') {
    rows = S.user.jobs.slice().sort((a,b)=>b.updated-a.updated);
    const applied = rows.filter(j=>j.state === 'submitted');
    const by = {};
    for (const item of applied) by[item.stage || 'applied'] = (by[item.stage || 'applied'] || 0)+1;
    const filters = [['all','All',()=>true],['pending','In queue',j=>DeviceQueue.work.has(j.state)],
      ['needs','Needs you',j=>DeviceQueue.waiting.has(j.state)],['applied','Submitted',j=>j.state==='submitted'],
      ['other','Closed or skipped',j=>['closed','skipped'].includes(j.state)]];
    const filter = filters.find(row=>row[0] === S.filter) || filters[0];
    notes = pipeline(by,applied.length) + `<div class="row tracker-tabs">${filters.map(([id,name,test])=>
      `<button class="fchip-btn ${!S.stage && filter[0] === id ? 'on':''}" data-do="track" data-job="${id}">${name} ${rows.filter(test).length}</button>`).join('')}
      ${S.stage ? button('track',`Clear ${esc(Object.fromEntries(STAGES)[S.stage])} ×`,'','all') : ''}</div>`;
    rows = S.stage ? applied.filter(j=>j.stage === S.stage) : rows.filter(filter[2]);
    empty = S.user.jobs.length ? 'No jobs in this stage.' : 'Your application history will appear here.';
  } else if (S.tab === 'questions') {
    rows = rows.filter(j=>DeviceQueue.waiting.has(j.state));
    empty = 'Nothing needs your attention right now.';
  } else if (S.tab === 'mail') {
    rows = rows.filter(j=>j.state === 'verify');
    empty = 'No jobs waiting for verification. Use “Waiting for email” in a job to save your place.';
  }
  const primary = rows.find(j=>DeviceQueue.waiting.has(j.state));
  if (S.tab === 'queue' && primary) {
    notes += `<div class="row section-title"><h2>${state.need} ready for your input</h2><span class="spacer"></span>${button('open','Continue next →','',primary.id)}</div>`;
  }
  const html = notes + (rows.length ? `<div class="card tracker-rows">${rows.map(trackedRow).join('')}</div>` :
    `<div class="card empty"><div class="big">${ICON.clipboard}</div><p>${empty}</p>${tabButton('jobs','Browse jobs')}</div>`);
  if (html !== list.lastMarkup && !list.contains(document.activeElement?.closest('select'))) {
    list.innerHTML = html;
    list.lastMarkup = html;
  }
  updateOnlineControls();
}
actions.track = id => { S.stage = null; S.filter = id; updateTracker(); };
document.addEventListener('click', event => {
  const stage = event.target.closest('[data-stagefilter]');
  if (stage) { S.stage = S.stage === stage.dataset.stagefilter ? null : stage.dataset.stagefilter; updateTracker(); }
});
document.addEventListener('change',event=>{
  const stage = event.target.closest('[data-stage-for]');
  if (stage) {
    stage.blur();
    DeviceQueue.edit(stage.dataset.stageFor,item => {
      if (item.state === 'submitted') item.stage = stage.value;
    }).then(()=>toast('Application stage saved.')).catch(fail);
  }
});
function updateOnlineControls() {
  const offline = !DeviceQueue.usable();
  for (const element of document.querySelectorAll('.online-only')) {
    element.setAttribute('aria-disabled',String(offline));
    if (element.tagName === 'BUTTON') element.disabled = offline;
  }
  document.querySelectorAll('[data-offline-note]').forEach(el => { el.hidden = !offline; });
}
document.addEventListener('click',event=>{
  if (event.target.closest('.online-only') && !DeviceQueue.usable()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    toast('Reconnect to continue on the employer site.',true);
  }
},true);
const displayFields = {
  name:'Name',first_name:'First name',last_name:'Last name',email:'Email',phone:'Phone',location:'Location',
  linkedin_url:'LinkedIn',github_url:'GitHub',website_url:'Website',company:'Current company',title:'Current role',
  availability:'Availability',years:'Years of experience',school:'School',degree:'Degree',resume_file:'Résumé'
};
function copyRow(label,value) {
  return `<div class="copy-row"><div><small class="muted">${esc(label)}</small><div class="copy-value">${esc(value)}</div></div>
    <button class="tbtn" data-do="copy" aria-label="Copy ${esc(label)}">Copy</button></div>`;
}
actions.copy = async (id,element)=>{
  const text = element.closest('.copy-row').querySelector('.copy-value');
  try {
    await navigator.clipboard.writeText(text.innerText);
    element.textContent = 'Copied';
    setTimeout(()=>{ element.textContent = 'Copy'; },1900);
  } catch {
    const range = new Range();
    range.selectNodeContents(text);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    toast('Text selected. Use Copy on your device.');
  }
};
function materialView(item) {
  const person = S.user;
  const data = ApplicationKit.fields(person);
  const resume = ApplicationKit.chooseResume(person,item);
  const questions = item.questions || [];
  const answered = new Set(questions.map(q=>q.label));
  const hits = questions.map(q=>[q.label+(q.required?' *':''),ApplicationKit.known(person,q.label)]);
  const answers = person.answers.filter(a=>!answered.has(a.question)).map(a=>[a.question,a.answer]);
  const select = person.resumes.length ? `<label class="f"><span>Résumé</span><select id="jobResume" data-resume-for="${esc(item.id)}">
    ${!resume ? '<option value="">Choose a résumé</option>' : ''}
    ${person.resumes.map(r=>`<option value="${esc(r.id)}" ${r.id === resume?.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>` : '';
  const prepared = Object.entries(data).filter(([key,value])=>value && !['first_name','last_name'].includes(key));
  return `<div class="row section-title"><h2>Your application</h2><span class="spacer"></span>${tabButton('profile','Edit profile')}</div>
    <div class="row attachment">${select}${resume ? button('file','Download','',resume.id) : tabButton('resumes','Add résumé')}
    ${resume && navigator.canShare ? button('share','Share file','',resume.id) : ''}</div>
    ${prepared.length ? `<div class="copy-set">${prepared.map(([key,value])=>copyRow(displayFields[key],value)).join('')}</div>` :
      '<p class="muted">Save your profile or add a résumé to reuse your details automatically.</p>'}
    ${hits.length ? `<h2>Employer questions</h2><div class="copy-set">${hits.map(([q,value])=>value ? copyRow(q,value) :
      `<div class="copy-row"><div>${esc(q)}</div><small class="muted">Answer on site</small></div>`).join('')}</div>` : ''}
    ${answers.length ? `<details><summary>Saved answers · ${answers.length}</summary>${answers.map(([q,a])=>copyRow(q,a)).join('')}</details>` : ''}
    <details><summary>Cover note for ${esc(item.company)}</summary><p class="muted">Review before using. This draft isn’t sent automatically.</p>
      ${copyRow('Draft',ApplicationKit.letter(person,item))}</details>`;
}
function directView(item) {
  const data = ApplicationKit.fields(S.user);
  const spec = item.spec;
  const resume = S.user.resumes.find(r=>r.id === spec.resumeId);
  const status = DeviceQueue.counts(S.user);
  return `<section class="handoff"><h2>Review before sending</h2>
    <p>Send only the following to <strong>${esc(item.company)}</strong> via Worklittle · ${esc(spec.board)}.</p>
    <dl>${spec.send.map(key=>`<dt>${esc(displayFields[key])}</dt><dd>${esc(key === 'resume_file' ? resume?.name : data[key])}</dd>`).join('')}</dl>
    ${status.stopped ? button('resume','Resume queue','primary') :
      `<button class="btn primary online-only" id="directSubmit">Send application</button>`}
    <p class="muted">One application only. Sending cannot be undone.</p></section>`;
}
function employerView(item) {
  const href = ApplicationKit.employerUrl(item);
  const verify = item.state === 'verify';
  const check = item.state === 'check';
  const opened = item.state === 'opened';
  const note = verify ? verifyHint : check ? 'Check your employer dashboard or confirmation email. Don’t submit a second time.' : ApplicationKit.hint(item);
  return `<section class="handoff"><h2>${verify ? 'Complete verification' : check ? 'Did the employer receive it?' : 'Finish on the employer site'}</h2>
    <p>${esc(note)}</p>
    ${verify ? `<p class="muted">Waiting since ${esc(new Date(item.verifyAt).toLocaleString())}</p>${quickMail()}` : ''}
    <div class="row steps">${href ? `<a class="btn primary online-only" data-do="employer" data-job="${esc(item.id)}" target="_blank" rel="noopener noreferrer" href="${esc(href)}">${verify || opened || check ? 'Return to employer' : 'Open application'} ${ICON.ext}</a>` : ''}
      ${verify ? button('verified','I’ve verified','online-only',item.id) : !check ? button('verify','Waiting for email','online-only',item.id) : ''}
      ${opened || check ? button('confirm','I submitted','',item.id) : ''}
    </div>
    ${!verify && !check ? '<div class="fine">Sign in and complete any CAPTCHA there. Start email verification only when you can check your inbox.</div>' : ''}
    ${!opened && !check && !verify ? button('confirm','Already applied?','ghost',item.id) : ''}</section>`;
}
function openJob(id, focus=true) {
  const job = byId(id);
  if (!job) return;
  const pending = DeviceQueue.work.has(job.state);
  const waiting = DeviceQueue.waiting.has(job.state);
  const direct = job.state === 'review' && job.spec;
  const approvedSpec = direct && JSON.stringify(job.spec);
  const status = DeviceQueue.counts(S.user);
  const host = new URL(job.url).hostname;
  S.drawer = id;
  const prior = $('.drawer')?.scrollTop || 0;
  document.body.classList.add('drawer-open');
  const controls = pending ? `<div class="card in-drawer" id="drawerProgress"></div>` : '';
  $('#drawer').innerHTML = `<div class="drawer-bg" data-do="close"></div><div class="drawer job-panel" role="dialog" aria-modal="true" aria-labelledby="jobHeading">
    <div class="row drawer-head">${statusChip(job.state)}<span class="spacer"></span>
      ${!pending && status.busy.length ? button(status.stopped?'resume':'stop',status.stopped?'Resume':'Stop queue') : ''}
      <button class="btn sm ghost" data-do="close" aria-label="Close">${ICON.x}</button></div>
    <h1 id="jobHeading">${esc(job.title)}</h1><div class="muted">${esc([job.company,job.location].filter(Boolean).join(' · '))}</div>
    <a class="original-link online-only" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">${esc(host)} ${ICON.ext}</a>
    ${job.note ? `<p class="status-note">${esc(job.note)}</p>` : ''}
    <p class="offline-note" data-offline-note hidden>Offline · Your place is saved. Reconnect to continue.</p>
    ${controls}
    ${job.state === 'submitted' ? `<h2>${esc(job.receipt ? 'Receipt: '+job.receipt : job.imported ? 'Imported application' : 'Marked submitted by you')}</h2>
      <div class="row"><span>${esc(displayDate(job.submittedAt))}</span>${stageSelect(job)}</div>` : ''}
    ${waiting ? (direct ? directView(job) : employerView(job)) + materialView(job) : ''}
    <div class="row drawer-foot">${tabButton('queue','View queue')}
      ${waiting ? button('next','Next job →','',id) : ''}
      ${['ready','details','review'].includes(job.state) ? button('remove','Remove','ghost',id) : ''}
      ${['opened','check','verify'].includes(job.state) ? button('archive','Skip','ghost',id) : ''}
    </div>
  </div>`;
  if (direct && $('#directSubmit')) $('#directSubmit').onclick = async event => {
    event.currentTarget.disabled = true;
    try { await DeviceQueue.approve(id,approvedSpec); }
    catch (error) { fail(error); openJob(id,false); }
  };
  if ($('#jobResume')) $('#jobResume').onchange = async event => {
    const value = event.target.value;
    if (!value) return;
    try {
      await DeviceQueue.edit(id,(current,person)=>{
        if (!DeviceQueue.waiting.has(current.state) || !person.resumes.some(r=>r.id === value)) return;
        current.resumeId = value;
        if (['review','details'].includes(current.state)) {
          current.state = 'queued';
          current.approval = current.spec = null;
          if (!person.batch.includes(id)) person.batch.push(id);
        }
      });
      DeviceQueue.wake();
    } catch (error) { fail(error); }
  };
  if (focus) $('.drawer [data-do="close"]').focus();
  else $('.drawer').scrollTop = prior;
  updateOnlineControls();
  paintProgress();
}
actions.close = closeDrawer;
actions.open = id => openJob(id);
actions.next = id => {
  const list = S.user.jobs.filter(j=>DeviceQueue.waiting.has(j.state));
  const next = list[(list.findIndex(j=>j.id === id)+1)%list.length];
  if (next && next.id !== id) openJob(next.id);
  else visit('queue');
};
actions.remove = id => DeviceQueue.edit(id,(job,person)=>{
  if (!['ready','details','review','preparing','queued'].includes(job.state)) throw new Error('Job changed. Check the current status.');
  person.jobs = person.jobs.filter(item=>item.id !== id);
  person.batch = person.batch.filter(key=>key !== id);
}).then(()=>{ toast('Removed from queue.'); paintProgress(); });
actions.archive = id => DeviceQueue.edit(id,job=>{
  if (['opened','verify','check'].includes(job.state)) job.state = 'skipped';
}).then(()=>visit('queue'));
actions.employer = id => DeviceQueue.edit(id,item=>{
  if (['ready','details'].includes(item.state)) {
    item.state = 'opened';
    item.note = 'Employer page opened. Return here to record the result.';
  }
});
actions.verify = id => DeviceQueue.edit(id,item=>{
  if (['ready','details','opened'].includes(item.state)) {
    item.state = 'verify';
    item.verifyAt = Date.now();
    item.note = 'Check your inbox. Use Resend on the employer site if the email expired.';
  }
}).then(()=>toast('Verification saved. Open your inbox before requesting a new email.'));
actions.verified = id => DeviceQueue.edit(id,item=>{
  if (item.state !== 'verify') return;
  item.state = 'opened';
  item.note = 'Verification completed by you. Finish on the employer form.';
});
actions.confirm = async id => {
  const owner = S.userId;
  const job = byId(id);
  if (!job || !['ready','opened','check','details'].includes(job.state)) return;
  const confirmed = await modal({title:'Confirm application',body:`Did you submit <strong>${esc(job.title)}</strong> to ${esc(job.company)}? This only updates your tracker. It does not send an application.`,ok:'Yes, I submitted'});
  if (!confirmed || S.userId !== owner) return;
  await DeviceQueue.edit(id,item=>{
    if (item.state !== job.state) throw new Error('The application changed. Please check it.');
    Object.assign(item,{state:'submitted',submittedAt:Date.now(),stage:'applied',approval:null,note:'Confirmed by you.'});
  });
  toast('Application recorded.');
  if (S.userId === owner) actions.next(id);
};
