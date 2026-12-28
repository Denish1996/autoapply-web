const autocomplete = {firstName:'given-name',lastName:'family-name',email:'email',phone:'tel',
  'location.city':'address-level2','location.country':'country-name','location.state':'address-level1',
  'location.address':'street-address','location.postalCode':'postal-code',currentCompany:'organization',currentTitle:'organization-title'};
const PROFILE_SECTIONS = [
  ["Personal details", "Fill once. Review before sharing with an employer.", [
    ["firstName", "First name"], ["lastName", "Last name"], ["preferredName", "Preferred name"], ["email", "Application email", "email", "Use an inbox you can check while applying"],
    ["phone", "Phone", "tel"], ["pronouns", "Pronouns"]]],
  ["Location", "", [
    ["location.address", "Street address", "text", "Some employers require it"], ["location.city", "City"], ["location.state", "Province / state"],
    ["location.postalCode", "Postal code"], ["location.country", "Country"], ["location.display", "How to show your location", "text", "e.g. Toronto, ON, Canada"]]],
  ["Links", "", [["links.linkedin", "LinkedIn"], ["links.github", "GitHub"], ["links.portfolio", "Portfolio / website"]]],
  ["Experience & education", "", [
    ["currentTitle", "Current job title"], ["currentCompany", "Current company"], ["yearsExperience", "Years of experience", "num"], ["skills", "Skills", "list", "Comma separated"],
    ["education.school", "School"], ["education.degree", "Degree"], ["education.field", "Field of study"], ["education.graduationYear", "Graduation year"]]],
  ["Availability", "Use these answers only where accurate.", [
    ["availability", "Notice period / start date"], ["salaryExpectation", "Salary expectation"],
    ["howDidYouHear", "How did you hear about us?"]]]
];
const getPath = (o, k) => k.split(".").reduce((x, p) => x?.[p], o);
function inputFor([key, label, type = "text", help], profile = S.user.profile) {
  const val = getPath(profile, key);
  const h = help ? `<small>${esc(help)}</small>` : "";
  if (type === "list") return `<label class="f wide"><span>${esc(label)}</span><input maxlength="3000" autocomplete="${autocomplete[key] || 'off'}" data-key="${key}" data-type="list" value="${esc((val ?? []).join(", "))}">${h}</label>`;
  return `<label class="f"><span>${esc(label)}</span><input maxlength="600" autocomplete="${autocomplete[key] || 'off'}" data-key="${key}" data-type="${type === "num" ? "num" : "str"}" type="${type === "num" ? "number" : type === "email" ? "email" : type === "tel" ? "tel" : "text"}" value="${esc(val ?? "")}">${h}</label>`;
}
function collect(root, base) {
  const out = structuredClone(base);
  root.querySelectorAll("[data-key]").forEach((el) => {
    const path = el.dataset.key.split(".");
    let o = out; for (const p of path.slice(0, -1)) o = o[p] ??= {};
    const t = el.dataset.type; const last = path.at(-1);
    o[last] = t === "bool" ? el.checked : t === "yn" ? (el.value === "" ? null : el.value === "true") : t === "list" ? el.value.split(",").map((s) => s.trim()).filter(Boolean) : t === "num" ? (el.value === "" ? null : Number(el.value)) : (el.value === "" ? null : el.value);
  });
  return out;
}

