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
  queued:'Queued', preparing:'Preparing', ready:'Ready to apply', details:'Needs an answer', tailored:'Check résumé',
  review:'Review & send', approved:'Approved', sending:'Sending', opened:'In progress', signin:'Employer sign-in',
  verify:'Verification', check:'Check receipt', submitted:'Applied', closed:'Closed', skipped:'Skipped'
};
const statusChip = state => `<span class="chip ${state === 'submitted' ? 'submitted' :
  ['verify','check','details','signin'].includes(state) ? 'needs_input' : ['review','tailored'].includes(state) ? 'matched' : ''}">${esc(STATE[state])}</span>`;
const roleButton = item => `<button class="role-name" data-do="open" data-job="${esc(item.id)}">${esc(item.title)}</button>`;
const labels = {tailored:'Check résumé',ready:'Apply',signin:'Continue sign-in',opened:'Did you submit?',review:'Review & send',verify:'Verify now',
  check:'Check status',details:'Add details',closed:'Details',submitted:'View details'};
/** Prepared jobs that one press would send. */
const canApplyNow = item => item.state === 'ready' && !item.refused && ApplicationKit.oneClick(item);
const quietDays = item => item.state === 'submitted' && (item.stage || 'applied') === 'applied' && item.submittedAt
  ? Math.floor((Date.now() - item.submittedAt) / 86400000) : 0;
