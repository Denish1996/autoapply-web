
// Applicant-specific setup. Auth credentials are never part of this form.
const ApplicantSetup = (() => {
  const included = new Set(['firstName','lastName','email','phone','location.city','location.state','location.country',
    'currentTitle','currentCompany','yearsExperience','skills','links.linkedin','links.github','links.portfolio','availability']);
  const fields = profileKeys.filter(([name])=>included.has(name));
  const countryOptions = COUNTRY_INDEX.countries.map(([id,,label])=>[id,label]).sort((a,b)=>a[1].localeCompare(b[1],'en'));
  function savedScreening(profile) {
    const existing = profile.screening || {};
    const val = value => value === 'yes' || value === 'no' ? value : '';
    const countryCode = JobCountries.resolve(existing.countryCode) || '';
    return {countryCode, authorized:countryCode ? val(existing.authorized) : '',
      sponsorship:countryCode ? val(existing.sponsorship) : '', relocation:val(existing.relocation),
      onsite:val(existing.onsite), over18:val(existing.over18)};
  }
  function selector(key,label,current,help='') {
    return `<label class="f"><span>${esc(label)}</span><select name="${key}">
      ${[['','Prefer to answer later'],['yes','Yes'],['no','No']].map(([value,name])=>
        `<option value="${value}" ${value === current ? 'selected':''}>${name}</option>`).join('')}
    </select>${help ? `<small>${esc(help)}</small>` : ''}</label>`;
  }
  function fillGaps(form, suggestion) {
    let count = 0;
    for (const input of form.querySelectorAll('[data-key]')) {
      const value = getPath(suggestion,input.dataset.key);
      if (input.value.trim() || value == null || value === '') continue;
      input.value = Array.isArray(value) ? value.join(', ') : String(value);
      if (input.value) count++;
    }
    return count;
  }
  VIEWS.setup = v => {
    const person = S.user;
    const owner = person.id;
    const revision = person.settingsRevision;
    const loginEmail = S.account?.email || '';
    const defaults = structuredClone(person.profile);
    if (!defaults.email && owner === 'primary') defaults.email = loginEmail;
    const screen = savedScreening(defaults);
    const decisionCountry = screen.countryCode || JobCountries.resolve(defaults.location?.country || '') || '';
    v.innerHTML = `<div class="page-head"><h1>Application setup</h1>${tabButton('jobs','Skip for now','ghost')}</div>
      <p class="sub">Save details once for ${esc(fullName(person))}. Review them before applying. AutoApply keeps these details and files in this browser, separate from your sign-in password.</p>
      <form id="applicationSetup">
        <section class="card"><div class="setup-step">1 · Résumé</div><h2>Use the right résumé</h2>
          <p class="muted">Reuse a file you already saved, or add a PDF or Word résumé. The browser can suggest missing details; you decide what to keep.</p>
          ${person.resumes.length ? `<label class="f"><span>Default résumé</span><select id="setupDefault">${person.resumes.map(file=>
            `<option value="${esc(file.id)}" ${file.isDefault?'selected':''}>${esc(file.name)}</option>`).join('')}</select></label>` : ''}
          <label class="f"><span>Add a résumé (optional)</span><input id="setupFile" type="file" accept=".pdf,.docx"><small>Up to 20 MB. Not uploaded during setup.</small></label>
          <label class="f" id="setupTargetsField" hidden><span>Match this résumé to job titles (optional)</span><input id="setupTargets" maxlength="300" placeholder="e.g. Business Analyst, Data Analyst"></label>
          <p id="setupResumeStatus" class="muted" role="status"></p></section>
        <section class="card"><div class="setup-step">2 · Applicant details</div><h2>Contact and experience</h2>
          <p class="muted">These are the contact details used for applications. You can use your sign-in email or a different email for the person you’re applying for.</p>
          <div class="form">${fields.map(field=>inputFor(field,defaults)).join('')}</div>
          ${loginEmail ? '<button type="button" class="btn sm ghost" id="useAccountEmail">Use my AutoApply email</button>' : ''}</section>
        <section class="card"><div class="setup-step">3 · Screening</div><h2>Common application questions</h2>
          <p class="muted">Leave anything uncertain blank. Work authorization and sponsorship answers are reused only for the chosen country and a matching question.</p>
          <div class="form"><label class="f"><span>Country these work answers apply to</span><select name="workCountry">
            <option value="">Select a country</option>${countryOptions.map(([code,label])=>`<option value="${code}" ${decisionCountry===code?'selected':''}>${esc(label)}</option>`).join('')}
          </select></label>
          ${selector('authorized','Are you legally authorized to work in that country?',screen.authorized)}
          ${selector('sponsorship','Will you now or in the future require visa sponsorship there?',screen.sponsorship)}
          ${selector('relocation','Are you generally willing to relocate?',screen.relocation,'Answer location-specific questions yourself.')}
          ${selector('onsite','Can you work on-site or hybrid in your own city?',screen.onsite,'Used only for jobs in your city.')}
          ${selector('over18','Are you at least 18 years old?',screen.over18)}</div>
          <p class="muted">You can add employer-specific reusable questions under Profile → Saved answers. Never save passwords, verification codes or identity numbers as answers.</p>
        </section>
        <div class="row save-actions"><button class="btn primary" id="saveSetup">Save application profile</button></div>
      </form>`;
    const form = $('#applicationSetup',v);
    const fileField = $('#setupFile',v);
    const report = $('#setupResumeStatus',v);
    const saveButton = $('#saveSetup',v);
    let resume;
    let file;
    let reading = 0;
    $('#useAccountEmail',v)?.addEventListener('click',()=>{
      $('[data-key="email"]',form).value = loginEmail;
      $('[data-key="email"]',form).focus();
    });
    fileField.addEventListener('change',async () => {
      const sequence = ++reading;
      const chosen = fileField.files[0];
      resume = file = null;
      $('#setupTargets',v).value = '';
      $('#setupTargetsField',v).hidden = true;
      if (!chosen) {report.textContent = '';saveButton.disabled = false;return;}
      saveButton.disabled = true;
      report.textContent = 'Reading your résumé in this browser…';
      try {
        const parsed = await ProfileReader.suggest(chosen);
        if (sequence !== reading || !v.isConnected) return;
        const count = fillGaps(form,parsed.profile);
        file = chosen;
        resume = {id:Desk.key(),name:file.name,size:file.size,isDefault:true,
          skills:Array.isArray(parsed.profile.skills) ? parsed.profile.skills.slice(0,60) : []};
        $('#setupTargets',v).value = parsed.targetTitles.join(', ');
        $('#setupTargetsField',v).hidden = false;
        report.textContent = count ? 'Missing fields were suggested from the résumé. Please check them below.' : 'Résumé is ready to save. Check your details below.';
      } catch (error) {
        if (sequence !== reading || !v.isConnected) return;
        fileField.value = '';
        report.textContent = error.message;
      } finally { if (sequence === reading) saveButton.disabled = false; }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (owner !== S.userId || saveButton.disabled) return;
      const profile = collect(form,person.profile);
      const values = new FormData(form);
      const countryCode = JobCountries.resolve(values.get('workCountry') || '');
      if (!countryCode && (values.get('authorized') || values.get('sponsorship'))) {
        toast('Choose the country for your work authorization and sponsorship answers.',true);
        form.elements.workCountry.focus();
        return;
      }
      profile.screening = savedScreening({screening:{countryCode,authorized:values.get('authorized'),
        sponsorship:values.get('sponsorship'),relocation:values.get('relocation'),onsite:values.get('onsite'),over18:values.get('over18')}});
      const savedFile = file;
      const next = resume && {...resume,targetTitles:csvWords($('#setupTargets',v).value)};
      const chosenDefault = next?.id || $('#setupDefault',v)?.value;
      saveButton.disabled = true;
      try {
        await editSettings((current,storage)=>{
          current.profile = profile;
          current.setupDone = true;
          if (next && savedFile) {
            current.resumes.push(next);
            storage.put(next.id,savedFile);
          }
          if (chosenDefault) current.resumes.forEach(file=>{file.isDefault = file.id === chosenDefault;});
        },!!savedFile,revision);
        if (!v.isConnected || owner !== S.userId) return;
        toast('Application profile saved. Nothing was sent to an employer.');
        visit('jobs');
      } catch (error) {fail(error);saveButton.disabled = false;}
    });
  };
  return {savedScreening};
})();
