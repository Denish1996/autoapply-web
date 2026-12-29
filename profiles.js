// The applicant's own pages: Profile, Personal info, Job preferences and Settings.
// Everything on them is stored in this browser only.
const autocomplete = {firstName:'given-name',lastName:'family-name',email:'email',phone:'tel',
  'location.city':'address-level2','location.country':'country-name','location.state':'address-level1',
  'location.address':'street-address','location.postalCode':'postal-code',currentCompany:'organization',currentTitle:'organization-title'};
const PROFILE_SECTIONS = [
  ["Contact", "Used on every application.", [
    ["firstName", "First name"], ["lastName", "Last name"], ["preferredName", "Preferred name"], ["pronouns", "Pronouns"], ["email", "Application email", "email", "An inbox you can check while applying"],
    ["phone", "Phone", "tel"]]],
  ["Address", "Some employers ask for all of it.", [
    ["location.address", "Street address"], ["location.city", "City"], ["location.state", "Province or state"],
    ["location.postalCode", "Postal code"], ["location.country", "Country"], ["location.display", "How to show your location", "text", "For example Toronto, ON, Canada"]]],
  ["Links", "", [["links.linkedin", "LinkedIn"], ["links.github", "GitHub"], ["links.portfolio", "Portfolio or website"]]],
  ["Work and education", "Your full history is kept under Work history.", [
    ["currentTitle", "Current or last job title"], ["currentCompany", "Current or last company"], ["yearsExperience", "Years of experience", "num"], ["skills", "Skills", "list", "Separate them with commas"],
    ["education.school", "School"], ["education.degree", "Degree"], ["education.field", "Field of study"], ["education.graduationYear", "Graduation year"]]],
  ["Availability and pay", "Given only when a form asks.", [
    ["availability", "Notice period or start date"], ["salaryExpectation", "Salary expectation"],
    ["howDidYouHear", "How did you hear about us?"]]]
];
const getPath = (o, k) => k.split(".").reduce((x, p) => x?.[p], o);
function inputFor([key, label, type = "text", help], profile = S.user.profile) {
  const val = getPath(profile, key);
  const h = help ? `<small>${esc(help)}</small>` : "";
  if (type === "list") return `<label class="f wide"><span>${esc(label)}</span><input maxlength="3000" autocomplete="${autocomplete[key] || 'off'}" data-key="${key}" data-type="list" value="${esc((val ?? []).join(", "))}">${h}</label>`;
  return `<label class="f"><span>${esc(label)}</span><input maxlength="600" autocomplete="${autocomplete[key] || 'off'}" data-key="${key}" data-type="${type === "num" ? "num" : "str"}" type="${type === "num" ? "number" : type === "email" ? "email" : type === "tel" ? "tel" : "text"}" value="${esc(val ?? "")}">${h}</label>`;
}
/** The profile with what these fields say. edited: only the ones that were changed. The rest may be newer than the page. */
function collect(root, base, {edited = false} = {}) {
  const out = structuredClone(base);
  root.querySelectorAll("[data-key]").forEach((el) => {
    if (edited && el.value === el.defaultValue) return;
    const path = el.dataset.key.split(".");
    let o = out; for (const p of path.slice(0, -1)) o = o[p] ??= {};
    const t = el.dataset.type; const last = path.at(-1);
    o[last] = t === "list" ? el.value.split(",").map((s) => s.trim()).filter(Boolean) : t === "num" ? (el.value === "" ? null : Number(el.value)) : (el.value === "" ? null : el.value);
  });
  return out;
}

const profileKeys = PROFILE_SECTIONS.flatMap(([, ,fields])=>fields);
const csvWords = value => [...new Set(value.split(',').map(s=>s.trim()).filter(Boolean))];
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