function trackedRow(item) {
  const complete = item.state === 'submitted';
  const quiet = quietDays(item);
  const name = item.state === 'details' && item.needs?.length ? item.needs.length === 1 ? 'Answer 1 question' : `Answer ${item.needs.length} questions` :
    item.capped ? 'Details' : labels[item.state] || 'Details';
  const controls = [button('open',name,DeviceQueue.waiting.has(item.state) ? 'primary' : '',item.id)];
  if (item.parked && Extension.connected()) controls[0] = button('showTab','Show tab','primary',item.id);
  else if (item.state === 'ready' && item.refused && Extension.covers(item)) controls[0] = button('open','Details','',item.id);
  else if (item.state === 'ready' && ApplicationKit.oneClick(item) && !item.refused) controls[0] = button('applyNow','Apply','primary',item.id);
  if (['queued','ready','details','tailored','preparing','review'].includes(item.state)) controls.unshift(button('remove','Remove','ghost',item.id));
  if (complete) controls.unshift(stageSelect(item));
  return `<article class="device-row">${logoFor(item.company)}
    <div class="role"><div class="row">${roleButton(item)}${statusChip(item.state)}</div>
      <div class="jm">${[item.company,item.location].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="muted row-note">${complete ? `${esc(item.receipt ? 'Sent by AutoApply' : item.imported ? 'Imported' : 'Marked by you')} · ${esc(displayDate(item.submittedAt))}${quiet >= 14 ? ` · No update in ${quiet} days. Consider a follow-up.` : ''}` : esc(Extension.status(item.id) || (item.state === 'tailored' && item.cv?.total ? `Résumé made for this job · ${item.cv.covered} of ${item.cv.total} keywords` : item.note))}${item.notes ? ` · <em>${esc(item.notes.slice(0,90))}</em>` : ''}</div></div>
    <div class="row methods">${controls.join('')}</div></article>`;
}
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
  return `<div class="row">${email ? `<span>${esc(email)}</span>` : tabButton('profile','Set contact email')}
    ${link ? `<a target="_blank" rel="noreferrer noopener" class="btn sm online-only" href="${esc(link)}">${link === gmail ? 'Open newest verification email' : 'Open inbox'} ${ICON.ext}</a>` : ''}</div>`;
};
const verifyHint = 'Request a fresh code or link on the employer’s site only when your inbox is open. Use the newest email there. If it expires or you went offline, choose Resend on that site. Never paste a code here.';
function setTracker(tab,v) {
  const title = {queue:'Queue',questions:'For you',mail:'Verification email',applications:'Applications'}[tab];
  const active = 'Notification' in window && Notification.permission === 'granted' && store.get(Desk.pref('alerts')) === 'on';
  const info = {
    queue:Extension.connected() ? 'Applications run while AutoApply is open, also in a background tab. Close it or go offline and they resume when you return.' :
      'Applications run while this page is open. Close it or go offline and they resume when you return.',
    questions:'Applications and questions waiting for you.',
    mail:'Codes and links are completed on the employer’s own site.',
    applications:'Everything you have applied to and what happened next.'
  };
  v.innerHTML = `<div class="page-head"><h1>${title}</h1><div class="row">${tab === 'queue' ?
    `${'Notification' in window ? button('alerts',active?'Turn off alerts':'Enable alerts') : ''}${button('add','＋ Add by link')}` : ''}
    ${tab === 'questions' ? tabButton('profile','Edit saved answers') : ''}
    ${tab === 'applications' && S.user.jobs.length ? button('csv',`${ICON.download} Export`) : ''}</div></div>
    <p class="sub">${info[tab]}</p>
    ${tab === 'mail' ? `<section class="card reminder"><h2>Ready to verify?</h2>${quickMail()}<p>${verifyHint}</p></section>` : ''}
    <div id="trackerProgress"></div><div id="askedList"></div>
    ${tab === 'applications' && S.user.jobs.length > 5 ? `<div class="tracker-search">${ICON.search}<input type="search" id="appSearch" aria-label="Search applications" placeholder="Search by title, employer or note" value="${esc(S.appQuery || '')}"></div>` : ''}
    <div id="trackerList"></div>`;
  if ($('#appSearch')) $('#appSearch').oninput = event => {
    S.appQuery = event.target.value;
    updateTracker();
  };
  updateTracker();
}
for (const tab of ['queue','applications','questions','mail']) VIEWS[tab] = v => setTracker(tab,v);
function updateTracker() {
  const list = $('#trackerList');
  if (!list || !S.user) return;
  const asked = $('#askedList');
  if (asked && S.tab === 'questions' && !asked.contains(document.activeElement)) paintMarkup(asked,historyPrompt(S.user) + askedView());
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
      ['quiet','No update in 2 weeks',j=>quietDays(j) >= 14],
      ['other','Closed or skipped',j=>['closed','skipped'].includes(j.state)]];
    const filter = filters.find(row=>row[0] === S.filter) || filters[0];
    notes = pipeline(by,applied.length) + `<div class="row tracker-tabs">${filters.map(([id,name,test])=>
      `<button class="fchip-btn ${!S.stage && filter[0] === id ? 'on':''}" data-do="track" data-job="${id}">${name} ${rows.filter(test).length}</button>`).join('')}
      ${S.stage ? button('track',`Clear ${esc(Object.fromEntries(STAGES)[S.stage])} ×`,'','all') : ''}</div>`;
    rows = S.stage ? applied.filter(j=>(j.stage || 'applied') === S.stage) : rows.filter(filter[2]);
    const words = (S.appQuery || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) rows = rows.filter(j=>words.every(word=>`${j.title} ${j.company} ${j.location} ${j.notes || ''}`.toLowerCase().includes(word)));
    empty = S.user.jobs.length ? words.length ? 'No applications match that search.' : 'No jobs in this stage.' : 'Your application history will appear here.';
  } else if (S.tab === 'questions') {
    rows = rows.filter(j=>DeviceQueue.waiting.has(j.state));
    empty = S.user.asked?.length || WorkHistory.pending(S.user) ? 'No applications are waiting.' : 'Nothing needs your attention right now.';
  } else if (S.tab === 'mail') {
    rows = rows.filter(j=>j.state === 'verify');
    empty = 'No jobs waiting for verification. Use “Waiting for email” in a job to save your place.';
  }
  const primary = rows.find(j=>DeviceQueue.waiting.has(j.state));
  if (S.tab === 'queue' && primary) {
    const checks = S.user.jobs.filter(job => job.state === 'tailored').length;
    notes += `<div class="row section-title"><h2>${state.need} ready for your input</h2><span class="spacer"></span>${checks > 1 ? button('approveAllCv',`Approve all ${checks} résumés`) : ''}${button('open','Continue next →','',primary.id)}</div>`;
    const ready = S.user.jobs.filter(canApplyNow);
    if (ready.length > 1) notes += `<div class="row">${button('applyAll',`Apply to all ${ready.length} ready jobs`,'primary')}</div>`;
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
  const resume = ApplicationKit.savedResume(person,item);
  const questions = item.questions || [];
  const answered = new Set(questions.map(q=>q.label));
  const hits = questions.map(q=>[q.label+(q.required?' *':''),FormAnswers.answer(person,{kind:'text',type:'text',label:q.label,options:[]},item).value]);
  const answers = person.answers.filter(a=>!answered.has(a.question) && !ApplicationKit.sensitive.test(a.question) &&
      !ApplicationMaterials.scoped.test(a.question)).map(a=>[a.question,a.answer]);
  const country = ApplicationMaterials.countryFor(item);
  const screening = [['Are you legally authorized to work?',`Authorized to work in ${country ? JobCountries.label(country) : 'this country'}`],
    ['Will you now or in the future require visa sponsorship?','Visa sponsorship now or later'],
    ['Are you willing to relocate?','Open to relocation']].map(([question,label])=>[label,ApplicationKit.known(person,question,item)])
    .filter(([,value])=>value);
  const letterOpen = S.drawer === item.id && $('.letter-panel')?.open;
  const cvLine = item.state === 'tailored' || item.cv && !item.cv.ok && !item.cv.off ? '' : ResumeReview.line(item);
  const select = cvLine && !item.cv.off || item.cv && !item.cv.off && person.tailor !== false ? '' : person.resumes.length ? `<label class="f"><span>Résumé</span><select id="jobResume" data-resume-for="${esc(item.id)}">
    ${!resume ? '<option value="">Choose a résumé</option>' : ''}
    ${person.resumes.map(r=>`<option value="${esc(r.id)}" ${r.id === resume?.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>` : '';
  const prepared = Object.entries(data).filter(([key,value])=>value && !['first_name','last_name'].includes(key));
  return `<div class="row section-title"><h2>Your application</h2><span class="spacer"></span>${tabButton('setup',person.setupDone?'Edit application profile':'Application setup')}</div>
    ${cvLine}${select || !item.cv ? `<div class="row attachment">${select}${resume ? button('file','Download','',resume.id) : tabButton('resumes','Add résumé')}
    ${resume && navigator.canShare ? button('share','Share file','',resume.id) : ''}</div>` : ''}
    ${!item.cv && ['ready','review','details'].includes(item.state) && ResumeTailor.on(person) && !ResumeTailor.describes(item) ? `<p class="fine tailor-tip">The posting says too little to make a résumé for it. ${button('description','Paste the job description','ghost',item.id)}</p>` : ''}
    ${prepared.length ? `<div class="copy-set">${prepared.map(([key,value])=>copyRow(displayFields[key],value)).join('')}</div>` :
      '<p class="muted">Save your profile or add a résumé to reuse your details automatically.</p>'}
    ${hits.length ? `<h2>Employer questions</h2><div class="copy-set">${hits.map(([q,value])=>value ? copyRow(q,value) :
      `<div class="copy-row"><div>${esc(q)}</div><small class="muted">Answer on site</small></div>`).join('')}</div>` : ''}
    ${!hits.length && screening.length ? `<h2>Saved screening answers for this job</h2><div class="copy-set">${screening.map(([q,a])=>copyRow(q,a)).join('')}</div>` : ''}
    ${answers.length ? `<details><summary>More saved answers · ${answers.length}</summary>${answers.map(([q,a])=>copyRow(q,a)).join('')}</details>` : ''}
    ${letterView(person,item,letterOpen)}`;
}
function letterView(person,item,open) {
  const description = item.descriptionOverride || item.description;
  const origin = item.descriptionOverride ? 'Description you provided' : item.descriptionSource || 'Posting description';
  const basis = description ? `${origin} · Review before using` : 'Draft based on the title and employer. Add the job description to tailor it.';
  return `<details class="letter-panel" ${open?'open':''}><summary>Cover letter</summary><p class="muted">${esc(basis)}</p>
    ${description ? `<details class="cover-source"><summary>Description used</summary><div>${esc(description.replace(/\*{2,}|_{3,}/g,''))}</div></details>` : ''}
    <label class="f"><span>Cover letter for this job</span><textarea class="cover-draft" rows="10" maxlength="8000">${esc(ApplicationKit.letter(person,item))}</textarea></label>
    <div class="row steps">${button('copyLetter','Copy letter','primary',item.id)}${button('downloadLetter','Download Word','',item.id)}
      ${button('saveLetter','Save edits','',item.id)}${button('description',description?'Change job description':'Add job description','',item.id)}
      ${item.letterOverride ? button('resetLetter','Use generated draft','ghost',item.id) : ''}</div>
    <p class="fine">${ApplicationKit.oneClick(item) ? 'Included when the employer’s form has a place for it.' : 'Used when you fill the employer’s form. Paste or upload it if they ask for one.'}</p></details>`;
}
actions.copyLetter = async id => {
  const field = S.drawer === id && $('.cover-draft');
  if (!field) return;
  try {
    await navigator.clipboard.writeText(field.value);
    toast('Cover letter copied.');
  } catch { field.focus();field.select();toast('Text selected. Use Copy on your device.'); }
};
actions.downloadLetter = async id => {
  const field = S.drawer === id && $('.cover-draft');
  if (field?.value.trim()) download(await LetterFile.docx(field.value),LetterFile.name(S.user,byId(id)));
};
actions.saveLetter = async id => {
  const field = S.drawer === id && $('.cover-draft');
  if (!field?.value.trim()) return toast('Write or generate a draft first.',true);
  const text = field.value.trim().slice(0,8000);
  await DeviceQueue.edit(id,item=>{ item.letterOverride = text; });
  toast('Cover letter saved for this job.');
};
actions.resetLetter = async id => {
  if (!await modal({title:'Use the generated draft?',body:'This replaces your saved edits for this job only.',ok:'Use draft'})) return;
  if (S.drawer !== id) return;
  await DeviceQueue.edit(id,item=>{ item.letterOverride = ''; });
};
actions.description = id => {
  const item = byId(id);
  const owner = S.userId;
  if (!item || S.drawer !== id) return;
  const root = $('#modal');
  root.innerHTML = `<div class="modal-bg"><form class="modal" role="dialog" aria-modal="true" aria-labelledby="descTitle">
    <h2 id="descTitle">Job description</h2><p class="muted">Paste the public duties or requirements for <strong>${esc(item.title)}</strong>. The text stays in this job’s draft.</p>
    <label class="f"><span>Posting text</span><textarea maxlength="12000" rows="8" id="jobPostingDescription">${esc(item.descriptionOverride || '')}</textarea></label>
    ${item.letterOverride ? '<p class="fine">Your saved letter edits won’t be replaced. Choose “Use generated draft” to generate from this description.</p>' : ''}
    <div class="row"><button class="btn" type="button" data-cancel>Cancel</button><button class="btn primary">Save description</button></div>
  </form></div>`;
  $('[data-cancel]',root).onclick = () => root.replaceChildren();
  $('#jobPostingDescription',root).focus();
  $('form',root).onsubmit = async event => {
    event.preventDefault();
    const next = ApplicationMaterials.description($('#jobPostingDescription',root).value);
    if (S.userId !== owner || S.drawer !== id) return;
    try {
      await DeviceQueue.edit(id,entry=>{ entry.descriptionOverride = next; });
      root.replaceChildren();
      const made = await DeviceQueue.described(id);
      toast(made ? 'Saved. A résumé was made from it.' : next ? 'Description saved for this job.' : 'Using the original listing details.');
    } catch (error) { fail(error); }
  };
};
function directView(item) {
  const data = ApplicationKit.fields(S.user);
  const spec = item.spec;
  const resume = spec.resumeId && spec.resumeId === item.cv?.key ? item.cv : S.user.resumes.find(r=>r.id === spec.resumeId);
  const rows = spec.ats ? [['Name',spec.name],['Email',spec.email],['Phone',spec.phone],['Résumé',spec.resumeId && resume?.name],
    ...spec.answers.map(({question,answer})=>[question,answer]),['Cover letter',spec.letter]].filter(([,value])=>value) :
    [...spec.send.map(key=>[displayFields[key],key === 'resume_file' ? resume?.name : data[key]]),...(spec.answers || []).map(({question,answer})=>[question,answer])];
  const via = spec.ats ? DirectApply.names[spec.ats] : 'Worklittle';
  const status = DeviceQueue.counts(S.user);
  return `<section class="handoff"><h2>Review before sending</h2>
    <p>Send only the following to <strong>${esc(item.company)}</strong> via ${via} · ${esc(spec.board)}.</p>
    <dl>${rows.map(([label,value])=>`<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
    ${status.stopped ? button('resume','Resume queue','primary') :
      `<button class="btn primary online-only" id="directSubmit">Send application</button>`}
    <p class="muted">One application only. Sending cannot be undone.</p></section>`;
}
/** A résumé was made for this job and nobody has agreed to it yet. */
const unseenCv = item => !!item.cv && !item.cv.ok && !item.cv.off && S.user.tailor !== false && ResumeTailor.ready(S.user);
/** Only what the employer requires and nothing saved could answer. */
function needsView(item) {
  const name = id => `need-${id}`;
  const country = item.countryCode && item.countryCode !== JobCountries.resolve(S.user.profile.location?.country || '') ? JobCountries.label(item.countryCode) : '';
  const control = need => {
    const id = `name="${esc(name(need.id))}"`;
    const given = item.replies?.[need.id];
    const list = need.kind === 'yesno' ? ['Yes','No'] : need.options;
    if (need.kind === 'choice' || need.kind === 'yesno') return `<select ${id} required><option value="">Choose…</option>${list.map(option=>`<option ${given === option ? 'selected' : ''}>${esc(option)}</option>`).join('')}</select>`;
    if (need.kind === 'multi') return `<span class="choices" data-multi-need="${esc(need.id)}">${list.map(option=>`<label class="check"><input type="checkbox" value="${esc(option)}"><span>${esc(option)}</span></label>`).join('')}</span>`;
    if (need.kind === 'textarea') return `<textarea ${id} rows="4" required maxlength="${need.max || 4000}">${esc(given || '')}</textarea>`;
    if (need.kind === 'password') return `<input ${id} type="password" autocomplete="off" minlength="8" maxlength="72" required>`;
    if (need.kind === 'resume') return `<input ${id} type="file" accept=".pdf,.docx" required>`;
    if (need.kind === 'month') return `<input ${id} inputmode="numeric" placeholder="MM/YYYY" pattern="(0?[1-9]|1[0-2])/(19|20)[0-9]{2}" maxlength="7" required value="${esc(given || '')}">`;
    const type = {email:'email',phone:'tel',date:'date',number:'number'}[need.kind] || 'text';
    return `<input ${id} type="${type}" ${type === 'number' ? 'step="any"' : ''} required maxlength="${need.max || 600}" value="${esc(given || '')}">`;
  };
  const row = need => need.kind === 'agree'
    ? `<label class="check need-agree"><input type="checkbox" name="${esc(name(need.id))}" required><span>${esc(need.label)}</span></label>`
    : need.kind === 'multi' ? `<div class="f"><span>${esc(need.label)}</span>${control(need)}</div>`
    : `<label class="f"><span>${esc(need.label)}</span>${control(need)}</label>`;
  const account = item.needs.every(need=>need.id === '$password' || need.id.startsWith('$site:'));
  const reuse = item.needs.some(need=>!need.id.startsWith('$') && FormAnswers.reusable({label:need.label,kind:need.kind}));
  return `<section class="handoff"><h2>${account ? 'This employer needs an account' : item.needs.length === 1 ? 'One answer and it’s sent' : `${item.needs.length} answers and it’s sent`}</h2>
    <p>${account ? 'AutoApply creates it or signs in, then carries on with the form.' : `${esc(item.company)} requires ${item.needs.length === 1 ? 'this' : 'these'}. Everything else is filled in.`}${country ? ` The job is in ${esc(country)}.` : ''}${item.needs.some(need=>need.wrong) ? ' The form did not accept what was entered before.' : ''}</p>
    ${item.needs.some(need=>need.id === '$password' || need.id.startsWith('$site:')) ? '<p class="fine">The password stays encrypted in this browser and is typed only into employer sign-up and sign-in pages.</p>' : ''}
    <form id="needsForm" class="needs">${item.needs.map(row).join('')}
      ${reuse ? '<label class="check"><input type="checkbox" id="keepAnswers" checked><span>Remember these answers for other applications</span></label>' : ''}
      ${unseenCv(item) ? '<p class="fine">The résumé below goes with it.</p>' : ''}
      <button class="btn primary online-only" id="sendNeeds">${unseenCv(item) ? S.user.oneClick ? 'Save, approve résumé and apply' : 'Save and approve résumé' : S.user.oneClick ? 'Save and apply' : 'Save and continue'}</button></form>
    <div class="row more-steps">${button('leaveDirect','Finish on the employer’s site instead','ghost',item.id)}</div></section>`;
}
async function submitNeeds(item, form) {
  const answer = {replies:{},profile:{},keep:[],approve:unseenCv(item)};
  const keep = $('#keepAnswers',form)?.checked;
  for (const need of item.needs) {
    const field = form.elements[`need-${need.id}`];
    if (need.kind === 'multi') {
      const chosen = [...form.querySelectorAll(`[data-multi-need="${CSS.escape(need.id)}"] input:checked`)].map(box=>box.value);
      if (!chosen.length) throw new Error(`Choose at least one: ${need.label.slice(0,80)}`);
      answer.replies[need.id] = chosen;
      if (keep && FormAnswers.reusable(need)) answer.keep.push({question:need.label.slice(0,280),answer:chosen.join('; ')});
    } else if (need.kind === 'agree') answer.replies[need.id] = 'Yes';
    else if (need.id === '$name') {
      const words = field.value.trim().split(/\s+/);
      if (words.length < 2) throw new Error('Enter your first and last name.');
      answer.profile.firstName = words.shift();
      answer.profile.lastName = words.join(' ');
    } else if (need.id === '$password') await Vault.save(field.value);
    else if (need.id === '$email') answer.profile.email = field.value.trim();
    else if (need.id === '$phone') {
      if (field.value.replace(/\D/g,'').length < 7) throw new Error('Enter your full phone number.');
      answer.profile.phone = field.value.trim();
    } else if (need.id === '$resume') {
      const file = field.files[0];
      const parsed = await ProfileReader.suggest(file);
      answer.resume = {file,record:{id:Desk.key(),name:file.name,size:file.size,targetTitles:parsed.targetTitles.slice(0,6),
        text:parsed.text || '',skills:Array.isArray(parsed.profile.skills) ? parsed.profile.skills.slice(0,60) : []}};
    } else {
      const value = field.value.trim();
      if (!value) throw new Error(`Answer: ${need.label.slice(0,80)}`);
      answer.replies[need.id] = value;
      if (keep && FormAnswers.reusable(need) && value.length <= 2200) answer.keep.push({question:need.label.slice(0,280),answer:value});
    }
  }
  await DeviceQueue.answer(item.id,answer);
}
actions.leaveDirect = async id => {
  // Close the half-filled tab. A second copy of the form would only confuse.
  await Extension.stop(S.user.jobs.find(job => job.id === id));
  return DeviceQueue.edit(id,item=>{
    if (item.state !== 'details') return;
    Object.assign(item,{state:'ready',refused:true,note:'Finish this one on the employer’s site.'});
  });
};
actions.copyPassword = async () => {
  const password = await Vault.read();
  if (!password) return toast('No employer password is saved. Add one in Application setup.',true);
  try {
    await navigator.clipboard.writeText(password);
    toast('Password copied. Paste it on the employer’s site only.');
  } catch { toast('This browser blocked copying.',true); }
};
/** After one job is answered, go straight to the next one that needs something. */
function nextQuestion(id) {
  const next = S.user.jobs.find(job=>job.id !== id && job.state === 'details' && job.needs?.length);
  if (next) openJob(next.id);
  else closeDrawer();
}
function employerView(item) {
  if (item.parked && Extension.connected()) return parkedView(item);
  const href = ApplicationKit.employerUrl(item);
  const again = !['check','verify'].includes(item.state) && Extension.covers(item);
  const verify = item.state === 'verify';
  const check = item.state === 'check';
  const opened = item.state === 'opened';
  const signIn = item.state === 'signin';
  const email = ApplicationKit.fields(S.user).email;
  const note = verify ? verifyHint : check ? 'Check your employer dashboard or confirmation email. Don’t submit a second time.' :
    signIn ? 'Create or open your account on the employer’s site with these details. The AutoApply button fills them in for you.' :
    opened ? 'Record it here to keep your tracker right and move to the next job.' : ApplicationKit.hint(item);
  const heading = verify ? 'Complete verification' : check ? 'Did the employer receive it?' : signIn ? 'Employer sign-in' : opened ? 'Did you submit it?' : 'Apply on the employer’s site';
  const link = (label,style) => href ? `<a class="btn ${style} online-only" data-do="employer" data-job="${esc(item.id)}" target="_blank" rel="noopener noreferrer" href="${esc(href)}">${label} ${ICON.ext}</a>` : '';
  const main = opened || check
    ? `${button('confirm','Yes, I submitted','primary',item.id)}${link('Return to form','')}`
    : `${again ? button('applyNow',item.refused || signIn ? 'Try 1-click apply again' : '1-click apply','primary',item.id) : ''}
      ${link(signIn ? 'Open employer site' : verify ? 'Return to employer' : 'Open application',again ? '' : 'primary')}
      ${signIn ? button('signedIn','I signed in','online-only',item.id) : ''}
      ${verify ? button('verified','I’ve verified','online-only',item.id) : ''}`;
  const side = `${!verify && !check ? button('verify','Waiting for an email','ghost online-only',item.id) : ''}
    ${!signIn && !verify && !check ? button('needSignIn','Asks me to sign in','ghost',item.id) : ''}
    ${!opened && !check && !verify && !signIn ? button('confirm','Already applied','ghost',item.id) : ''}`;
  return `<section class="handoff"><h2>${heading}</h2>
    <p>${esc(note)}</p>
    ${signIn && email ? copyRow('Application email for the employer account',email) + `<div class="row">${button('copyPassword','Copy employer password')}</div>` : ''}
    ${verify ? `<p class="muted">Waiting since ${esc(new Date(item.verifyAt).toLocaleString())}</p>${quickMail()}` : ''}
    <div class="row steps">${main}</div>
    ${opened && again ? `<div class="row">${button('applyNow','Not sent? Start again','ghost',item.id)}</div>` : ''}
    ${!verify && !check && !again ? Autofill.tip() : ''}
    <div class="row more-steps">${side}</div></section>`;
}
/** The employer's tab is open and waits for something only the applicant can do. */
function parkedView(item) {
  const heading = {challenge:'Security check',code:'Enter the emailed code',mail:'Confirm your email',login:'Sign in to the employer',
    submit:'Ready to send',stopped:'Waiting for Resume'}[item.parked] || 'One step on the employer’s page';
  const email = ApplicationKit.fields(S.user).email;
  return `<section class="handoff"><h2>${heading}</h2><p>${esc(item.note)}</p>
    <p class="muted">The form is open in another tab. AutoApply carries on there by itself afterwards.</p>
    ${item.parked === 'login' && email ? copyRow('Application email for the employer account',email) + `<div class="row">${button('copyPassword','Copy employer password')}</div>` : ''}
    ${['code','mail'].includes(item.parked) ? quickMail() : ''}
    <div class="row steps">${button('showTab','Show the employer’s tab','primary',item.id)}${button('carryOn','Done, continue','',item.id)}</div>
    <div class="row more-steps">${button('confirm','I submitted it myself','ghost',item.id)}</div></section>`;
}
/** The tab was closed or the browser restarted, so nothing is waiting any more. */
async function unpark(id) {
  await DeviceQueue.edit(id,item => { item.parked = null; });
  toast('That tab is closed. Start the application again.',true);
  openJob(id);
}
actions.showTab = async id => {
  const reply = await Extension.show(id);
  if (reply.error === 'closed') await unpark(id);
};
actions.carryOn = async id => {
  const reply = await Extension.again(id);
  if (reply.error === 'closed') await unpark(id);
  else toast('Carrying on in the employer’s tab.');
};
async function applyJobs(jobs) {
  const owner = S.userId;
  if (!jobs.length) return;
  if (!await oneClickOn(owner,jobs)) return openJob(jobs[0].id);
  if (owner !== S.userId) return;
  await DeviceQueue.retry(jobs.map(job => job.id));
  if (jobs.length === 1) S.awaiting = jobs[0].id;
}
actions.applyNow = id => applyJobs([byId(id)].filter(Boolean));
actions.applyAll = () => applyJobs(S.user.jobs.filter(canApplyNow));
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
  const unfolded = focus ? [] : [...document.querySelectorAll('.drawer details')].map(part => part.open);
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
      <div class="row"><span>${esc(displayDate(job.submittedAt))}</span>${stageSelect(job)}<span class="spacer"></span>
        ${job.receipt ? '' : button('unsubmit','Not submitted after all','ghost',id)}</div>${ResumeReview.received(job)}` : ''}
    ${waiting ? (job.state === 'tailored' ? ResumeReview.panel(job) : direct ? directView(job) : job.state === 'details' && job.needs?.length ? needsView(job) + (unseenCv(job) ? ResumeReview.panel(job) : '') : employerView(job)) + materialView(job) : ''}
    <label class="f job-notes"><span>Notes</span><textarea id="jobNotes" rows="3" maxlength="3000" placeholder="Recruiter, interview dates, anything to remember">${esc(job.notes || '')}</textarea></label>
    <div class="row drawer-foot">${tabButton('queue','View queue')}
      ${waiting ? button('next','Next job →','',id) : ''}
      ${['ready','details','tailored','review'].includes(job.state) ? button('remove','Remove','ghost',id) : ''}
      ${['opened','check','verify','signin'].includes(job.state) ? button('archive','Skip','ghost',id) : ''}
    </div>
  </div>`;
  if (direct && $('#directSubmit')) $('#directSubmit').onclick = async event => {
    event.currentTarget.disabled = true;
    try { await DeviceQueue.approve(id,approvedSpec); }
    catch (error) { fail(error); openJob(id,false); }
  };
  if ($('#needsForm')) $('#needsForm').onsubmit = async event => {
    event.preventDefault();
    const send = $('#sendNeeds');
    send.disabled = true;
    try {
      await submitNeeds(job,event.target);
      nextQuestion(id);
    } catch (error) { fail(error); }
    finally { send.disabled = false; }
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
  let noteTimer;
  const notes = $('#jobNotes');
  const saveNotes = () => {
    clearTimeout(noteTimer);
    const text = notes.value.trim().slice(0,3000);
    if (text !== (byId(id)?.notes || '')) DeviceQueue.edit(id,item=>{ item.notes = text; }).catch(fail);
  };
  notes.oninput = () => {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(saveNotes,600);
  };
  notes.onchange = saveNotes;
  const parts = [...document.querySelectorAll('.drawer details')];
  if (unfolded.length === parts.length) parts.forEach((part,i) => { part.open = unfolded[i]; });
  if (focus) $('.drawer .drawer-head [data-do="close"]').focus();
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
actions.remove = async id => {
  const job = byId(id);
  await DeviceQueue.remove(id);
  Extension.stop(job).catch(fail);
  toast('Removed from queue.');
  paintProgress();
};
actions.archive = id => DeviceQueue.edit(id,job=>{
  if (!['opened','verify','check','signin'].includes(job.state)) return;
  Extension.stop(job).catch(fail);
  job.state = 'skipped';
  job.parked = null;
}).then(()=>visit('queue'));
actions.employer = id => DeviceQueue.edit(id,item=>{
  // Tells the AutoApply button which job an employer page belongs to.
  item.openedAt = Date.now();
  if (['ready','details'].includes(item.state)) {
    item.state = 'opened';
    item.note = 'Employer page opened. Come back to record the result.';
  }
});
actions.verify = id => DeviceQueue.edit(id,item=>{
  if (['ready','details','opened','signin'].includes(item.state)) {
    item.state = 'verify';
    item.verifyAt = Date.now();
    item.note = 'Check your inbox. Use Resend on the employer site if the email expired.';
  }
}).then(()=>toast('Verification saved. Open your inbox before requesting a new email.'));
actions.needSignIn = id => DeviceQueue.edit(id,item=>{
  if (['ready','details','opened'].includes(item.state)) {
    item.state = 'signin';
    item.note = 'Employer sign-in needed. Your place is saved.';
  }
});
actions.signedIn = id => DeviceQueue.edit(id,item=>{
  if (item.state === 'signin') {
    item.state = 'opened';
    item.note = 'Sign-in marked complete. Finish the form on the employer site.';
  }
});
actions.verified = id => DeviceQueue.edit(id,item=>{
  if (item.state !== 'verify') return;
  item.state = 'opened';
  item.note = 'Verification completed by you. Finish on the employer form.';
});
actions.confirm = async id => {
  const owner = S.userId;
  const job = byId(id);
  if (!job || !['ready','opened','check','details','verify','signin'].includes(job.state)) return;
  const confirmed = job.state === 'opened' || await modal({title:'Confirm application',body:`Did you submit <strong>${esc(job.title)}</strong> to ${esc(job.company)}? This only updates your tracker. It does not send an application.`,ok:'Yes, I submitted'});
  if (!confirmed || S.userId !== owner) return;
  await DeviceQueue.edit(id,item=>{
    if (item.state !== job.state) throw new Error('The application changed. Please check it.');
    Object.assign(item,{state:'submitted',submittedAt:Date.now(),stage:'applied',approval:null,parked:null,note:'Confirmed by you.'});
  });
  toast('Application recorded.');
  if (S.userId === owner) actions.next(id);
};
actions.unsubmit = id => DeviceQueue.edit(id,item=>{
  if (item.state !== 'submitted' || item.receipt) return;
  Object.assign(item,{state:'opened',submittedAt:null,stage:null,imported:false,note:'Moved back. Finish on the employer form.'});
}).then(()=>toast('Moved back to your queue.'));
// Opens in any spreadsheet. Text that looks like a formula is quoted.
actions.csv = () => {
  const cell = value => {
    const text = String(value ?? '').replace(/\r?\n/g,' ');
    return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g,'""')}"`;
  };
  const day = at => at ? new Date(at).toISOString().slice(0,10) : '';
  const names = Object.fromEntries(STAGES);
  const rows = S.user.jobs.slice().sort((a,b)=>b.updated - a.updated).map(job=>[job.title,job.company,job.location,STATE[job.state],
    job.state === 'submitted' ? names[job.stage || 'applied'] : '',day(job.submittedAt),job.notes,job.url]);
  const text = [['Title','Employer','Location','Status','Stage','Submitted','Notes','Link'],...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  download(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}),'AutoApply-applications.csv');
};
