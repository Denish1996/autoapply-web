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
    if (record?.screening) profile.screening = ApplicantSetup.savedScreening(record);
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
  function backup(person) {
    const {profile,answers,search} = person;
    const jobs = person.jobs.map(({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride})=>
      ({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt,countryCode,descriptionOverride,letterOverride}));
    return {format:'autoapply-device-v2',profile,answers,search,jobs};
  }
  async function offer(raw) {
    const next = fromRecord(raw);
    const owner = S.userId;
    const confirmed = await modal({title:'Import as a new device profile?',
      body:`<p><b>${esc(fullName(next))}</b> · ${next.jobs.length} tracked jobs. This copy will belong to your signed-in account on this device. Other profiles are unchanged.</p>
        <p>The queue can prepare saved jobs after import. Nothing will be submitted. Add your résumé file again in Résumés.</p>`,ok:'Import profile'});
    if (!confirmed || owner !== S.userId) return;
    const imported = await Desk.change(next.id,p=>{ Object.assign(p,next); },{create:true});
    showPerson(imported);
    visit(next.jobs.length ? 'queue':'profile');
    toast('Imported on this device. Remember to add your résumé.');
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
  v.innerHTML = `<h1>Device data</h1><p class="sub">Your device profiles and queue are kept separately for each sign-in in this browser. They don’t sync between devices. Use a private browser profile, not a shared or public computer. Clearing site data removes these records.</p>
    <section class="card"><h2>${esc(fullName(S.user))}</h2><p>${S.user.jobs.length} tracked jobs · ${S.user.resumes.length} résumés</p>
      <div class="row">${button('person','＋ Add another person')}${button('backup','Export data')}${button('deletePerson','Delete profile','danger')}</div>
      <p class="muted">Exports contain personal details, saved answers and job history in plain text. Keep them private. Résumé files are not included.</p>
      <label class="f"><span>Import an AutoApply device export</span><input type="file" id="restoreFile" accept="application/json,.json"></label>
    </section>
    <section class="card"><h2>Previous profiles</h2>
      <p>Restore any profiles and tracked jobs your account is allowed to see from the previous backup. Restoring adds missing copies without overwriting your device profiles or submitting any jobs.</p>
      ${button('restorePrevious','Check for saved profiles')}
      <p class="muted">A backup doesn’t include downloadable résumé files. Add those in Résumés. New edits and the application queue stay in this browser.</p></section>
    <section class="card"><h2>How applications work</h2><p>The queue checks listings and prepares your saved information on this device. On supported public Worklittle forms, review details and approve a direct submission. Other employers require you to finish on their website. Your profile isn’t shared with the job index.</p>
    ${tabButton('mail','Email verification')}${tabButton('queue','Open queue')}</section>`;
  $('#restoreFile').onchange = async event=>{
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 12*1024*1024) throw new Error('This export is too large.');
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
  if (!await modal({title:'Export personal information?',body:'This includes your profile, saved answers and job history. Store it privately. The export is not encrypted.',ok:'Download my data'}) || owner !== S.userId) return;
  download(new Blob([JSON.stringify(DeviceData.backup(S.user),null,2)],{type:'application/json'}),'AutoApply-device.json');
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
