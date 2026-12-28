// Existing backups are restored only under the signed-in account’s access policy.
// Imports never carry approvals, one-time codes, API credentials or a sending state.
const DeviceData = (() => {
  const limit = (value,max) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const words = values => Array.isArray(values) ? values.map(v=>limit(v,100)).filter(Boolean).slice(0,60) : [];
  function readProfile(record) {
    const profile = {};
    for (const [path,,type] of profileKeys) {
      const value = getPath(record,path);
      if (value == null) continue;
      const parts = path.split('.');
      let obj = profile;
      for (const field of parts.slice(0,-1)) obj = obj[field] ??= {};
      obj[parts.at(-1)] = type === 'list' ? words(value) : type === 'num' ?
        Number.isFinite(value) ? value : null : limit(value,600);
    }
    if (record?.history) profile.history = WorkHistory.clean(record.history);
    if (record?.screening) profile.screening = ApplicantSetup.savedScreening(record);
    else if (record?.workAuthorization) {
      // Older profiles stored these for the applicant's own country.
      const yesNo = value => value === true ? 'yes' : value === false ? 'no' : '';
      const old = record.workAuthorization;
      profile.screening = ApplicantSetup.savedScreening({screening:{countryCode:JobCountries.resolve(limit(record.location?.country,80)),
        authorized:yesNo(old.authorized),sponsorship:yesNo(old.requiresSponsorship),relocation:record.willingToRelocate === true ? 'yes' : ''}});
    }
    return profile;
  }
  function entries(source) {
    const pairs = Array.isArray(source) ? source : Object.entries(source || {}).map(([question,answer])=>({question,answer}));
    return pairs.filter(item=>item && typeof item.question === 'string' && typeof item.answer === 'string' &&
      !ApplicationKit.sensitive.test(item.question)).slice(0,100).map(({question,answer})=>({
        question:limit(question,280),answer:limit(answer,2200)
      }));
  }
  function fromRecord(raw) {
    if (!raw || !raw.profile || typeof raw.profile !== 'object' || !Array.isArray(raw.jobs)) throw new Error('Not an AutoApply export.');
    const next = Desk.blank();
    next.profile = readProfile(raw.profile);
    next.answers = entries(raw.answers);
    for (const field of ['keywords','titleExclude','skipCompanies']) next.search[field] = words(raw.search?.[field]);
    for (const field of ['dailyCap','minScore']) {
      const value = raw.search?.[field];
      if (Number.isInteger(value) && value > 0 && value <= (field === 'dailyCap' ? 50 : 100)) next.search[field] = value;
    }
    const seen = new Set();
    for (const row of raw.jobs.slice(0,5000)) {
      if (!row || !ApplicationKit.safeLink(row.url)) continue;
      const item = ApplicationKit.job({url:row.url, title:row.title, company:row.company,location:row.location,
        postedAt:row.postedAt,application_deadline:row.application_deadline,countryCode:row.countryCode});
      if (seen.has(item.identity)) continue;
      seen.add(item.identity);
      const state = row.state || row.status;
      item.imported = true;
      if (raw.format === 'autoapply-device-v2') {
        item.descriptionOverride = ApplicationMaterials.description(row.descriptionOverride);
        if (typeof row.letterOverride === 'string') item.letterOverride = row.letterOverride.trim().slice(0,8000);
        if (typeof row.notes === 'string') item.notes = row.notes.trim().slice(0,3000);
        if (keep.test(row.sent?.key || '')) item.sent = {key:row.sent.key,name:limit(row.sent.name,180),tailored:row.sent.tailored === true};
      }
      if (state === 'submitted') {
        item.state = 'submitted';
        item.stage = STAGES.some(([key])=>row.stage === key) ? row.stage : 'applied';
        const time = new Date(row.submittedAt).getTime();
        if (time && Number.isFinite(time)) item.submittedAt = time;
        item.note = 'Previously recorded as submitted.';
      } else if (['check','sending','applying','opened','approved','failed'].includes(state)) {
        item.state = 'check';
        item.note = 'Check what happened on the employer site before continuing.';
      } else if (state === 'signin') {
        item.state = 'signin';
        item.note = 'Employer sign-in needed. Your place is saved.';
      } else if (state === 'verify') {
        item.state = 'verify';
        item.verifyAt = Number(row.verifyAt) || Date.now();
        item.note = 'Request a fresh link if needed.';
      } else if (['skipped','closed','rejected'].includes(state)) {
        item.state = state === 'closed' ? 'closed' : 'skipped';
      } else next.batch.push(item.id);
      next.jobs.push(item);
    }
    return next;
  }
  // The names under which copies of sent résumés are kept.
  const keep = /^(?:cv-)?[a-f\d][a-f\d-]{10,60}$/i;
  const encode = async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i,i + 32768));
    return btoa(text);
  };
  /** Résumé files inside an export, checked before they are stored. */
  function document(row) {
    const name = limit(row?.name,180);
    const word = /\.docx$/i.test(name);
    if (!word && !/\.pdf$/i.test(name) || typeof row.data !== 'string') return null;
    try {
      const bytes = Uint8Array.from(atob(row.data),c=>c.charCodeAt(0));
      const head = String.fromCharCode(...bytes.subarray(0,4));
      if (!bytes.length || bytes.length > 20*1024*1024 || head !== (word ? 'PK\u0003\u0004' : '%PDF')) return null;
      return new File([bytes],name,{type:word ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf'});
    } catch { return null; /* Skip a damaged file and keep the rest. */ }
  }
  /** Copies of the résumés employers received, for the jobs that name them. */
  function sentFrom(raw, jobs) {
    const named = new Set(jobs.map(job => job.sent?.key).filter(Boolean));
    return (Array.isArray(raw?.sent) ? raw.sent : []).slice(0,5000).filter(row => named.has(row?.key)).map(row => ({key:row.key,blob:document(row)})).filter(row => row.blob);
  }
  function filesFrom(raw) {
    const out = [];
    for (const row of (Array.isArray(raw?.resumes) ? raw.resumes : []).slice(0,20)) {
      const blob = document(row);
      if (blob) out.push({resume:{id:Desk.key(),name:blob.name,size:blob.size,targetTitles:words(row.targetTitles),isDefault:row.isDefault === true,skills:words(row.skills),text:limit(row.text,20000)},blob});
    }
    const main = out.findIndex(({resume})=>resume.isDefault);
    out.forEach(({resume},i)=>{ resume.isDefault = i === Math.max(0,main); });
    return out;
  }
  async function backup(person) {
    const {profile,answers,search} = person;
    const jobs = person.jobs.map(({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride,notes,sent})=>
      ({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride,notes,...(sent && state === 'submitted' ? {sent} : {})}));
    const sent = [];
    for (const key of new Set(jobs.map(job => job.sent?.key).filter(Boolean))) {
      const blob = await Desk.file(person.id,key);
      if (blob) sent.push({key,name:blob.name,data:await encode(blob)});
    }
    const resumes = [];
    for (const {id,name,targetTitles,isDefault,skills,text} of person.resumes) {
      const blob = await Desk.file(person.id,id);
      if (blob) resumes.push({name,targetTitles,isDefault,skills,text,data:await encode(blob)});
    }
    return {format:'autoapply-device-v2',profile,answers,search,jobs,resumes,sent};
  }
  async function offer(raw) {
    const next = fromRecord(raw);
    const files = filesFrom(raw);
    const copies = sentFrom(raw,next.jobs);
    const owner = S.userId;
    const confirmed = await modal({title:'Import as a new profile?',
      body:`<p><b>${esc(fullName(next))}</b> · ${next.jobs.length} tracked jobs · ${files.length} résumé ${files.length === 1 ? 'file' : 'files'}. Other profiles on this device stay as they are.</p>
        <p>Saved jobs can be prepared after import. Nothing is submitted.</p>`,ok:'Import profile'});
    if (!confirmed || owner !== S.userId) return;
    next.resumes = files.map(({resume})=>resume);
    next.setupDone = !!(next.profile.firstName && files.length);
    const imported = await Desk.change(next.id,(p,storage)=>{
      Object.assign(p,next);
      for (const {resume,blob} of files) storage.put(resume.id,blob);
      for (const {key,blob} of copies) storage.put(key,blob);
    },{create:true,blobs:true});
    showPerson(imported);
    visit(next.jobs.length ? 'queue':'profile');
    toast(files.length ? 'Imported on this device.' : 'Imported on this device. Remember to add your résumé.');
  }
  function groups(rows) {
    const byWorkspace = new Map();
    for (const row of rows) {
      if (typeof row.workspace !== 'string' || !row.workspace || row.workspace.length > 160) continue;
      if (!byWorkspace.has(row.workspace)) byWorkspace.set(row.workspace,new Map());
      byWorkspace.get(row.workspace).set(row.key,row);
    }
    return byWorkspace;
  }
  async function restoreBackups(allowed) {
    const rows = await Account.copies();
    let added = 0;
    for (const [workspace,group] of groups(rows)) {
      if (!allowed()) break;
      const summary = group.get('summary');
      if (!summary?.data?.profile) continue;
      const applications = group.get('jobs:applications')?.data;
      const saved = group.get('feed:saved')?.data?.rows;
      const jobs = [...(Array.isArray(applications) ? applications : []), ...(Array.isArray(saved) ? saved : [])];
      const next = fromRecord({...summary.data,jobs});
      const id = `backup:${workspace}`;
      const created = await Desk.change(id,p => {
        if (!allowed() || p.revision) return false;
        Object.assign(p,next,{id,source:'backup',stopped:!!next.batch.length});
      },{create:true});
      if (created) added++;
    }
    return added;
  }
  async function restoreDevice(email, allowed) {
    const profiles = await Desk.priorDevice(email);
    for (const {person,files} of profiles) {
      if (!allowed()) return;
      const next = fromRecord({...person,format:'autoapply-device-v2'});
      next.resumes = files.filter(({blob})=>blob && blob.size > 0 && blob.size <= 20*1024*1024).map(item=>item.resume);
      const id = `prior:${person.id}`;
      await Desk.change(id,(p,storage) => {
        if (!allowed() || p.revision) return false;
        Object.assign(p,next,{id,source:'browser',stopped:!!person.stopped});
        for (const {resume,blob} of files) {
          if (next.resumes.some(r=>r.id === resume.id)) storage.put(resume.id,blob);
        }
      },{create:true,blobs:true});
    }
  }
  return {offer,backup,fromRecord,restoreBackups,restoreDevice};
})();
VIEWS.device = v => {
  v.innerHTML = `<h1>Device data and backup</h1><p class="sub">Your profiles and queue live in this browser and don’t sync by themselves. Use a private device.</p>
    <section class="card"><h2>${esc(fullName(S.user))}</h2><p>${S.user.jobs.length} tracked jobs · ${S.user.resumes.length} résumés</p>
      <div class="row">${button('backup',`${ICON.download} Export everything`,'primary')}${button('person','＋ Add another person')}${button('deletePerson','Delete profile','danger')}</div>
      <p class="muted">The export holds your details, work history, answers, job history and résumé files in plain form. Keep it private.</p>
    </section>
    <section class="card"><h2>Move to another device</h2>
      <p>Export here, sign in to AutoApply on the other device, then import that file there.</p>
      <label class="f"><span>Import an AutoApply export</span><input type="file" id="restoreFile" accept="application/json,.json"></label></section>
    <section class="card"><h2>Profiles from the old website</h2>
      <p>Bring back profiles and tracked jobs your account may see. Existing profiles are never overwritten.</p>
      ${button('restorePrevious','Check for saved profiles')}
      <p class="muted">Old backups don’t contain résumé files. Add those in Résumés.</p></section>`;
  $('#restoreFile').onchange = async event=>{
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 150*1024*1024) throw new Error('This export is too large.');
      const raw = JSON.parse(await file.text());
      if (raw?.format !== 'autoapply-device-v2') throw new Error('Choose an AutoApply device export.');
      if (v.isConnected) await DeviceData.offer(raw);
    } catch (error) { fail(error); }
  };
};
actions.restorePrevious = async (id,trigger) => {
  const account = S.account;
  const allowed = () => Account.active(account.id) && Desk.permitted();
  trigger.disabled = true;
  try {
    const count = await DeviceData.restoreBackups(allowed);
    if (!allowed()) return;
    await listPeople();
    toast(count ? `Restored ${count} ${count === 1 ? 'profile' : 'profiles'}. Select one under Applying as.` : 'No additional saved profiles available to this account.');
  } finally { trigger.disabled = false; }
};
VIEWS.family = v => {
  if (S.account?.role !== 'admin') return;
  v.innerHTML = `<div class="page-head"><h1>Family & access</h1></div>
    <section class="card"><h2>Administrator</h2><p>${esc(S.account.email)}</p>
      <p class="muted">People sign in with their own accounts. Only workspaces already shared with that account are available from the previous backup.</p>
      <a class="btn primary" href="${Account.dashboard}" rel="noopener noreferrer" target="_blank">Manage or invite users in Supabase</a>
      <p class="muted">Use your Supabase project login to manage accounts. It does not require bringing the old application server back online.</p>
    </section>`;
};
actions.backup = async () => {
  const owner = S.userId;
  if (!await modal({title:'Export personal information?',body:'This includes your profile, saved answers, job history and résumé files. Store it privately. The export is not encrypted.',ok:'Download my data'}) || owner !== S.userId) return;
  const data = await DeviceData.backup(S.user);
  if (owner !== S.userId) return;
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),'AutoApply-device.json');
};
actions.person = async () => {
  const id = Desk.key();
  const next = await Desk.change(id,()=>{},{create:true});
  showPerson(next);
  visit('profile');
};
actions.deletePerson = async () => {
  const owner = S.userId;
  if (!await modal({title:'Delete this device profile?',body:`Delete ${esc(fullName(S.user))}’s files, profile and tracker from this browser? This can’t be undone. It will not recall submissions or remove any legacy backups.`,ok:'Delete profile'}) || owner !== S.userId) return;
  if (S.user.jobs.some(item=>item.state === 'sending')) throw new Error('Wait until the submission finishes.');
  DeviceQueue.cancel();
  await Desk.change(owner,null,{erase:true});
  localStorage.removeItem(Desk.pref(`feed.${owner}`));
  localStorage.removeItem(Desk.pref(`tab.${owner}`));
  location.reload();
};