const profileKeys = PROFILE_SECTIONS.flatMap(([, ,fields])=>fields);
const csvWords = value => [...new Set(value.split(',').map(s=>s.trim()).filter(Boolean))];
function answerRow({question='',answer=''} = {}) {
  return `<div class="saved-answer">
    <label class="f"><span>Question</span><input maxlength="280" data-question value="${esc(question)}" placeholder="e.g. Preferred work location"></label>
    <label class="f"><span>Answer</span><textarea data-answer maxlength="2200" rows="2">${esc(answer)}</textarea></label>
    <button type="button" class="btn sm ghost" data-remove-answer>Remove</button></div>`;
}
async function editSettings(callback, blobs=false, revision=S.user.settingsRevision) {
  const owner = S.userId;
  const updated = await Desk.change(owner,(person,storage)=>{
    if (owner !== Desk.current() || person.settingsRevision !== revision) throw new Error('Profile changed. Reopen this screen before saving.');
    callback(person,storage);
    DeviceQueue.invalidate(person);
  },{blobs});
  if (owner === S.userId) DeviceQueue.wake();
  return updated;
}
VIEWS.profile = v => {
  const person = S.user;
  const revision = person.settingsRevision;
  v.innerHTML = `<div class="page-head"><h1>Profile</h1><div class="row">${tabButton('setup','Application setup','primary')}${tabButton('history','Work history')}${tabButton('preferences','Job preferences')}${tabButton('device','Device data')}</div></div>
    <p class="sub">Saved only in this browser. Use a private device. Never add passwords, verification codes or government ID numbers here.</p>
    <form id="profileEdit">
    ${PROFILE_SECTIONS.map(([title,description,fields])=>`<section class="card"><h2>${esc(title)}</h2>
      ${description ? `<p class="muted">${esc(description)}</p>` : ''}
      <div class="form">${fields.map(field=>inputFor(field)).join('')}</div></section>`).join('')}
    <section class="card"><div class="row"><h2>Saved answers</h2><span class="spacer"></span><button class="btn sm" id="addAnswer" type="button">＋ Add answer</button></div>
    <p class="muted">Reused whenever an employer asks the same question, including in 1-click applications. Answers you give while applying are added here.</p>
    <div id="answerList">${person.answers.map(answerRow).join('')}</div></section>
    <div class="row save-actions"><button class="btn primary" type="submit">Save profile</button>${tabButton('resumes','Read a résumé instead')}</div>
    </form>`;
  $('#addAnswer').onclick = () => {
    $('#answerList').insertAdjacentHTML('beforeend',answerRow());
    $('#answerList').lastElementChild.querySelector('input').focus();
  };
  $('#answerList').onclick = event=>event.target.closest('[data-remove-answer]')?.closest('.saved-answer')?.remove();
  $('#profileEdit').onsubmit = async event => {
    event.preventDefault();
    const profile = collect(v,person.profile);
    const answers = Array.from(v.querySelectorAll('.saved-answer'),row=>({
      question:$('[data-question]',row).value.trim(), answer:$('[data-answer]',row).value.trim()
    })).filter(entry=>entry.question || entry.answer);
    if (answers.some(a=>!a.question || !a.answer || ApplicationKit.sensitive.test(a.question))) {
      return toast('Use complete answers and leave out passwords, codes and identity numbers.',true);
    }
    try {
      await editSettings(p => { p.profile = profile; p.answers = answers; },false,revision);
      toast('Profile saved on this device.');
      if (v.isConnected) render();
    } catch (error) { fail(error); }
  };
};
/** How much AutoApply does by itself. Everything is off until the applicant turns it on. */
const automation = [
  ['oneClick','1-click apply','Press Apply once. AutoApply fills in and sends the application, and asks only when an answer is missing. “Why this job?” questions use text from that job’s cover letter.'],
  ['autoSubmit','Press Submit for me on employer pages','On an employer’s own page, it submits once every required field is filled and no security check is left. With the bookmark button you get five seconds to stop it.'],
  ['autopilot','Autopilot','While Jobs is open, apply to confirmed-open 1-click jobs that match your current role or résumé titles, up to the daily limit. Needs 1-click apply and a résumé. On employers’ own pages it also needs the option above. Tailored résumés still wait for you while you check them first.'],
  ['tailor','Tailor my résumé to each job','Puts the points and skills that fit the job first and leaves out weaker ones. Uses only what is in your work history, word for word. Your own file stays as it is.'],
  ['checkResume','Let me check each tailored résumé before it is sent','Applications wait until you approve the résumé. Turn this off to send them without asking.']
];
// These two are on until someone turns them off.
const standard = new Set(['tailor','checkResume']);
const automationChecks = (person, ids, fallback = false) => automation.filter(([id])=>ids.includes(id)).map(([id,label,help])=>
  `<label class="check"><input type="checkbox" name="${id}" ${person[id] ?? (fallback || standard.has(id)) ? 'checked' : ''}><span>${label}<small>${help}</small></span></label>`).join('');
