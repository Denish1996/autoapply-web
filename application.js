// One application: what is left to do, the résumé, letter and answers for it, and its notes.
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
  const letterOpen = S.drawer === item.id && $('.letter-panel')?.open || S.blankLetter === item.id;
  const cvLine = item.state === 'tailored' || item.cv && !item.cv.ok && !item.cv.off ? '' : ResumeReview.line(item);
  const select = cvLine && !item.cv.off || item.cv && !item.cv.off && person.tailor !== false ? '' : person.resumes.length ? `<label class="f"><span>Résumé</span><select id="jobResume" data-resume-for="${esc(item.id)}">
    ${!resume ? '<option value="">Choose a résumé</option>' : ''}
    ${person.resumes.map(r=>`<option value="${esc(r.id)}" ${r.id === resume?.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>` : '';
  const prepared = Object.entries(data).filter(([key,value])=>value && !['first_name','last_name'].includes(key));
  return `<div class="row section-title"><h2>Your application</h2><span class="spacer"></span>${tabButton('personal','Edit my details','ghost')}</div>
    ${cvLine}${select || !item.cv ? `<div class="row attachment">${select}${resume ? button('file','Download','',resume.id) : tabButton('documents','Add résumé')}
    ${resume && navigator.canShare ? button('share','Share file','',resume.id) : ''}</div>` : ''}
    ${!item.cv && ['ready','review','details'].includes(item.state) && ResumeTailor.on(person) && !ResumeTailor.describes(item) ? `<p class="fine tailor-tip">The posting says too little to make a résumé for it. ${button('description','Paste the job description','ghost',item.id)}</p>` : ''}
    ${prepared.length ? `<div class="copy-set">${prepared.map(([key,value])=>copyRow(displayFields[key],value)).join('')}</div>` :
      '<p class="muted">Save your profile or add a résumé to reuse your details automatically.</p>'}
    ${hits.length ? `<h2>Employer questions</h2><div class="copy-set">${hits.map(([q,value])=>value ? copyRow(q,value) :
      `<div class="copy-row"><div>${esc(q)}</div><small class="muted">Answer on site</small></div>`).join('')}</div>` : ''}
    ${!hits.length && screening.length ? `<h2>Saved screening answers for this job</h2><div class="copy-set">${screening.map(([q,a])=>copyRow(q,a)).join('')}</div>` : ''}
    ${answers.length ? `<details><summary>More saved answers · ${answers.length}</summary>${answers.slice(-60).map(([q,a])=>copyRow(q,a)).join('')}<p>${linkTo('answers','All saved answers')}</p></details>` : ''}
    ${letterView(person,item,letterOpen)}`;
}
function letterView(person,item,open) {
  const description = item.descriptionOverride || item.description;
  const origin = item.descriptionOverride ? 'Description you provided' : item.descriptionSource || 'Posting description';
  const basis = description ? `${origin} · Review before using` : 'Draft based on the title and employer. Add the job description to tailor it.';
  return `<details class="letter-panel" ${open?'open':''}><summary>Cover letter</summary><p class="muted">${esc(basis)}</p>
    ${description ? `<details class="cover-source"><summary>Description used</summary><div>${esc(description.replace(/\*{2,}|_{3,}/g,''))}</div></details>` : ''}
    <label class="f"><span>Cover letter for this job</span><textarea class="cover-draft" rows="12" maxlength="8000">${esc(S.blankLetter === item.id && !item.letterOverride ? '' : ApplicationKit.letter(person,item))}</textarea></label>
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
  S.blankLetter = '';
  field.blur();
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
  const root = dialog(`<h2 id="modalTitle">Job description</h2><form><p class="muted">Paste the public duties or requirements for <strong>${esc(item.title)}</strong>. The text stays in this job’s draft.</p>
    <label class="f"><span>Posting text</span><textarea maxlength="12000" rows="8" id="jobPostingDescription">${esc(item.descriptionOverride || '')}</textarea></label>
    ${item.letterOverride ? '<p class="fine">Your saved letter edits won’t be replaced. Choose “Use generated draft” to generate from this description.</p>' : ''}
    <div class="row foot"><button class="btn ghost" type="button" data-close-modal>Cancel</button><button class="btn primary">Save description</button></div></form>`,{cls:'wide'});
  $('#jobPostingDescription',root).focus();
  $('form',root).onsubmit = async event => {
    event.preventDefault();
    const next = ApplicationMaterials.description($('#jobPostingDescription',root).value);
    if (S.userId !== owner || S.drawer !== id) return;
    try {
      await DeviceQueue.edit(id,entry=>{ entry.descriptionOverride = next; });
      root.shut();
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
  // Some employers write a page of text around a question. It can be read here too.
  const around = need => need.about && need.about.length > need.label.length + 20 ? `<details class="need-about"><summary>Read the whole text</summary><p>${esc(need.about)}</p></details>` : '';
  const row = need => need.kind === 'agree'
    ? `<div><label class="check need-agree"><input type="checkbox" name="${esc(name(need.id))}" required><span>${esc(need.label)}</span></label>${around(need)}</div>`
    : need.kind === 'multi' ? `<div class="f"><span>${esc(need.label)}</span>${control(need)}${around(need)}</div>`
    : `<div><label class="f"><span>${esc(need.label)}${need.wrong ? ' <small class="bad">The form did not take the answer before.</small>' : ''}</span>${control(need)}</label>${around(need)}</div>`;
  if (item.needs.some(need=>need.id === '$history')) {
    const found = WorkHistory.sum(S.user.profile.history);
    return `<section class="handoff"><h2>Check your work history once</h2><p>${esc(item.company)} asks for your past jobs and schools. ${found ? `AutoApply read ${esc(found)} from your résumé.` : 'Add yours.'} Look them over once. Then they are filled in here and on every other form.</p>
      <div class="row steps">${tabButton('history','Check my work history','primary')}${button('leaveDirect','Finish on the employer’s site instead','ghost',item.id)}</div></section>`;
  }
  const account = item.needs.every(need=>need.id === '$password' || need.id.startsWith('$site:'));
  const reuse = item.needs.some(need=>!need.id.startsWith('$') && FormAnswers.lasting({label:need.label,kind:need.kind}));
  return `<section class="handoff"><h2>${account ? 'This employer needs an account' : item.needs.length === 1 ? 'One answer and it’s sent' : `${item.needs.length} answers and it’s sent`}</h2>
    <p>${account ? 'AutoApply creates it or signs in, then carries on with the form.' : `${esc(item.company)} requires ${item.needs.length === 1 ? 'this' : 'these'}. Everything else is filled in.`}${country ? ` The job is in ${esc(country)}.` : ''}</p>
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
      if (keep) answer.keep.push({q:need.label,a:chosen.join('; '),kind:need.kind,by:'you'});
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
      if (keep) answer.keep.push({q:need.label,a:value,kind:need.kind,by:'you'});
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
  if (!password) return toast('No employer password is saved. Add one under Personal info.',true);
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
/** The one step that is left for each state. */
const reviewsCv = job => !!job.cv && !job.cv.ok && !job.cv.off && S.user.tailor !== false && ResumeTailor.ready(S.user);
/** A job that is only saved so far: nothing was prepared and nothing is sent. */
function savedView(job) {
  const pilot = ApplicationKit.oneClick(job);
  const href = ApplicationKit.employerUrl(job);
  return `<section class="handoff"><h2>${pilot ? 'Ready when you are' : 'Saved for later'}</h2>
    <p>${pilot ? 'Autopilot fills in this form from your profile and sends it.' : 'AutoApply gets your résumé, letter and answers ready for the employer’s page.'}</p>
    <div class="row">${button('applySaved',pilot ? `${ICON.pilot} Autopilot` : 'Apply','primary online-only',job.id)}${pilot ? button('prepareSaved','Prepare it, I send it','',job.id) : ''}
      ${href ? `<a class="btn sm online-only" data-do="employer" data-job="${esc(job.id)}" target="_blank" rel="noopener noreferrer" href="${esc(href)}">Employer’s site ${ICON.ext}</a>` : ''}${button('confirm','Already applied','ghost',job.id)}</div></section>`;
}
/** What happened after it was sent, and what to do next. */
function sentView(job) {
  const quiet = quietDays(job);
  const known = People.at(job.company).length;
  return `<section class="handoff"><div class="row"><h2>${job.receipt ? 'Sent by AutoApply' : job.imported ? 'Imported application' : 'Applied'}</h2><span class="spacer"></span><span>${esc(displayDate(job.submittedAt))}</span></div>
      ${job.receipt ? `<p class="muted">${esc(job.receipt)}</p>` : ''}
      <label class="f"><span>Where it stands</span>${stageSelect(job)}</label>
      ${quiet >= 14 ? `<p class="note">${ICON.clock}<span>No update in ${quiet} days. A short, friendly follow-up is fine now.</span></p>` : ''}
      <div class="row">${button('contacts',known ? `Message ${plural(known,'contact')}` : 'Find someone to contact','',job.id)}${job.receipt ? '' : button('unsubmit','Not submitted after all','ghost',job.id)}</div></section>
    ${ResumeReview.received(job)}${AnswerBook.view(job) || '<p class="fine" style="margin-top:14px">No answers were kept for this one.</p>'}`;
}
function openJob(id, focus=true) {
  const job = byId(id);
  if (!job) return;
  const pending = DeviceQueue.work.has(job.state);
  const waiting = DeviceQueue.waiting.has(job.state);
  const direct = job.state === 'review' && job.spec;
  const approvedSpec = direct && JSON.stringify(job.spec);
  const status = DeviceQueue.counts(S.user);
  if (focus) S.drawerSide = 'application';
  const posting = S.drawerSide === 'posting';
  S.drawer = id;
  // The posting looks after itself. Only the rest is drawn again.
  if (!focus && posting && $('#drawerPosting')) return JobView.refresh($('#drawerPosting'),true);
  const prior = $('.drawer')?.scrollTop || 0;
  const unfolded = focus ? [] : [...document.querySelectorAll('.drawer details')].map(part => part.open);
  const typing = !focus && $('.drawer .cover-draft') === document.activeElement;
  if (typing) return paintProgress();
  document.body.classList.add('drawer-open');
  const step = posting ? '' : pending ? '<div class="card" id="drawerProgress" style="margin-top:16px"></div>' : job.state === 'submitted' ? sentView(job) :
    job.state === 'saved' ? savedView(job) + (reviewsCv(job) ? ResumeReview.panel(job) : '') + materialView(job) :
    waiting ? (job.state === 'tailored' ? ResumeReview.panel(job) : direct ? directView(job) : job.state === 'details' && job.needs?.length ? needsView(job) + (unseenCv(job) ? ResumeReview.panel(job) : '') : employerView(job)) + AnswerBook.view(job) + materialView(job) :
    `<section class="handoff"><h2>${job.state === 'closed' ? 'This posting has closed' : 'You skipped this one'}</h2><div class="row">${button('keepAgain','Move back to saved','',job.id)}</div></section>`;
  $('#drawer').innerHTML = `<div class="drawer-bg" data-do="close"></div><div class="drawer ${posting ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="jobHeading">
    <div class="row drawer-head">${statusChip(job.state)}<span class="spacer"></span>
      ${!pending && status.busy.length ? button(status.stopped?'resume':'stop',status.stopped?'Resume':'Stop Autopilot') : ''}
      <button type="button" class="icon-btn" data-do="close" aria-label="Close">${ICON.x}</button></div>
    <div class="jv-top">${logoOf(job,'lg')}<div class="who"><h1 id="jobHeading" style="margin:0;font-size:20px">${esc(job.title)}</h1><small class="muted">${esc([job.company,job.location.slice(0,90)].filter(Boolean).join(' · '))}</small></div></div>
    <div class="row" style="margin-top:14px"><div class="seg" role="group" aria-label="Show"><button type="button" class="${posting ? '' : 'on'}" data-side="application">Application</button><button type="button" class="${posting ? 'on' : ''}" data-side="posting">Job posting</button></div><span class="spacer"></span>
      <a class="link online-only" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">Original ${ICON.ext}</a></div>
    ${job.note && !posting && job.state !== 'saved' ? `<p class="status-note">${esc(job.note)}</p>` : ''}
    <p class="offline-note" data-offline-note hidden>Offline. Your place is saved. Reconnect to continue.</p>
    ${step}
    ${posting ? '<div id="drawerPosting" style="margin:14px -26px 0"></div>' : `<label class="f job-notes"><span>Notes</span><textarea id="jobNotes" rows="3" maxlength="3000" placeholder="Recruiter, interview dates, anything to remember">${esc(job.notes || '')}</textarea></label>
    <div class="row drawer-foot">${waiting ? button('next','Next one','',id) : ''}<span class="spacer"></span>
      ${['opened','check','verify','signin'].includes(job.state) ? button('skip','Skip','ghost',id) : ''}
      ${['submitted','closed','skipped','saved'].includes(job.state) ? button('archive',job.archived ? 'Take out of archive' : 'Archive','ghost',id) : ''}
      ${['approved','sending'].includes(job.state) ? '' : button('remove','Remove','ghost',id)}</div>`}
  </div>`;
  $('.drawer').onclick = event => {
    const side = event.target.closest('[data-side]')?.dataset.side;
    if (!side || side === S.drawerSide) return;
    S.drawerSide = side;
    openJob(id,false);
    $('.drawer').scrollTop = 0;
  };
  if (posting) {
    JobView.show($('#drawerPosting'),job,{host:'tracker'}).catch(fail);
    updateOnlineControls();
    return paintProgress();
  }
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
        if (!DeviceQueue.waiting.has(current.state) && current.state !== 'saved' || !person.resumes.some(r=>r.id === value)) return;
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
actions.applySaved = id => pickJob(byId(id),'apply',S.userId);
actions.prepareSaved = id => pickJob(byId(id),'queue',S.userId);
actions.contacts = id => People.ask(byId(id));
actions.keepAgain = id => DeviceQueue.edit(id,job => { if (['closed','skipped'].includes(job.state)) Object.assign(job,{state:'saved',archived:false,note:''}); });
actions.archive = async id => {
  const on = !byId(id)?.archived;
  await DeviceQueue.edit(id,job => { job.archived = on; });
  toast(on ? 'Archived.' : 'Back on the board.');
  if (on) closeDrawer();
};
actions.close = closeDrawer;
actions.open = id => openJob(id);
actions.next = id => {
  const list = S.user.jobs.filter(j=>DeviceQueue.waiting.has(j.state));
  const next = list[(list.findIndex(j=>j.id === id)+1)%list.length];
  if (next && next.id !== id) openJob(next.id);
  else closeDrawer();
};
actions.remove = async id => {
  const job = byId(id), owner = S.userId;
  if (!job) return;
  const kept = job.notes || ['submitted','check'].includes(job.state);
  if (kept && (!await modal({title:'Remove this from your tracker?',body:`<p><b>${esc(job.title)}</b> at ${esc(job.company)}, its notes and the copy of the résumé are deleted from this device.</p>${job.state === 'submitted' ? '<p>This does not withdraw the application.</p>' : ''}`,ok:'Remove',danger:true}) || owner !== S.userId)) return;
  await DeviceQueue.remove(id);
  Extension.stop(job).catch(fail);
  toast('Removed.');
  paintProgress();
};
actions.skip = id => DeviceQueue.edit(id,job=>{
  if (!['opened','verify','check','signin'].includes(job.state)) return;
  Extension.stop(job).catch(fail);
  job.state = 'skipped';
  job.parked = null;
}).then(()=>actions.next(id));
actions.employer = id => DeviceQueue.edit(id,item=>{
  // Tells the AutoApply button which job an employer page belongs to.
  item.openedAt = Date.now();
  if (['saved','ready','details'].includes(item.state)) {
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
  if (!job || !['saved','ready','opened','check','details','verify','signin'].includes(job.state)) return;
  const confirmed = job.state === 'opened' || await modal({title:'Confirm application',body:`Did you submit <strong>${esc(job.title)}</strong> to ${esc(job.company)}? This only updates your tracker. It does not send an application.`,ok:'Yes, I submitted'});
  if (!confirmed || S.userId !== owner) return;
  await DeviceQueue.edit(id,item=>{
    if (item.state !== job.state) throw new Error('The application changed. Please check it.');
    Object.assign(item,{state:'submitted',submittedAt:Date.now(),stage:'applied',approval:null,parked:null,note:'Confirmed by you.'});
  });
  toast('Application recorded.');
  if (S.userId === owner && job.state !== 'saved') actions.next(id);
};
actions.unsubmit = id => DeviceQueue.edit(id,item=>{
  if (item.state !== 'submitted' || item.receipt) return;
  Object.assign(item,{state:'opened',submittedAt:null,stage:null,imported:false,note:'Moved back. Finish on the employer form.'});
}).then(()=>toast('Moved back. It waits under Autopilot.'));
