// The first minutes: a few questions, one at a time. Each answer is saved on this device as soon
// as Next is pressed. The password for employer accounts is optional and goes to the encrypted
// Vault, never into the profile.
const ApplicantSetup = (() => {
  const countries = COUNTRY_INDEX.countries.map(([id,,label])=>[id,label]).sort((a,b)=>a[1].localeCompare(b[1],'en'));
  function savedScreening(profile) {
    const existing = profile.screening || {};
    const val = value => value === 'yes' || value === 'no' ? value : '';
    const countryCode = JobCountries.resolve(existing.countryCode) || '';
    return {countryCode, authorized:countryCode ? val(existing.authorized) : '',
      sponsorship:countryCode ? val(existing.sponsorship) : '', relocation:val(existing.relocation),
      onsite:val(existing.onsite), over18:val(existing.over18),
      consent:existing.consent === 'agree' ? 'agree' : '', eeo:existing.eeo === 'decline' ? 'decline' : '',
      pastEmployers:typeof existing.pastEmployers === 'string' ? existing.pastEmployers.trim().slice(0,300) : ''};
  }
  return {savedScreening,countries};
})();

const Onboarding = (() => {
  let root = null, at = 0, file = null, read = null;
  const mark = value => { if (value === null) localStorage.removeItem(Desk.pref('wizard')); else store.set(Desk.pref('wizard'),String(value)); };
  const unfinished = () => store.get(Desk.pref('wizard'));
  /** The country to start with: the profile's, else the region of the browser's language. */
  function home() {
    const own = JobCountries.resolve(S.user.profile.location?.country || '');
    if (own) return own;
    try { return new Intl.Locale(navigator.language).maximize().region || ''; } catch { return ''; }
  }
  const save = (change, blobs = false) => editSettings(change,blobs,S.user.settingsRevision);
  const yesNo = (name, label, value) => `<div><p style="margin-bottom:8px"><b>${label}</b></p><div class="picks two pair" data-picks="${name}">${[['yes','Yes'],['no','No']].map(([id,text]) => `<button type="button" class="pick" data-pick-id="${id}" aria-pressed="${value === id}">${text}</button>`).join('')}</div></div>`;

  const steps = [
    {id:'places',title:'Where do you want to work?',sub:'Pick as many places as you like.',
      html:person => {
        const chosen = new Set(startPlaces(person));
        const groups = Places.groups(home());
        // Places typed earlier are shown in their country too.
        return groups.map(({code,name,places},i) => {
          const more = [...chosen].filter(id => Places.read(id)?.code === code && !places.some(place => place.id === id)).map(id => ({id,label:Places.label(id)}));
          const all = [...places,...more], open = i < 3 || all.some(place => chosen.has(place.id));
          return `<section class="land" data-land="${code}"><button type="button" data-fold aria-expanded="${open}">${esc(name)}${open ? ICON.up : ICON.down}</button><div ${open ? '' : 'hidden'}>
            <label class="check"><input type="checkbox" data-all ${all.every(place => chosen.has(place.id)) ? 'checked' : ''}><span>Select all</span></label>
            <div class="picks two" data-picks="places">${all.map(place => pickPlace(place,chosen.has(place.id))).join('')}</div>
            <div class="combo">${ICON.search}<input type="search" data-find autocomplete="off" placeholder="Search other places in ${esc(name)}" aria-label="Search other places in ${esc(name)}"><div class="pop" hidden></div></div></div></section>`;
        }).join('');
      },
      wire:box => {
        const tick = land => { $('[data-all]',land).checked = [...land.querySelectorAll('[data-pick-id]')].every(item => item.getAttribute('aria-pressed') === 'true'); };
        box.addEventListener('click',event => {
          const land = event.target.closest('[data-land]');
          if (!land) return;
          const fold = event.target.closest('[data-fold]');
          if (fold) {
            const body = fold.nextElementSibling;
            body.hidden = !body.hidden;
            fold.setAttribute('aria-expanded',String(!body.hidden));
            fold.lastElementChild.outerHTML = body.hidden ? ICON.down : ICON.up;
          }
          const add = event.target.closest('[data-add-place]');
          if (add) {
            const known = land.querySelector(`[data-pick-id="${CSS.escape(add.dataset.addPlace)}"]`);
            if (known) known.setAttribute('aria-pressed','true');
            else $('[data-picks]',land).insertAdjacentHTML('beforeend',pickPlace({id:add.dataset.addPlace,label:Places.label(add.dataset.addPlace)},true));
            $('[data-find]',land).value = '';
            $('.pop',land).hidden = true;
          }
          setTimeout(() => tick(land),0);
        });
        box.addEventListener('change',event => {
          if (!event.target.matches('[data-all]')) return;
          event.target.closest('[data-land]').querySelectorAll('[data-pick-id]').forEach(item => item.setAttribute('aria-pressed',String(event.target.checked)));
        });
        box.addEventListener('input',event => {
          if (!event.target.matches('[data-find]')) return;
          const land = event.target.closest('[data-land]'), list = $('.pop',land);
          const found = Places.search(event.target.value,land.dataset.land);
          list.hidden = !found.length;
          list.innerHTML = found.map(item => `<button type="button" class="mi" data-add-place="${esc(item.id)}">${ICON.pin}<span>${esc(item.label)}</span></button>`).join('');
        });
        box.addEventListener('keydown',event => {
          if (event.key !== 'Enter' || !event.target.matches('[data-find]')) return;
          event.preventDefault();
          event.target.parentElement.querySelector('[data-add-place]')?.click();
        });
      },
      next:async box => {
        const places = Places.clean(Wants.chosenIn(box,'places'));
        await Wants.save(search => { search.places = places; });
      }},
    {id:'resume',title:'Upload your résumé to get matched',sub:'AutoApply finds jobs that fit it and fills in forms from it.',mid:true,
      html:person => `<label class="drop" id="wzDrop"><span class="big">${ICON.upload}</span><b>${person.resumes.length ? 'Choose another file' : 'Upload a file'}</b><span class="muted">PDF or Word, up to 20 MB</span><input type="file" id="wzFile" accept=".pdf,.docx" class="sr"></label>
        <p id="wzRead" role="status" style="margin:14px 0">${person.resumes.length ? `<span class="chip good">${ICON.check}${esc(person.resumes.at(-1).name)}</span>` : ''}</p>
        <p class="note">${ICON.lock}<span><b>Your résumé stays in this browser.</b> It is read here, on your device, and goes only to employers you apply to.</span></p>`,
      skip:'I don’t have a résumé',
      wire:box => {
        const drop = $('#wzDrop',box), field = $('#wzFile',box);
        const take = async chosen => {
          if (!chosen) return;
          const line = $('#wzRead',box), press = $('[data-wz=next]',root);
          press.disabled = true;
          line.textContent = `Reading ${chosen.name}…`;
          try {
            read = await ProfileReader.suggest(chosen);
            file = chosen;
            const found = [read.profile.firstName && `${read.profile.firstName} ${read.profile.lastName || ''}`.trim(),read.profile.currentTitle,WorkHistory.sum(read.history)].filter(Boolean);
            line.innerHTML = `<span class="chip good">${ICON.check}${esc(chosen.name)}</span>${found.length ? `<br><span class="muted">Found ${esc(found.join(' · '))}</span>` : ''}`;
          } catch (error) {
            read = file = null;
            field.value = '';
            line.textContent = error.message;
          }
          if (press.isConnected) press.disabled = false;
        };
        field.onchange = () => take(field.files[0]);
        drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
        drop.ondragleave = () => drop.classList.remove('over');
        drop.ondrop = event => {
          event.preventDefault();
          drop.classList.remove('over');
          take(event.dataTransfer.files[0]);
        };
      },
      next:async () => {
        if (!file || !read) {
          if (S.user.resumes.length) return true;
          toast('Choose your résumé, or go on without one.',true);
          return false;
        }
        const upload = file, found = read;
        await save((person,storage) => {
          const item = {id:Desk.key(),name:upload.name,size:upload.size,isDefault:true,targetTitles:found.targetTitles.slice(0,6),text:found.text || '',skills:Array.isArray(found.profile.skills) ? found.profile.skills.slice(0,60) : []};
          person.resumes.forEach(other => { other.isDefault = false; });
          person.resumes.push(item);
          // Only empty fields are filled. What the applicant typed stays.
          for (const [path] of profileKeys) {
            const value = getPath(found.profile,path);
            const own = getPath(person.profile,path);
            if (value == null || value === '' || own != null && own !== '' && !(Array.isArray(own) && !own.length)) continue;
            const parts = path.split('.');
            let part = person.profile;
            for (const key of parts.slice(0,-1)) part = part[key] ??= {};
            part[parts.at(-1)] = value;
          }
          WorkHistory.note(person,item.id,found.history);
          storage.put(item.id,upload);
        },true);
        file = read = null;
      }},
    {id:'details',title:'Check your details',sub:'Employers’ forms ask for these every time.',
      html:person => {
        const wanted = new Set(['firstName','lastName','email','phone','location.city','location.state','location.country','currentTitle','yearsExperience']);
        const profile = {...person.profile,email:person.profile.email || S.account?.email};
        return `<form id="wzForm" class="stack"><div class="form">${profileKeys.filter(([key]) => wanted.has(key)).map(field => inputFor(field,profile)).join('')}</div>
          <label class="f"><span>Job titles you want</span><input id="wzRoles" maxlength="300" placeholder="Business Analyst, Project Coordinator" value="${esc((person.search.keywords.length ? person.search.keywords : ownRoles(person)).join(', '))}"><small>Separate them with commas.</small></label></form>`;
      },
      next:async box => {
        const form = $('#wzForm',box);
        if (!form.reportValidity()) return false;
        const roles = csvWords($('#wzRoles',box).value).slice(0,12);
        await save(person => {
          person.profile = collect(form,person.profile);
          person.search.keywords = roles;
        });
      }},
    {id:'level',title:'How much experience do you have?',sub:'Select up to 2',mid:true,limit:{levels:2},
      html:person => {
        const chosen = ownLevels(person);
        return `<div class="picks" data-picks="levels">${JobFacts.LEVELS.map(([id,label]) => `<button type="button" class="pick" data-pick-id="${id}" aria-pressed="${chosen.includes(id)}">${label}</button>`).join('')}</div>`;
      },
      next:box => Wants.save(search => { search.levels = Wants.chosenIn(box,'levels'); })},
    {id:'values',title:'What do you value in a new role?',sub:'Select up to 3',limit:{values:3},
      html:person => `<div class="pick-chips" data-picks="values">${JobFacts.VALUES.map(([id,label]) => `<button type="button" class="pick" data-pick-id="${id}" aria-pressed="${(person.values || []).includes(id)}">${label}</button>`).join('')}</div>`,
      next:box => Wants.save((search,person) => { person.values = Wants.chosenIn(box,'values'); })},
    {id:'permit',title:'What employers always ask',sub:'Answer once. AutoApply uses it on every form.',mid:true,limit:{authorized:1,sponsorship:1,relocation:1},
      html:person => {
        const screen = ApplicantSetup.savedScreening(person.profile), country = screen.countryCode || home();
        return `<div class="stack"><label class="f"><span>Country you want to work in</span><select id="wzCountry"><option value="">Choose a country</option>${ApplicantSetup.countries.map(([code,label]) => `<option value="${code}" ${country === code ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
          ${yesNo('authorized','Are you legally authorized to work there?',screen.authorized)}${yesNo('sponsorship','Will you need visa sponsorship, now or later?',screen.sponsorship)}${yesNo('relocation','Are you willing to relocate?',screen.relocation)}
          <div class="checks"><label class="check"><input type="checkbox" id="wzConsent" ${screen.consent ? 'checked' : ''}><span>Agree to privacy notices and application terms for me<small>Only what an application requires. Marketing and signatures stay with you.</small></span></label>
            <label class="check"><input type="checkbox" id="wzEeo" ${screen.eeo ? 'checked' : ''}><span>Answer voluntary diversity questions with “Prefer not to say”</span></label></div></div>`;
      },
      next:async box => {
        const one = name => Wants.chosenIn(box,name)[0] || '';
        const countryCode = $('#wzCountry',box).value;
        if (!countryCode && (one('authorized') || one('sponsorship'))) {
          toast('Choose the country for your work permit answers.',true);
          return false;
        }
        await save(person => {
          const before = ApplicantSetup.savedScreening(person.profile);
          person.profile.screening = ApplicantSetup.savedScreening({screening:{...before,countryCode,authorized:one('authorized'),sponsorship:one('sponsorship'),relocation:one('relocation'),
            consent:$('#wzConsent',box).checked ? 'agree' : '',eeo:$('#wzEeo',box).checked ? 'decline' : ''}});
        });
      }},
    {id:'apply',title:'How should AutoApply apply?',sub:'Change this any time under Autopilot.',mid:true,button:'Finish',
      html:person => `<div class="card">${automation.filter(([id]) => id !== 'autoSubmit' || extensionOffered()).map(([id,label,help]) => `<label class="switch"><span>${label}<small>${help}</small></span><input type="checkbox" role="switch" name="${id}" ${person[id] ?? id !== 'autopilot' ? 'checked' : ''}></label>`).join('')}</div>
        <label class="f" id="wzVault" style="margin-top:18px" hidden><span>Password for new employer accounts (optional)</span><input type="password" id="wzPassword" maxlength="72" autocomplete="new-password"><small>Some employers need an account. AutoApply fills their sign-up page with your email and this password. It is encrypted in this browser only.</small></label>`,
      wire:box => { Vault.has().then(saved => { $('#wzVault',box).hidden = saved; }).catch(() => {}); },
      next:async box => {
        const chosen = Object.fromEntries([...box.querySelectorAll('[role=switch]')].map(item => [item.name,item.checked]));
        const password = $('#wzPassword',box).value;
        if (password) await Vault.save(password);
        await Desk.change(S.userId,person => {
          Object.assign(person,chosen);
          if (person.autopilot) person.oneClick = true;
          person.setupDone = true;
        });
      }}
  ];
  const pickPlace = (place, on) => `<button type="button" class="pick" data-pick-id="${esc(place.id)}" aria-pressed="${on}">${esc(place.label)}${place.remote ? '<span class="chip">Remote</span>' : ''}</button>`;

  function close() {
    root?.remove();
    root = null;
    document.body.classList.remove('locked');
  }
  function draw() {
    const step = steps[at], part = Math.round((at + 1) / steps.length * 100);
    mark(at);
    root.innerHTML = `<div class="wz-top"><div class="auth-brand" style="font-size:20px">${LOGO} AutoApply</div><div class="row"><button type="button" class="btn sm ghost" data-wz="later">Finish later</button><button type="button" class="btn sm ghost" data-do="signOut">Sign out</button></div></div>
      <div class="wz-prog"><button type="button" class="icon-btn" data-wz="back" aria-label="Back" ${at ? '' : 'disabled style="visibility:hidden"'}>${ICON.left}</button><span class="meter" role="img" aria-label="${part}%"><i style="width:${part}%"></i></span><small>${part}%</small></div>
      <div class="wz-body"><div class="wz-in ${step.mid ? 'mid' : ''}"><h1 id="wzTitle" tabindex="-1">${step.title}</h1><p class="sub">${step.sub}</p><div id="wzStep">${step.html(S.user)}</div>${step.skip ? `<p style="margin-top:18px;text-align:center"><button type="button" class="link" data-wz="skip">${step.skip} ${ICON.right}</button></p>` : ''}</div></div>
      <div class="wz-foot"><button type="button" class="btn primary" data-wz="next">${step.button || 'Next'} ${step.button ? '' : ICON.right}</button></div>`;
    const box = $('#wzStep',root);
    Wants.wirePicks(box,step.limit);
    step.wire?.(box);
    $('#wzTitle',root).focus({preventScroll:true});
  }
  async function go(by, keep) {
    const box = $('#wzStep',root), press = $('[data-wz=next]',root);
    if (keep) {
      press.disabled = true;
      try { if (await steps[at].next(box) === false) return void (press.disabled = false); }
      catch (error) {
        press.disabled = false;
        return fail(error);
      }
    }
    if (!root) return;
    if (at + by >= steps.length) return finish();
    at = Math.max(0,at + by);
    draw();
  }
  function finish() {
    mark(null);
    close();
    if (WorkHistory.pending(S.user)) {
      S.historyFrom = S.user.resumes.find(item => item.isDefault)?.id;
      visit('history');
      return toast('One last check.');
    }
    visit('home');
    render();
    welcome();
  }
  /** Shown once, after the setup. */
  function welcome() {
    if (store.get(Desk.pref('welcomed'))) return;
    store.set(Desk.pref('welcomed'),'yes');
    const box = dialog(`<div class="badge-ico">${LOGO}</div><h2 id="modalTitle">Welcome to AutoApply</h2><div class="body"><p>Your job search now runs from one profile.</p></div>
      <div class="chips" style="justify-content:center;margin:18px 0 4px">${[[ICON.matches,'Job matches'],[ICON.pilot,'Autopilot'],[ICON.resumes,'Tailored résumés'],[ICON.letter,'Cover letters'],[ICON.bookmark,'Job tracker'],[ICON.people,'Referrals']].map(([icon,name]) => `<span class="chip accent">${icon}${name}</span>`).join('')}</div>
      <div class="row foot"><button type="button" class="btn primary" data-close-modal>Get started</button></div>`,{cls:'center'});
    return box;
  }
  function open(step = Number(unfinished()) || 0) {
    close();
    at = Math.min(step,steps.length - 1);
    root = document.createElement('div');
    root.className = 'wizard';
    root.setAttribute('role','dialog');
    root.setAttribute('aria-modal','true');
    root.setAttribute('aria-labelledby','wzTitle');
    document.body.append(root);
    document.body.classList.add('locked');
    root.addEventListener('click',event => {
      const what = event.target.closest('[data-wz]')?.dataset.wz;
      if (what === 'next') go(1,true);
      if (what === 'skip') go(1,false);
      if (what === 'back') go(-1,false);
      if (what === 'later') {
        mark(null);
        close();
        Desk.change(S.userId,person => { person.setupDone = true; }).then(render).catch(fail);
      }
    });
    draw();
    paintProgress();
  }
  return {open,close,unfinished,welcome};
})();
actions.wizard = () => Onboarding.open(0);