// ---- how much AutoApply does by itself ----
const automation = [
  ['oneClick','Fill in and send when I press Autopilot','From your profile, résumé and saved answers. It asks only when one is missing. “Why this job?” questions use text from that job’s cover letter.'],
  ['autoSubmit','Press Submit on employers’ own pages','Once every required field is filled and no security check is left.'],
  ['autopilot','Find jobs and apply by itself','While AutoApply is open, to confirmed-open jobs that match your roles and preferences, up to the daily limit.'],
  ['tailor','Make a résumé for each job','Puts the points and skills that fit first. Uses only what is in your work history, word for word.'],
  ['checkResume','Show me each résumé before it is sent','Applications wait until you approve it.']
];
// These two are on until someone turns them off. The others are off until they are turned on.
const standard = new Set(['tailor','checkResume']);
const isOn = (person, id) => person[id] ?? standard.has(id);
const switches = (person, ids) => automation.filter(([id])=>ids.includes(id)).map(([id,label,help])=>
  `<label class="switch"><span>${label}<small>${help}</small></span><input type="checkbox" role="switch" data-auto="${id}" ${isOn(person,id) ? 'checked' : ''}></label>`).join('');
/** Saves one switch. Autopilot needs the first one, so they move together. */
async function setAuto(id, on) {
  await Desk.change(S.userId,person => {
    person[id] = on;
    if (id === 'autopilot' && on) person.oneClick = true;
    if (id === 'oneClick' && !on) person.autopilot = false;
    ownFiles(person);
  });
  DeviceQueue.wake();
}
document.addEventListener('change',event => {
  const {auto} = event.target.dataset || {};
  if (auto && automation.some(([id]) => id === auto)) setAuto(auto,event.target.checked).catch(fail);
});
/** With tailoring off, applications that waited for a look go on with the applicant's own file. */
function ownFiles(person) {
  if (person.tailor !== false) return;
  for (const job of person.jobs) if (job.state === 'tailored') {
    Object.assign(job,{state:'queued',note:'',updated:Date.now()});
    if (!person.batch.includes(job.id)) person.batch.push(job.id);
  }
}

// ---- the left side shared by the three profile pages ----
const STATUSES = [['active','Actively looking'],['open','Open to offers'],['off','Not looking']];
const ProfilePage = (() => {
  let unfolded = null;
  function side(tab) {
    const person = S.user, profile = person.profile;
    const {parts,percent} = Setup.strength(person);
    const open = unfolded ?? percent < 100;
    const role = [profile.currentTitle,profile.currentCompany].filter(Boolean).join(' at ');
    const link = (id, icon, name, text) => `<button type="button" class="pf-link ${tab === id ? 'on' : ''}" data-tab="${id}" ${tab === id ? 'aria-current="page"' : ''}>${icon}<span>${name}<small>${text}</small></span>${ICON.right}</button>`;
    return `<section class="card pf-id"><div class="face" aria-hidden="true">${esc(initials(profile))}</div><h2>${esc(fullName(person))}</h2><p class="muted">${esc(role || 'Add your current role')}</p>
        <div class="status"><small class="muted" style="display:block;margin-bottom:5px">Job search status</small><select id="searchStatus" aria-label="Job search status">${STATUSES.map(([id,name]) => `<option value="${id}" ${(person.status || 'active') === id ? 'selected' : ''}>${name}</option>`).join('')}</select></div>
        <div class="pf-links"><h3>My career hub</h3>${link('profile',ICON.pencil,'Profile','Experience, education, skills')}${link('personal',ICON.id,'Personal info','Contact details and screening')}${link('preferences',ICON.jobs,'Job preferences','Refine your job search')}${link('answers',ICON.clipboard,'Saved answers','What employers asked you')}</div></section>
      ${Plans.card()}
      <section class="card"><h2>My profile strength</h2><p class="muted">${percent === 100 ? 'Everything is there.' : percent >= 70 ? 'Nearly there. The rest saves you questions later.' : 'The more is filled in, the fewer questions you get.'}</p>
        <div class="strength"><span class="meter" role="img" aria-label="${percent}%"><i style="width:${percent}%"></i></span>${percent}%<button type="button" class="icon-btn line" id="strengthFold" aria-expanded="${open}" aria-label="Show the list">${open ? ICON.up : ICON.down}</button></div>
        <div class="strength-list" ${open ? '' : 'hidden'}>${parts.map(part => `<button type="button" data-tab="${part.tab}" class="${part.done ? 'done' : ''}">${part.done ? ICON.checked : ICON.plus}<span>${part.title}</span><i>+${part.points}%</i></button>`).join('')}</div></section>`;
  }
  /** Draws a profile page. main returns the right side and runs again after every change. */
  function show(view, tab, main, {still = false} = {}) {
    view.className = '';
    view.innerHTML = `<div class="profile ${tab === 'profile' ? '' : 'pf-page'}"><button type="button" class="btn sm ghost pf-back" data-tab="profile">${ICON.left} Profile</button><aside class="pf-side" id="pfSide"></aside><div class="pf-main" id="pfMain"></div></div>`;
    const draw = () => {
      if (!view.isConnected || S.tab !== tab) return;
      if (!$('#pfSide').contains(document.activeElement?.closest('select'))) paintMarkup($('#pfSide'),side(tab));
      if (!still || !$('#pfMain').childElementCount) paintMarkup($('#pfMain'),main());
    };
    view.addEventListener('click',event => {
      if (!event.target.closest('#strengthFold')) return;
      unfolded = $('.strength-list').hidden;
      draw();
    });
    view.addEventListener('change',event => {
      if (event.target.id !== 'searchStatus') return;
      const status = event.target.value;
      event.target.blur();
      Desk.change(S.userId,person => { person.status = status; }).then(() => { if (status === 'off') toast('Autopilot no longer looks for jobs by itself.'); }).catch(fail);
    });
    S.onChange = draw;
    draw();
  }
  /** A card with its pencil. */
  const card = (title, body, {edit = '', tab = '', hint = ''} = {}) => `<section class="card pf-card"><h2>${title}</h2>${hint ? `<p class="muted">${hint}</p>` : ''}
    ${edit ? `<button type="button" class="icon-btn line" data-edit="${edit}" aria-label="Edit: ${title}" title="Edit">${ICON.pencil}</button>` : tab ? `<button type="button" class="icon-btn line" data-tab="${tab}" aria-label="Edit: ${title}" title="Edit">${ICON.pencil}</button>` : ''}${body}</section>`;
  return {show,card};
})();

