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
      !FormAnswers.secret.test(item.question)).slice(0,600).map(({question,answer,also,own,country})=>{
        const others = (Array.isArray(also) ? also : []).map(text=>limit(text,200)).filter(Boolean).slice(0,6);
        return {question:limit(question,400),answer:limit(answer,2200),...(others.length ? {also:others} : {}),...(own === true || FormAnswers.intimate(question) ? {own:true} : {}),...(/^[A-Z]{2}$/.test(country || '') ? {country} : {})};
      });
  }
  /** answers: filled with what each application contained, by the id its job gets here. */
  function fromRecord(raw, answers = new Map()) {
    if (!raw || !raw.profile || typeof raw.profile !== 'object' || !Array.isArray(raw.jobs)) throw new Error('Not an AutoApply export.');
    const next = Desk.blank();
    next.profile = readProfile(raw.profile);
    next.answers = entries(raw.answers);
    for (const field of ['keywords','titleExclude','skipCompanies']) next.search[field] = words(raw.search?.[field]);
    for (const field of ['dailyCap','minScore']) {
      const value = raw.search?.[field];
      if (Number.isInteger(value) && value > 0 && value <= (field === 'dailyCap' ? 50 : 100)) next.search[field] = value;
    }
    const from = raw.search || {}, some = (list, options) => [...new Set(Array.isArray(list) ? list : [])].filter(id => options.some(([key]) => key === id));
    if (typeof Places !== 'undefined') next.search.places = Places.clean(from.places);
    if (typeof JobFacts !== 'undefined') {
      Object.assign(next.search,{levels:some(from.levels,JobFacts.LEVELS),categories:some(from.categories,JobFacts.CATEGORIES),types:some(from.types,[['fulltime'],['parttime'],['contract'],['internship']]),workplace:some(from.workplace,[['remote'],['hybrid'],['onsite']]),
        minPay:Number.isFinite(from.minPay) && from.minPay > 0 ? Math.min(from.minPay,9999999) : 0,payPer:from.payPer === 'HOUR' ? 'HOUR' : 'YEAR'});
      next.values = some(raw.values,JobFacts.VALUES).slice(0,3);
    }
    if (['active','open','off'].includes(raw.status)) next.status = raw.status;
    if (raw.learn === false) next.learn = false;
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
        if (row.archived === true) item.archived = true;
        if (row.liked === true) item.liked = true;
        if (keep.test(row.sent?.key || '')) item.sent = {key:row.sent.key,name:limit(row.sent.name,180),tailored:row.sent.tailored === true};
        const given = AnswerBook.clean(row.given);
        if (given.length) {
          item.given = {at:Number(row.submittedAt) || Date.now(),count:given.length};
          answers.set(item.id,given);
        }
      }
      if (state === 'submitted') {
        item.state = 'submitted';
        item.stage = STAGES.some(([key])=>row.stage === key) ? row.stage : 'applied';
        const time = new Date(row.submittedAt).getTime();
        if (time && Number.isFinite(time)) item.submittedAt = time;
        item.note = 'Previously recorded as submitted.';
      } else if (state === 'saved') {
        item.state = 'saved';
        item.savedAt = Number(row.savedAt) || Date.now();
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
    const {profile,answers,search,values,status,learn} = person;
    const jobs = [];
    for (const {id,url,title,company,location,state,postedAt,application_deadline,submittedAt,savedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride,notes,archived,liked,sent,given} of person.jobs) {
      jobs.push({url,title,company,location,state,postedAt,application_deadline,submittedAt,savedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride,notes,archived,liked,...(sent && state === 'submitted' ? {sent} : {}),
        ...(given ? {given:await AnswerBook.read(person.id,id)} : {})});
    }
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
    return {format:'autoapply-device-v2',profile,answers,search,values,status,learn,jobs,resumes,sent};
  }
  async function offer(raw) {
    const given = new Map(), next = fromRecord(raw,given);
    const files = filesFrom(raw);
    const copies = sentFrom(raw,next.jobs);
    const owner = S.userId, now = S.user;
    // The administrator can keep several people. Everyone else has one profile, so an import takes its place.
    const empty = !now.jobs.length && !now.resumes.length && !now.profile.firstName;
    const replace = !isAdmin();
    const confirmed = await modal({title:replace ? 'Import this profile?' : 'Import as a new profile?',
      body:`<p><b>${esc(fullName(next))}</b> · ${plural(next.jobs.length,'tracked job')} · ${plural(files.length,'résumé file')}.</p>
        <p>${!replace ? 'Other profiles on this device stay as they are.' : empty ? 'Nothing here is lost.' : `It replaces what is here now: ${plural(now.jobs.length,'tracked job')} and ${plural(now.resumes.length,'résumé')}. Export those first if you still need them.`} Nothing is submitted.</p>`,ok:replace && !empty ? 'Replace and import' : 'Import profile',danger:replace && !empty});
    if (!confirmed || owner !== S.userId) return;
    if (replace && now.jobs.some(item => item.state === 'sending')) throw new Error('Wait until the submission finishes.');
    next.resumes = files.map(({resume})=>resume);
    next.setupDone = !!(next.profile.firstName && files.length);
    const imported = await Desk.change(next.id,(p,storage)=>{
      Object.assign(p,next);
      for (const {resume,blob} of files) storage.put(resume.id,blob);
      for (const {key,blob} of copies) storage.put(key,blob);
      for (const [job,items] of given) storage.put(AnswerBook.fileOf(job),AnswerBook.pack(items));
    },{create:true,blobs:true});
    if (replace) {
      DeviceQueue.cancel();
      await Desk.change(owner,null,{erase:true});
    }
    showPerson(imported);
    visit(next.jobs.length ? 'tracker' : 'profile');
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
  async function readFile(file) {
    if (!file) return;
    if (file.size > 150*1024*1024) throw new Error('This export is too large.');
    let raw;
    try { raw = JSON.parse(await file.text()); } catch { /* Not an export. */ }
    if (raw?.format !== 'autoapply-device-v2') throw new Error('Choose an AutoApply export.');
    await offer(raw);
  }
  /** The part of Settings about the data on this device. */
  const section = person => `<section class="card"><h2>Your data</h2><p class="muted">${plural(person.jobs.length,'tracked job')} and ${plural(person.resumes.length,'résumé')}, stored in this browser only. They don’t move between devices by themselves.</p>
      <div class="row" style="margin-top:14px">${button('backup',`${ICON.download} Export everything`)}<label class="btn sm">${ICON.upload} Import an export<input type="file" id="restoreFile" accept="application/json,.json" class="sr"></label>${button('deletePerson',isAdmin() ? 'Delete this profile' : 'Delete my data','danger')}</div>
      <p class="fine" style="margin-top:12px">To use another device, export here, sign in there and import the file. It holds your details, history, answers and résumé files in plain form, so keep it private.</p></section>`;
  return {offer,backup,fromRecord,restoreBackups,restoreDevice,readFile,section};
})();
actions.backup = async () => {
  const owner = S.userId;
  if (!await modal({title:'Export personal information?',body:'This includes your profile, saved answers, every tracked job with what you answered, and your résumé files. Store it privately. The export is not encrypted.',ok:'Download my data'}) || owner !== S.userId) return;
  const data = await DeviceData.backup(S.user);
  if (owner !== S.userId) return;
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),'AutoApply-device.json');
};
actions.deletePerson = async () => {
  const owner = S.userId;
  if (!await modal({title:'Delete this data?',body:`${esc(fullName(S.user))}’s profile, files and tracker are deleted from this browser. This can’t be undone. Applications that were sent stay with the employers.`,ok:'Delete',danger:true}) || owner !== S.userId) return;
  if (S.user.jobs.some(item=>item.state === 'sending')) throw new Error('Wait until the submission finishes.');
  DeviceQueue.cancel();
  await Desk.change(owner,null,{erase:true});
  localStorage.removeItem(Desk.pref(`feed.${owner}`));
  for (const key of [`tab.${owner}`,'wizard','welcomed','seen']) localStorage.removeItem(Desk.pref(key));
  location.reload();
};