VIEWS.preferences = v => {
  const pref = S.user.search;
  const owner = S.userId;
  v.innerHTML = `<h1>Job preferences</h1><p class="sub">These preferences stay on this device.</p>
    <form class="card" id="preferencesEdit">
      <h2>Applying</h2>
      <div class="checks">${automationChecks(S.user,['oneClick','autoSubmit','autopilot'])}</div>
      <h2>Résumés</h2>
      <div class="checks">${automationChecks(S.user,['tailor','checkResume'])}</div>
      <h2>Search</h2>
      <label class="f"><span>Saved searches</span><input id="keywords" maxlength="300" placeholder="Business Analyst, Project Coordinator" value="${esc(pref.keywords.join(', '))}"><small>Separate terms with commas. Clear the Jobs search bar to browse these.</small></label>
      <label class="f"><span>Exclude words</span><input id="skipTerms" maxlength="600" value="${esc(pref.titleExclude.join(', '))}"></label>
      <label class="f"><span>Exclude employers</span><input id="skipEmployers" maxlength="600" value="${esc(pref.skipCompanies.join(', '))}"></label>
      <div class="form">
        <label class="f"><span>Minimum title fit for Top matches (%)</span><input id="titleFit" type="number" min="1" max="100" required value="${pref.minScore}"></label>
        <label class="f"><span>Applications AutoApply may send per day</span><input id="dailyCap" type="number" min="1" max="50" required value="${pref.dailyCap}"></label>
      </div>
      <p class="muted">Title fit compares your profile role and résumé targets with a posting title. It isn’t a qualification assessment.</p>
      <div class="row"><button class="btn primary">Save preferences</button>
      ${S.user.hidden.length ? button('restore','Restore hidden jobs') : ''}</div>
    </form>`;
  $('#preferencesEdit').onsubmit = async event => {
    event.preventDefault();
    const search = {keywords:csvWords($('#keywords').value),titleExclude:csvWords($('#skipTerms').value),skipCompanies:csvWords($('#skipEmployers').value),
      minScore:$('#titleFit').valueAsNumber, dailyCap:$('#dailyCap').valueAsNumber};
    const chosen = Object.fromEntries(automation.map(([id])=>[id,event.target.elements[id].checked]));
    if (chosen.autopilot && !chosen.oneClick) return toast('Turn on 1-click apply to use Autopilot.',true);
    try {
      await Desk.change(owner,p=>{
        Object.assign(p,chosen,{search});
        ownFiles(p);
      });
      if (owner === S.userId) DeviceQueue.wake();
      toast('Saved on this device.');
    } catch (error) { fail(error); }
  };
};
/** With tailoring off, applications that waited for a look go on with the applicant's own file. */
function ownFiles(person) {
  if (person.tailor !== false) return;
  for (const job of person.jobs) if (job.state === 'tailored') {
    Object.assign(job,{state:'queued',note:'',updated:Date.now()});
    if (!person.batch.includes(job.id)) person.batch.push(job.id);
  }
}
actions.restore = async () => {
  await Desk.change(S.userId,p=>{ p.hidden = []; });
  toast('Hidden jobs restored.');
  render();
};
VIEWS.resumes = v => {
  const person = S.user;
  const revision = person.settingsRevision;
  const history = person.profile.history;
  v.innerHTML = `<h1>Résumés</h1><p class="sub">Your browser reads each file here, without uploading it.</p>
    ${historyPrompt(person)}
    ${history?.at || person.tailor === false ? `<section class="card" id="tailorCard"><div class="row section-title"><h2>A résumé for each job</h2><span class="spacer"></span>${tabButton('history','Work history')}</div>
      <p class="muted">${history?.at ? `Made from ${esc(WorkHistory.sum(history) || 'your work history')}. Checked ${esc(displayDate(history.at))}.` : 'Needs your work history once. It is read from your résumé.'}</p>
      <div class="checks">${automationChecks(person,['tailor','checkResume'])}</div></section>` : ''}
    ${person.resumes.length ? `<p class="muted list-note">Your own files. ${person.tailor !== false && history?.at ? 'Sent when a job says too little to tailor to, or when you choose one.' : 'The best match by target title is sent, otherwise the default.'}</p>` : ''}
    ${person.resumes.map(r=>`<div class="card file-card"><div><h2>${esc(r.name)} ${r.isDefault ? '<span class="chip matched">Default</span>' : ''}</h2>
      <div class="muted">${esc(r.targetTitles.join(' · ') || 'All job titles')}</div></div>
      <div class="row">${r.isDefault ? '' : button('makeDefault','Make default','',r.id)}${button('editTargets','Edit','',r.id)}${history?.at ? button('readInto','Add to work history','',r.id) : ''}
        ${button('file','Download','',r.id)}${button('deleteFile','Delete','danger',r.id)}</div></div>`).join('')}
    <form class="card" id="resumeForm"><h2>Add a résumé</h2>
      <label class="f"><span>PDF or Word document · up to 20 MB</span><input type="file" required id="resumeFile" accept=".pdf,.docx"></label>
      <p role="status" id="parseResult" class="muted"></p>
      <div id="suggestions" class="form"></div>
      <label class="f"><span>Target titles</span><input maxlength="300" id="resumeTargets" placeholder="Business Analyst, Data Analyst"></label>
      <label class="check"><input type="checkbox" id="primaryFile" ${!person.resumes.length ? 'checked disabled':''}>Use as default résumé</label>
      <button type="submit" class="btn primary" disabled id="saveResume">Save résumé</button>
    </form>`;
  if ($('#tailorCard')) $('#tailorCard').onchange = event => {
    const {name,checked} = event.target;
    Desk.change(S.userId,p => {
      p[name] = checked;
      ownFiles(p);
    }).then(() => {
      DeviceQueue.wake();
      toast(name === 'tailor' ? checked ? 'Each job gets its own résumé.' : 'Your own file is sent from now on.' : checked ? 'You approve each résumé before it is sent.' : 'Tailored résumés are sent without asking.');
      if (name === 'tailor' && v.isConnected) render();
    }).catch(fail);
  };
  let file;
  let fileSkills = [];
  let fileText = '';
  let sequence = 0;
  const field = $('#resumeFile');
  const save = $('#saveResume');
  const report = $('#parseResult');
  const suggestions = $('#suggestions');
  field.onchange = async () => {
    const seq = ++sequence;
    file = field.files[0];
    fileSkills = [];
    save.disabled = true;
    report.textContent = '';
    suggestions.replaceChildren();
    $('#resumeTargets').value = '';
    if (!file) return;
    report.textContent = 'Reading your résumé in this browser…';
    try {
      const result = await ProfileReader.suggest(file);
      if (!field.isConnected || seq !== sequence) return;
      const gaps = profileKeys.filter(([path])=> !getPath(person.profile,path) && getPath(result.profile,path));
      report.textContent = gaps.length ? 'Review the suggested profile fields. Clear any you don’t want to save.' :
        result.found.length ? 'No empty profile fields to fill.' : 'No readable details found. You can still save the file and edit your profile.';
      suggestions.innerHTML = gaps.map(def=>inputFor(def,result.profile)).join('');
      $('#resumeTargets').value = result.targetTitles.join(', ');
      fileSkills = Array.isArray(result.profile.skills) ? result.profile.skills.slice(0,60) : [];
      fileText = result.text || '';
      const read = WorkHistory.sum(result.history);
      if (read) report.textContent += ` Also read ${read}. You can check them after saving.`;
      save.disabled = false;
    } catch (error) { report.textContent = error.message; }
  };
  $('#resumeForm').onsubmit = async event => {
    event.preventDefault();
    if (save.disabled || !file) return;
    save.disabled = true;
    const item = {id:Desk.key(),name:file.name,size:file.size,targetTitles:csvWords($('#resumeTargets').value),isDefault:$('#primaryFile').checked,skills:fileSkills,text:fileText};
    const profile = collect(suggestions,person.profile);
    const upload = file;
    try {
      await editSettings((p,storage)=>{
        if (!p.resumes.length) item.isDefault = true;
        if (item.isDefault) p.resumes.forEach(r=>{ r.isDefault = false; });
        p.resumes.push(item);
        p.profile = profile;
        storage.put(item.id,upload);
      },true,revision);
      toast('Résumé saved on this device.');
      if (!v.isConnected) return;
      // The first résumé leads straight to the one check that tailoring needs.
      if (WorkHistory.pending(S.user) && person.tailor !== false) {
        S.historyFrom = item.id;
        visit('history');
      } else render();
    } catch (error) { fail(error); save.disabled = false; }
  };
};
actions.file = async id => {
  const owner = S.userId;
  const file = await Desk.file(owner,id);
  if (file && owner === S.userId) download(file,file.name);
  else toast('Résumé unavailable. Please select the file again.',true);
};
actions.share = async id => {
  const owner = S.userId;
  const file = await Desk.file(owner,id);
  if (!file || owner !== S.userId || !navigator.canShare?.({files:[file]})) return toast('Use Download to save this file instead.');
  await navigator.share({files:[file]}).catch(error=>{ if (error.name !== 'AbortError') fail(error); });
};
actions.makeDefault = async id => {
  await editSettings(p=>{ p.resumes.forEach(r=>{ r.isDefault = r.id === id; }); });
  render();
};
actions.editTargets = async id => {
  const resume = S.user.resumes.find(item=>item.id === id);
  if (!resume) return;
  const root = $('#modal');
  const [,stem,ending] = /^(.*?)(\.\w+)?$/.exec(resume.name);
  root.innerHTML = `<div class="modal-bg"><form class="modal"><h2>Edit résumé</h2>
    <label class="f"><span>File name employers see</span><input maxlength="120" id="newName" value="${esc(stem)}"></label>
    <label class="f"><span>Target titles</span><input maxlength="300" id="newTargets" value="${esc(resume.targetTitles.join(', '))}"><small>Separate titles with commas.</small></label>
    <div class="row"><button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">Save</button></div></form></div>`;
  $('[data-cancel]',root).onclick = () => root.replaceChildren();
  $('form',root).onsubmit = async event => {
    event.preventDefault();
    const next = csvWords($('#newTargets').value);
    const name = `${$('#newName').value.replace(/[^\p{L}\p{N} .,&'()_-]+/gu,' ').replace(/\s+/g,' ').trim() || stem}${ending || ''}`;
    const blob = name !== resume.name && await Desk.file(S.userId,id);
    try {
      await editSettings((p,storage)=>{
        const item = p.resumes.find(entry=>entry.id === id);
        item.targetTitles = next;
        // The name travels with the file, so the file is stored again under the new one.
        if (blob) {
          item.name = name;
          storage.put(id,new File([blob],name,{type:blob.type}));
        }
      },!!blob);
      root.replaceChildren();
      render();
    } catch (error) { fail(error); }
  };
};
actions.deleteFile = async id => {
  const owner = S.userId;
  if (!await modal({title:'Delete this résumé?',body:'This removes the file from this browser, not from applications already received by employers.',ok:'Delete'}) || owner !== S.userId) return;
  await editSettings((p,storage)=>{
    if (p.jobs.some(j=>j.state === 'sending' && j.resumeId === id)) throw new Error('Wait until the application finishes.');
    p.resumes = p.resumes.filter(r=>r.id !== id);
    // Employers already have this file. The copy stays with those applications.
    const received = p.jobs.some(j=>j.sent?.key === id);
    for (const j of p.jobs) if (j.resumeId === id && j.state !== 'submitted') j.resumeId = '';
    if (p.resumes.length && !p.resumes.some(r=>r.isDefault)) p.resumes[0].isDefault = true;
    if (!received) storage.remove(id);
  },true);
  render();
};