VIEWS.profile = view => {
  const {card} = ProfilePage;
  ProfilePage.show(view,'profile',() => {
    const person = S.user, profile = person.profile, history = profile.history?.at ? profile.history : null;
    const span = item => ResumeTailor.dates(item);
    const line = (main, sub, dates, extra = '') => `<div><b>${esc(main || '')}</b>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}${dates ? `<small class="muted">${esc(dates)}</small>` : ''}${extra}</div>`;
    const none = text => `<p class="muted" style="margin-top:8px">${text}</p>`;
    const links = Object.entries(profile.links || {}).filter(([,value]) => value);
    const data = ApplicationKit.fields(person);
    return `${historyPrompt(person)}
      ${card('About you',`<dl class="facts">${[['Role',[profile.currentTitle,profile.currentCompany].filter(Boolean).join(' at ')],['Experience',profile.yearsExperience != null ? `${profile.yearsExperience} years` : ''],['Location',data.location],['Email',data.email],['Phone',data.phone],['Links',links.map(([name]) => ({linkedin:'LinkedIn',github:'GitHub',portfolio:'Portfolio'}[name] || name)).join(', ')]].map(([name,value]) => `<div><dt>${name}</dt><dd>${esc(value) || '<span class="muted">Not set</span>'}</dd></div>`).join('')}</dl>`,{tab:'personal'})}
      ${card('Experience',history?.work?.length ? `<div class="timeline">${ResumeTailor.newest(history.work).map(job => line(job.title,[job.company,job.location].filter(Boolean).join(' · '),span(job),job.points?.length ? `<small class="muted">${plural(job.points.length,'point')}</small>` : '')).join('')}</div>` : none('Read from your résumé, then checked by you once.'),{tab:'history'})}
      ${card('Education',history?.schools?.length ? `<div class="timeline">${ResumeTailor.newest(history.schools).map(study => line([study.degree,study.field].filter(Boolean).join(', ') || study.school,study.degree ? study.school : '',span(study))).join('')}</div>` : profile.education?.school ? `<div class="timeline">${line(profile.education.degree || profile.education.school,profile.education.degree ? profile.education.school : '',profile.education.graduationYear || '')}</div>` : none('Not set.'),{tab:'history'})}
      ${card('Skills',profile.skills?.length ? `<div class="chips" style="margin-top:12px">${profile.skills.map(skill => `<span class="chip">${esc(skill)}</span>`).join('')}</div>` : none('Not set.'),{tab:'history'})}
      ${history?.certificates?.length || history?.languages?.length ? card('Certificates and languages',`<div class="chips" style="margin-top:12px">${[...history.certificates,...history.languages].map(text => `<span class="chip">${esc(text)}</span>`).join('')}</div>`,{tab:'history'}) : ''}
      ${card('Résumés',person.resumes.length ? `<div class="task-list" style="margin-top:4px">${person.resumes.map(file => `<div class="task">${ICON.resumes}<div class="what"><b>${esc(file.name)}</b><small>${esc(file.targetTitles.join(' · ') || 'All job titles')}</small></div>${file.isDefault ? '<span class="chip accent">Default</span>' : ''}</div>`).join('')}</div>` : none('Add one to fill in forms and find matches.'),{tab:'documents'})}`;
  });
};

