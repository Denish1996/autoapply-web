// Import is opt-in. No requests to a previous account on boot or in the queue.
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
        postedAt:row.postedAt,application_deadline:row.application_deadline});
      if (seen.has(item.identity)) continue;
      seen.add(item.identity);
      const state = row.state || row.status;
      item.imported = true;
      if (state === 'submitted') {
        item.state = 'submitted';
        item.stage = STAGES.some(([key])=>row.stage === key) ? row.stage : 'applied';
        const time = new Date(row.submittedAt).getTime();
        if (time && Number.isFinite(time)) item.submittedAt = time;
        item.note = 'Previously recorded as submitted.';
      } else if (['check','sending','applying','opened','approved','failed'].includes(state)) {
        item.state = 'check';
        item.note = 'Check what happened on the employer site before continuing.';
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
    const jobs = person.jobs.map(({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt})=>
      ({url,title,company,location,state,postedAt,application_deadline,submittedAt,stage,verifyAt}));
    return {format:'autoapply-device-v2',profile,answers,search,jobs};
  }
  async function offer(raw) {
    const next = fromRecord(raw);
    const owner = S.userId;
    const confirmed = await modal({title:'Import as a new device profile?',
      body:`<p><b>${esc(fullName(next))}</b> · ${next.jobs.length} tracked jobs. Other profiles are unchanged. Anyone using this browser can view the copy.</p>
        <p>The queue can prepare saved jobs after import. Nothing will be submitted. Add your résumé file again in Résumés.</p>`,ok:'Import profile'});
    if (!confirmed || owner !== S.userId) return;
    const imported = await Desk.change(next.id,p=>{ Object.assign(p,next); },{create:true});
    showPerson(imported);
    visit(next.jobs.length ? 'queue':'profile');
    toast('Imported on this device. Remember to add your résumé.');
  }
  // Read only the legacy mirror visible to the account under its existing RLS
  // policy. The login is used in memory for this import, never in a worker.
  async function snapshot(email,password) {
    const settings = await fetch('./config.json',{cache:'no-store',credentials:'omit',redirect:'error'}).then(r=>r.json());
    const cfg = settings.supabase;
    if (cfg?.url !== 'https://jdutqshpzradjktoiwfh.supabase.co') throw new Error('The previous account service is not configured.');
    const options = {credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'};
    const response = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`,{
      ...options,method:'POST',headers:{apikey:cfg.anonKey,'content-type':'application/json'},
      signal:AbortSignal.timeout(16000),body:JSON.stringify({email,password})
    });
    if (!response.ok) throw new Error('Sign-in failed. Use the email and password for your previous backup.');
    const {access_token} = await response.json();
    if (!access_token) throw new Error('No authorized backup session.');
    const fields = 'select=workspace,key,data,updated_at&key=in.(summary,feed:saved,jobs:applications)';
    const records = await fetch(`${cfg.url}/rest/v1/autoapply_mirror?${fields}`,{
      ...options,headers:{apikey:cfg.anonKey,authorization:`Bearer ${access_token}`},signal:AbortSignal.timeout(20000)
    });
    if (!records.ok) throw new Error('Couldn’t load your saved profile. Your device data is unchanged.');
    const groups = new Map();
    for (const row of await records.json()) {
      if (!groups.has(row.workspace)) groups.set(row.workspace,new Map());
      groups.get(row.workspace).set(row.key,row);
    }
    const copies = [];
    for (const group of groups.values()) {
      const summary = group.get('summary');
      if (!summary?.data?.profile) continue;
      const applications = group.get('jobs:applications')?.data || [];
      const saved = group.get('feed:saved')?.data?.rows || [];
      const jobs = [...applications,...saved];
      copies.push({...summary.data,jobs,when:displayDate(summary.updated_at)});
    }
    return copies;
  }
  return {offer,backup,fromRecord,snapshot};
})();
VIEWS.device = v => {
  v.innerHTML = `<h1>Device data</h1><p class="sub">Your profiles and queue are stored in this browser. They don’t sync between devices. Use a private browser profile, not a shared or public computer. Clearing site data removes these records.</p>
    <section class="card"><h2>${esc(fullName(S.user))}</h2><p>${S.user.jobs.length} tracked jobs · ${S.user.resumes.length} résumés</p>
      <div class="row">${button('person','＋ Add another person')}${button('backup','Export data')}${button('deletePerson','Delete profile','danger')}</div>
      <p class="muted">Exports contain personal details, saved answers and job history in plain text. Keep them private. Résumé files are not included.</p>
      <label class="f"><span>Import an AutoApply device export</span><input type="file" id="restoreFile" accept="application/json,.json"></label>
    </section>
    <section class="card"><h2>Import previous account</h2>
      <p>If your previous account had a Supabase backup, you can copy its last saved profile, queue and tracker. This is optional and reads only your authorized backup. Stop any old scheduled runs separately.</p>
      <details id="previousAccount"><summary>Sign in to import a backup</summary>
      <form id="importOld"><div class="form">
        <label class="f"><span>Previous account email</span><input type="email" id="oldEmail" autocomplete="username" required></label>
        <label class="f"><span>Account password</span><input id="oldPassword" type="password" autocomplete="current-password" required></label></div>
        <p class="muted">For your previous AutoApply account, not your email or employer password. Only sent to your existing Supabase sign-in service.</p>
        <button class="btn primary" id="importStart">Find my backup</button><p id="importStatus" role="status"></p>
      </form></details></section>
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
  $('#importOld').onsubmit = async event => {
    event.preventDefault();
    const btn = $('#importStart');
    const output = $('#importStatus');
    const user = $('#oldEmail').value.trim();
    const password = $('#oldPassword');
    if (!navigator.onLine) return toast('Reconnect to import your backup.',true);
    btn.disabled = true;
    output.textContent = 'Looking for your authorized backup…';
    try {
      const request = DeviceData.snapshot(user,password.value);
      password.value = '';
      const copies = await request;
      if (!output.isConnected) return;
      output.textContent = copies.length ? 'Select the profile to import:' : 'No previous backup found for this account.';
      for (const copy of copies) {
        const choose = document.createElement('button');
        choose.type = 'button';
        choose.className = 'btn';
        choose.textContent = `${fullName(copy)} · ${copy.when}`;
        choose.onclick = ()=>DeviceData.offer(copy).catch(fail);
        output.append(choose);
      }
    } catch (error) { output.textContent = error.message; }
    finally { btn.disabled = false; }
  };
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
  localStorage.removeItem(`aa.v2.feed.${owner}`);
  localStorage.removeItem(`aa.v2.tab.${owner}`);
  location.reload();
};