VIEWS.personal = view => {
  const person = S.user, owner = person.id;
  const loginEmail = S.account?.email || '';
  const screen = ApplicantSetup.savedScreening(person.profile);
  const country = screen.countryCode || JobCountries.resolve(person.profile.location?.country || '') || '';
  const ask = (key, label, help = '') => `<label class="f"><span>${label}</span><select name="${key}">${[['','Ask me each time'],['yes','Yes'],['no','No']].map(([value,name]) => `<option value="${value}" ${value === screen[key] ? 'selected' : ''}>${name}</option>`).join('')}</select>${help ? `<small>${help}</small>` : ''}</label>`;
  const card = (title, text, body) => `<section class="card"><h2>${title}</h2>${text ? `<p class="muted">${text}</p>` : ''}${body}</section>`;
  ProfilePage.show(view,'personal',() => `<form id="personalForm" class="stack">
      ${PROFILE_SECTIONS.map(([title,text,fields],i) => card(title,text,`<div class="form" style="margin-top:14px">${fields.map(field => inputFor(field,person.profile)).join('')}</div>${i === 0 && loginEmail && person.profile.email !== loginEmail ? '<button type="button" class="link" id="useAccountEmail" style="margin-top:10px">Use my AutoApply email</button>' : ''}${i === 3 ? `<p style="margin-top:12px">${linkTo('history','Open work history')}</p>` : ''}`)).join('')}
      ${card('Screening questions','Leave anything uncertain open. Work permit answers are reused only for the chosen country and a matching question.',`<div class="form" style="margin-top:14px"><label class="f"><span>Country these work answers apply to</span><select name="countryCode"><option value="">Select a country</option>${ApplicantSetup.countries.map(([code,label]) => `<option value="${code}" ${country === code ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
          ${ask('authorized','Are you legally authorized to work there?')}${ask('sponsorship','Will you now or later need visa sponsorship there?')}${ask('relocation','Are you generally willing to relocate?')}${ask('onsite','Can you work on-site in your own city?')}${ask('over18','Are you at least 18 years old?')}</div>
          <label class="f" style="margin-top:14px"><span>Employers you have worked for</span><input name="pastEmployers" maxlength="300" placeholder="Acme, Northwind" value="${esc(screen.pastEmployers)}"><small>Answers “Have you worked for us before?”. Write “None” if this is your first job.</small></label>
          <div class="checks"><label class="check"><input type="checkbox" name="consent" ${screen.consent ? 'checked' : ''}><span>Agree to privacy notices and application terms for me<small>Only what an application requires. Marketing, background checks and signatures stay with you.</small></span></label>
            <label class="check"><input type="checkbox" name="eeo" ${screen.eeo ? 'checked' : ''}><span>Answer voluntary diversity questions with “Prefer not to say”<small>Gender, ethnicity, veteran and disability questions.</small></span></label></div>`)}
      ${card('Employer accounts','Some employers need an account. AutoApply fills their sign-up page with your application email and this password.',`<label class="f" style="margin-top:14px;max-width:360px"><span>Password for employer accounts</span><input type="password" name="employerPassword" maxlength="72" autocomplete="new-password" placeholder="Not saved"><small>Leave blank to keep it unchanged.</small></label>
          <p class="fine" style="margin-top:10px">Encrypted in this browser only and never in backups. Many employers want 8 or more characters with upper and lower case, a number and a symbol.</p><button type="button" class="link" id="dropVault" hidden>Remove saved password</button>`)}
      <section class="card row">${ICON.clipboard}<span style="flex:1"><b>Saved answers</b><br><small class="muted">${person.answers.length ? `${plural(person.answers.length,'question')} that employers asked, with your answers.` : 'Answers you give on forms are kept here.'}</small></span>${tabButton('answers','Open')}</section>
      <div class="row save-actions sticky-save"><button class="btn primary" id="savePersonal">Save personal info</button><span class="fine">Never add verification codes or government ID numbers.</span></div></form>`,{still:true});
  const form = $('#personalForm',view), password = form.elements.employerPassword;
  const paintVault = async () => {
    const saved = await Vault.has().catch(()=>false);
    if (!form.isConnected) return;
    password.placeholder = saved ? 'Saved' : 'Not saved';
    $('#dropVault',view).hidden = !saved;
  };
  paintVault();
  form.onclick = event => {
    if (event.target.closest('#useAccountEmail')) {
      $('[data-key="email"]',form).value = loginEmail;
      Unsaved.mark(form);
    }
    if (event.target.closest('#dropVault')) Vault.clear().then(() => toast('Password removed from this browser.')).then(paintVault).catch(fail);
  };
  Unsaved.watch(form);
  form.onsubmit = async event => {
    event.preventDefault();
    if (owner !== S.userId) return;
    const values = new FormData(form);
    const countryCode = JobCountries.resolve(values.get('countryCode') || '');
    if (!countryCode && (values.get('authorized') || values.get('sponsorship'))) {
      toast('Choose the country for your work permit answers.',true);
      return form.elements.countryCode.focus();
    }
    const send = $('#savePersonal',form);
    send.disabled = true;
    try {
      await editSettings(current => {
        current.profile = collect(form,current.profile,{edited:true});
        current.profile.screening = ApplicantSetup.savedScreening({screening:{...Object.fromEntries(['authorized','sponsorship','relocation','onsite','over18','pastEmployers'].map(key => [key,values.get(key)])),
          countryCode,consent:values.has('consent') ? 'agree' : '',eeo:values.has('eeo') ? 'decline' : ''}});
        current.setupDone = true;
      });
      if (password.value) await Vault.save(password.value);
      Unsaved.clear();
      toast('Saved on this device.');
      if (view.isConnected && S.tab === 'personal') render();
    } catch (error) {
      fail(error);
      send.disabled = false;
    }
  };
};

// ---- what the applicant is looking for ----
const Wants = (() => {
  const save = change => Desk.change(S.userId,person => { change(person.search,person); }).then(() => DeviceQueue.wake());
  const picks = (name, options, chosen) => `<div class="pick-chips start" data-picks="${name}">${options.map(([id,label]) => `<button type="button" class="pick" data-pick-id="${esc(id)}" aria-pressed="${chosen.includes(id)}">${esc(label)}</button>`).join('')}</div>`;
  /** Buttons that stay pressed. With a limit, one more press lets go of the oldest. */
  function wirePicks(root, limits = {}) {
    root.addEventListener('click',event => {
      const item = event.target.closest('[data-pick-id]');
      if (!item) return;
      const group = item.closest('[data-picks]'), limit = limits[group.dataset.picks];
      const on = item.getAttribute('aria-pressed') !== 'true';
      if (on && limit) {
        const now = [...group.querySelectorAll('[aria-pressed=true]')].sort((a,b) => (a.at || 0) - (b.at || 0));
        while (now.length >= limit) now.shift().setAttribute('aria-pressed','false');
      }
      item.at = Date.now();
      item.setAttribute('aria-pressed',String(on));
    });
  }
  const chosenIn = (root, name) => [...root.querySelectorAll(`[data-picks="${name}"] [aria-pressed=true]`)].map(item => item.dataset.pickId);
  return {picks,wirePicks,chosenIn,save};
})();
VIEWS.preferences = view => {
  const person = S.user, owner = person.id, {search} = person;
  let places = startPlaces(person);
  const {picks,chosenIn} = Wants;
  const card = (title, body, hint = '') => `<section class="card pf-card"><h2>${title}</h2>${hint ? `<p class="muted">${hint}</p>` : ''}<div class="wants">${body}</div></section>`;
  const group = (label, body) => `<div class="want"><span class="label">${label}</span>${body}</div>`;
  const placeChips = () => places.length ? places.map(place => `<span class="chip place">${ICON.pin}${esc(Places.long(place))}<button type="button" data-drop-place="${esc(place)}" aria-label="Remove ${esc(Places.long(place))}">×</button></span>`).join('') : '<span class="muted">Anywhere</span>';
  const ownTitles = ownRoles(person).slice(0,4).join(', ');
  ProfilePage.show(view,'preferences',() => `<form id="wantsForm" class="stack" novalidate>
      ${card('What do you value in a new role?',picks('values',JobFacts.VALUES,person.values || []),'Up to 3. Postings that mention them come first.')}
      ${card('What kinds of roles are you interested in?',`<label class="f"><span>Job titles</span><input name="roles" maxlength="300" placeholder="${esc(ownTitles || 'Business Analyst, Project Coordinator')}" value="${esc(search.keywords.join(', '))}"><small>Separate titles with commas.${ownTitles ? ' Empty means the titles in your profile and résumé.' : ''}</small></label>${group('Or whole fields. Used when no title is given.',picks('categories',JobFacts.CATEGORIES,search.categories || []))}`)}
      ${card('Where would you like to work?',`<div class="chips" id="wantPlaces">${placeChips()}</div><button type="button" class="btn sm" id="addPlace" aria-haspopup="dialog">${ICON.plus} Add or change places</button>`)}
      ${card('What type of roles are you looking for?',group('Employment type',picks('types',EMP,search.types || [])) + group('Level, up to 2',picks('levels',JobFacts.LEVELS,search.levels || [])) + group('Work arrangement',picks('workplace',STYLES,search.workplace || [])))}
      ${card('What should it pay?',`<div class="row pay"><label class="f"><span>At least</span><input type="number" min="0" name="pay" inputmode="numeric" placeholder="Any" value="${search.minPay || ''}"></label><label class="f"><span>Per</span><select name="per"><option value="YEAR">year</option><option value="HOUR" ${search.payPer === 'HOUR' ? 'selected' : ''}>hour</option></select></label></div>`,'In the currency of the posting. With an amount set, Matches shows only jobs that state their pay.')}
      ${card('What should be left out?',`<label class="f"><span>Words in the title, company or place</span><input name="terms" maxlength="600" placeholder="senior, commission" value="${esc(search.titleExclude.join(', '))}"></label><label class="f"><span>Employers</span><textarea name="employers" rows="2" maxlength="6000">${esc(search.skipCompanies.join(', '))}</textarea></label>${person.hidden.length ? `<p>${button('restore',`Bring back ${plural(person.hidden.length,'hidden job')}`)}</p>` : ''}`,'Separate them with commas.')}
      ${card('How close should a title be?',`<label class="f short"><span>Smallest title match (%)</span><input name="fit" type="number" min="1" max="100" required value="${search.minScore}"></label>`,'Autopilot applies by itself only from this match up, and never below 65%.')}
      <section class="card row">${ICON.clipboard}<span style="flex:1"><b>Answers for application forms</b><br><small class="muted">What AutoApply fills in when employers ask. ${person.answers.length ? `${plural(person.answers.length,'question')} saved.` : ''}</small></span>${tabButton('answers','Open')}</section>
      <div class="row save-actions sticky-save"><button class="btn primary" id="saveWants">Save preferences</button><button type="button" class="btn ghost" id="undoWants" hidden>Undo changes</button><span class="fine" id="wantsState" role="status"></span></div></form>`,{still:true});
  const form = $('#wantsForm',view), {elements} = form;
  Wants.wirePicks(form,{values:3,levels:2});
  const changed = on => {
    $('#undoWants',form).hidden = !on;
    $('#wantsState',form).textContent = on ? 'Not saved yet' : '';
  };
  Unsaved.watch(form,changed);
  form.addEventListener('click',event => {
    const drop = event.target.closest('[data-drop-place]')?.dataset.dropPlace;
    if (event.target.closest('[data-pick-id]')) Unsaved.mark(form);
    event.target.closest('[data-do="restore"]')?.parentElement.remove();
    if (drop) {
      places = places.filter(place => place !== drop);
      $('#wantPlaces',form).innerHTML = placeChips();
      Unsaved.mark(form);
    }
    if (event.target.closest('#undoWants')) {
      Unsaved.clear();
      render();
    }
    const add = event.target.closest('#addPlace');
    if (add) PlacePicker.open(add,{places,home:Places.read(places[0] || '')?.code || '',changed:next => {
      places = next;
      $('#wantPlaces',form).innerHTML = placeChips();
      Unsaved.mark(form);
    }});
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (owner !== S.userId) return;
    const fit = elements.fit.valueAsNumber;
    if (!(fit >= 1 && fit <= 100)) {
      toast('The smallest title match is a number from 1 to 100.',true);
      return elements.fit.focus();
    }
    const send = $('#saveWants',form);
    send.disabled = true;
    try {
      await Wants.save((wants,current) => {
        Object.assign(wants,{keywords:csvWords(elements.roles.value).slice(0,12),categories:chosenIn(form,'categories').slice(0,8),places,types:chosenIn(form,'types'),levels:chosenIn(form,'levels'),workplace:chosenIn(form,'workplace'),
          minPay:Math.max(0,elements.pay.valueAsNumber || 0),payPer:elements.per.value,titleExclude:csvWords(elements.terms.value).slice(0,60),skipCompanies:csvWords(elements.employers.value).slice(0,200),minScore:Math.round(fit)});
        current.values = chosenIn(form,'values');
      });
      Unsaved.clear();
      $('#wantsState',form).textContent = 'Saved';
      toast('Preferences saved.');
    } catch (error) { fail(error); }
    finally { send.disabled = false; }
  };
};
actions.restore = async () => {
  await Desk.change(S.userId,p=>{ p.hidden = p.hidden.filter(id => p.jobs.some(job => JobSearch.identity(job) === id)); });
  toast('Hidden jobs are back.');
};

VIEWS.settings = view => {
  view.className = 'page narrow';
  const draw = () => {
    if (!view.isConnected || S.tab !== 'settings') return;
    const person = S.user;
    paintMarkup(view,`<h1>Settings and data</h1><p class="sub">Signed in as ${esc(S.account?.email || '')}</p><div class="stack">
      <section class="card"><h2>Applying</h2>${switches(person,automation.map(([id]) => id).filter(id => id !== 'autoSubmit' || extensionOffered() || Autofill.ready()))}</section>
      <section class="card"><h2>This browser</h2>${'Notification' in window ? `<label class="switch"><span>Alerts on this device<small>When an application is sent or needs you.</small></span><input type="checkbox" role="switch" id="alertSwitch" ${alertsOn() ? 'checked' : ''}></label>` : ''}
        <label class="switch"><span>Company logos<small>Loaded from DuckDuckGo’s icon service by the employer’s web address. Your profile is not sent.</small></span><input type="checkbox" role="switch" id="logoSwitch" ${store.get('aa.logos') === 'off' ? '' : 'checked'}></label></section>
      ${extensionOffered() ? `<section class="card row">${ICON.plug}<span style="flex:1"><b>Browser extension</b><br><small class="muted">${Extension.connected() ? `Connected, version ${esc(Extension.info().version)}` : 'Fills in forms on employers’ own websites'}</small></span>${tabButton('extension','Open')}</section>` : ''}
      <section class="card row">${ICON.bookmark}<span style="flex:1"><b>Autofill button</b><br><small class="muted">A bookmark that fills in employers’ forms. Works on phones too.</small></span>${tabButton('autofill',Autofill.ready() ? 'Open' : 'Set up')}</section>
      ${DeviceData.section(person)}
      <section class="card row"><span style="flex:1"><b>Account</b><br><small class="muted">Your profile stays in this browser when you sign out.</small></span><button type="button" class="btn sm" data-do="signOut">Sign out</button></section></div>`);
  };
  view.addEventListener('change',event => {
    if (event.target.id === 'alertSwitch') actions.alerts().catch(fail);
    if (event.target.id === 'logoSwitch') {
      store.set('aa.logos',event.target.checked ? 'on' : 'off');
      renderMenu();
    }
    if (event.target.id === 'restoreFile') DeviceData.readFile(event.target.files[0]).catch(fail).finally(() => { event.target.value = ''; });
  });
  S.onChange = draw;
  draw();
};
