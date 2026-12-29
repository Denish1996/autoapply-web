// The applicant's jobs, schools, projects and certificates: read from a résumé, checked once,
// then used for tailored résumés and for forms that ask for past jobs. Stays in this browser.
const WorkHistory = (() => {
  const line = (value, max) => typeof value === 'string' ? value.replace(/\s+/g,' ').trim().slice(0,max) : '';
  const list = (value, max, each) => (Array.isArray(value) ? value : []).slice(0,max).map(each).filter(Boolean);
  const date = value => /^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?$/.test(value || '') ? value : '';
  const points = (value, max = 40) => list(value,max,text => line(text,700));
  /** Keeps only what belongs here. Used for imports, résumé files and the form below. */
  function clean(raw) {
    const history = raw && typeof raw === 'object' ? raw : {};
    return {
      ...(Number.isFinite(history.at) && history.at > 0 ? {at:history.at} : /^[\w-]{8,60}$/.test(history.read || '') ? {read:history.read} : {}),
      summary:typeof history.summary === 'string' ? history.summary.split('\n').map(text => line(text,900)).filter(Boolean).slice(0,14).join('\n') : '',
      work:list(history.work,30,job => {
        const item = {title:line(job?.title,160),company:line(job?.company,160),location:line(job?.location,120),from:date(job?.from),to:job?.current ? '' : date(job?.to),current:job?.current === true,points:points(job?.points)};
        return item.title || item.company || item.points.length ? item : null;
      }),
      schools:list(history.schools,15,study => {
        const item = {school:line(study?.school,160),degree:line(study?.degree,160),field:line(study?.field,120),location:line(study?.location,120),from:date(study?.from),to:date(study?.to),notes:points(study?.notes,12)};
        return item.school || item.degree ? item : null;
      }),
      projects:list(history.projects,20,project => {
        const item = {name:line(project?.name,160),link:/^(?:https?:\/\/|www\.|[\w-]+\.[a-z]{2,}\/)/i.test(project?.link || '') ? line(project.link,300) : '',from:date(project?.from),to:date(project?.to),points:points(project?.points,12)};
        return item.name || item.points.length ? item : null;
      }),
      certificates:points(history.certificates),
      languages:list(history.languages,20,text => line(text,60)),
      groups:list(history.groups,20,group => {
        const items = list(group?.items,60,text => line(text,80));
        return line(group?.title,60) && items.length ? {title:line(group.title,60),items} : null;
      }),
      extras:list(history.extras,12,extra => {
        const own = points(extra?.points,30);
        return own.length ? {title:line(extra?.title,80) || 'Additional information',points:own} : null;
      })
    };
  }
  const bare = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\b(?:inc|ltd|limited|llc|corp|corporation|co|company|the)\b/g,'').replace(/\s+/g,' ').trim();
  const alike = (a, b) => {
    const [x,y] = [bare(a),bare(b)];
    if (!x || !y) return false;
    if (x === y) return true;
    const [one,two] = [new Set(x.split(' ')),new Set(y.split(' '))];
    const shared = [...one].filter(word => two.has(word)).length;
    return shared / (one.size + two.size - shared) >= .8;
  };
  const union = (old, more) => [...old,...more.filter(text => !old.some(known => alike(known,text)))];
  /** Adds what a second résumé says. What is already here is never replaced. */
  function merge(old, found) {
    const mine = clean(old), next = clean(found);
    const work = mine.work.map(job => ({...job}));
    for (const job of next.work) {
      const same = work.find(known => (alike(known.company,job.company) || bare(known.company) && bare(job.company).includes(bare(known.company))) &&
        (alike(known.title,job.title) || known.from.slice(0,4) === job.from.slice(0,4) && known.current === job.current));
      if (!same) work.push(job);
      else {
        same.points = union(same.points,job.points);
        for (const key of ['title','location','from','to']) if (!same[key] && !(key === 'to' && same.current)) same[key] = job[key];
      }
    }
    const schools = [...mine.schools,...next.schools.filter(study => !mine.schools.some(known => alike(known.school,study.school) && (alike(known.degree,study.degree) || !known.degree || !study.degree) || alike(known.degree,study.degree) && known.to === study.to))];
    const projects = [...mine.projects,...next.projects.filter(project => !mine.projects.some(known => alike(known.name,project.name)))];
    const groups = [...mine.groups,...next.groups.filter(group => !mine.groups.some(known => alike(known.title,group.title)))];
    const extras = mine.extras.map(extra => ({...extra}));
    for (const extra of next.extras) {
      const same = extras.find(known => alike(known.title,extra.title));
      if (same) same.points = union(same.points,extra.points);
      else extras.push(extra);
    }
    return {...mine,summary:mine.summary || next.summary,work,schools,projects,groups,extras,certificates:union(mine.certificates,next.certificates),languages:union(mine.languages,next.languages)};
  }
  const some = (count, one, many = `${one}s`) => count ? `${count} ${count === 1 ? one : many}` : '';
  /** "4 jobs, 2 schools and 3 certificates" */
  function sum(history) {
    const parts = [some(history?.work?.length,'job'),some(history?.schools?.length,'school'),some(history?.projects?.length,'project'),some(history?.certificates?.length,'certificate')].filter(Boolean);
    return parts.length > 1 ? `${parts.slice(0,-1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
  }
  /** A résumé is saved, but nobody has checked what it says yet. */
  const pending = person => !!person?.resumes?.length && !person.profile.history?.at && person.tailor !== false;
  // The level of a degree in the words that forms offer, most exact first.
  const LEVELS = [
    [/\bhigh school\b|\bsecondary school\b|\bg\.?e\.?d\b|\boss?d\b/i,['High School Diploma','High School','High School or equivalent','High School Diploma or equivalent','Secondary School']],
    [/\b(?:post[- ]?grad\w*|grad\w*|pg) (?:certificate|diploma)\b/i,['Graduate Certificate','Postgraduate Certificate','Post-Graduate Certificate','Graduate Diploma','Postgraduate Diploma','College Certificate','Certificate','Other']],
    [/\bjuris doctor\b|^j\.?\s?d\b/i,['Juris Doctor (J.D.)','Juris Doctor','JD','Doctorate']],
    [/\bdoctor of medicine\b|^m\.?\s?d\b/i,['Doctor of Medicine (M.D.)','Doctor of Medicine','MD','Doctorate']],
    [/\bph\.?\s?d\b|\bdoctor(?:ate|al)?\b/i,['Doctor of Philosophy (Ph.D.)','Doctorate Degree','Doctorate','Doctoral Degree','PhD']],
    [/\bm\.?\s?b\.?\s?a\b|\bmaster of business administration\b/i,['Master of Business Administration (M.B.A.)','Master of Business Administration','MBA','Master\'s Degree','Masters Degree','Master\'s','Masters','Master']],
    [/\bmaster(?:['’]?s)?\b|^m\.?\s?(?:sc|a|eng|s|ed|com|phil|tech|fa)\b/i,['Master\'s Degree','Masters Degree','Master\'s','Masters','Master','Graduate Degree','Postgraduate Degree']],
    [/\bbachelor|\bbaccalaur|^b\.?\s?(?:a\.?\s?sc|sc|a|eng|comm?|s|tech|ba|e|ed|fa|cs|n|des)\b|\bhonou?rs degree\b/i,['Bachelor\'s Degree','Bachelors Degree','Bachelor\'s','Bachelors','Bachelor','Undergraduate Degree','University Degree']],
    [/\bassociate/i,['Associate\'s Degree','Associate Degree','Associates Degree','Associate\'s','Associates','Associate']],
    [/\badvanced diploma\b/i,['Advanced Diploma','College Diploma','Diploma','Other']],
    [/\bdiploma\b/i,['College Diploma','Diploma','Other']],
    [/\bcertificat/i,['College Certificate','Certificate','Other']]
  ];
  const levels = degree => LEVELS.find(([test]) => test.test(line(degree,160)))?.[1] || [];
  /** Jobs and schools for a form that asks for them one by one, newest first. checked: the applicant has
      looked at them. Beside the applicant they are used before that too, because every field is on the screen. */
  function entries(person) {
    const history = person?.profile?.history;
    if (!history) return {work:[],schools:[],checked:true};
    const today = new Date().toISOString().slice(0,7);
    return {checked:!!history.at || !history.work?.length && !history.schools?.length,work:ResumeTailor.newest(history.work).slice(0,8).filter(job => job.title || job.company).map(({title,company,location,from,to,current,points:own}) => ({title,company,location,from,to,current,text:own.map(text => `• ${text}`).join('\n').slice(0,3000)})),
      schools:ResumeTailor.newest(history.schools).slice(0,4).map(({school,degree,field,location,from,to}) => ({school,degree,field,location,from,to,levels:levels(degree),current:!!from && (!to || to > today)}))};
  }
  /** The résumé whose jobs are not in the profile yet, or null. */
  function unread(person) {
    const {history} = person.profile, file = person.resumes.find(item => item.isDefault) || person.resumes[0];
    return file && !history?.at && history?.read !== file.id ? file : null;
  }
  /** Reads past jobs and schools out of the résumé, so forms can be filled in before anyone has checked them.
      Autopilot and tailored résumés still wait for that. */
  async function readJobs(person) {
    const file = unread(person);
    if (!file || typeof ProfileReader === 'undefined') return;
    const blob = await Desk.file(person.id,file.id);
    const read = blob && await ProfileReader.suggest(blob).catch(() => null);
    await Desk.change(person.id,saved => unread(saved)?.id === file.id && note(saved,file.id,read?.history));
  }
  /** Keeps what a résumé says until the applicant has checked it. Something they checked is never replaced. */
  function note(person, id, found) {
    if (person.profile.history?.at) return false;
    person.profile.history = {...clean({...found,at:0}),read:id};
    return true;
  }
  /** Résumés saved before their text was kept are read once, so keywords can be compared. */
  async function readSaved(person) {
    await readJobs(person);
    for (const {id,text} of person.resumes) {
      if (text !== undefined) continue;
      const file = await Desk.file(person.id,id);
      const found = file && await ProfileReader.suggest(file).catch(() => null);
      await Desk.change(person.id,saved => {
        const item = saved.resumes.find(entry => entry.id === id);
        if (!item || item.text !== undefined) return false;
        item.text = found?.text || '';
        if (found?.profile.skills?.length) item.skills = found.profile.skills.slice(0,60);
      });
    }
  }
  return {clean,merge,sum,pending,entries,levels,alike,unread,note,readJobs,readSaved};
})();

if (typeof VIEWS !== 'undefined') (() => {
  const text = (key, label, value, extra = '') => `<label class="f"><span>${label}</span><input data-h="${key}" value="${esc(value || '')}" ${extra}></label>`;
  // Every browser has a text box. Not every one has a month picker.
  const day = (key, label, value, extra = '') => text(key,label,value ? value.split('-').reverse().join('/') : '',`placeholder="MM/YYYY" inputmode="numeric" maxlength="7" ${extra}`);
  const area = (key, label, value, rows, help = '') => `<label class="f wide"><span>${label}</span><textarea data-h="${key}" rows="${rows}">${esc(value || '')}</textarea>${help ? `<small>${help}</small>` : ''}</label>`;
  const rowsFor = lines => Math.min(16,Math.max(3,(lines || []).reduce((sum,own) => sum + Math.ceil(own.length / 120),0)));
  const drop = '<button type="button" class="btn sm ghost" data-drop>Remove</button>';
  const block = (kind, title, body, open) => `<details class="h-item" data-kind="${kind}" ${open ? 'open' : ''}><summary>${title}</summary><div class="form">${body}</div><div class="row">${drop}</div></details>`;
  const heading = (main, side, dates) => `<span class="h-main">${esc(main)}</span>${side ? `<span class="muted">${esc(side)}</span>` : ''}${dates ? `<span class="h-dates">${esc(dates)}</span>` : ''}`;
  // Résumés often give only years. Employers' forms mostly want the month too.
  const vague = job => /^\d{4}$/.test(job.from || '') || !job.current && /^\d{4}$/.test(job.to || '');
  const jobBlock = (job, open) => block('work',heading(job.title || 'New job',job.company,[ResumeTailor.dates(job),vague(job) ? 'month missing' : ''].filter(Boolean).join(' · ')),
    text('title','Job title',job.title,'maxlength="160"') + text('company','Employer',job.company,'maxlength="160"') + text('location','City',job.location,'maxlength="120"') + day('from','Started',job.from) +
    day('to','Ended',job.to,job.current ? 'disabled' : '') + `<label class="check"><input type="checkbox" data-h="current" ${job.current ? 'checked' : ''}><span>I work here now</span></label>` +
    area('points','What you did',(job.points || []).join('\n'),rowsFor(job.points),'One point per line. Tailored résumés choose from these, word for word.'),open);
  const schoolBlock = (study, open) => block('schools',heading(study.degree || study.school || 'New school',study.degree ? study.school : '',ResumeTailor.dates({...study,current:!study.to && !!study.from})),
    text('degree','Degree or program',study.degree,'maxlength="160"') + text('field','Field of study',study.field,'maxlength="120"') + text('school','School',study.school,'maxlength="160"') + text('location','City',study.location,'maxlength="120"') +
    day('from','Started',study.from) + day('to','Finished',study.to) + area('notes','Honours or courses (optional)',(study.notes || []).join('\n'),2),open);
  const projectBlock = (project, open) => block('projects',heading(project.name || 'New project','',ResumeTailor.dates(project)),
    text('name','Name',project.name,'maxlength="160"') + text('link','Link',project.link,'maxlength="300"') + day('from','Started',project.from) + day('to','Finished',project.to) + area('points','What you did',(project.points || []).join('\n'),rowsFor(project.points)),open);
  const extraBlock = (extra, open) => block('extras',heading(extra.title || 'New section',''),text('title','Heading',extra.title,'maxlength="80"') + area('points','Lines',(extra.points || []).join('\n'),rowsFor(extra.points)),open);
  const blank = {work:jobBlock,schools:schoolBlock,projects:projectBlock,extras:extraBlock};
  const section = (kind, title, add, items, help) => `<section class="card" data-list="${kind}"><div class="row section-title"><h2>${title}</h2><span class="spacer"></span><button type="button" class="btn sm" data-add="${kind}">＋ ${add}</button></div>
    ${help ? `<p class="muted">${help}</p>` : ''}<div class="h-items">${items.join('')}</div></section>`;
  const readDay = value => {
    const own = value.trim();
    const parts = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(own);
    if (parts && Number(parts[1]) >= 1 && Number(parts[1]) <= 12) return `${parts[2]}-${parts[1].padStart(2,'0')}`;
    return ResumeReader.when(own);
  };
  /** What the form holds now. */
  function read(root, old) {
    const out = {...old,work:[],schools:[],projects:[],extras:[]};
    const lines = value => value.split('\n').map(own => own.replace(/^\s*[•*–-]\s+/,'').trim()).filter(Boolean);
    for (const item of root.querySelectorAll('.h-item')) {
      const entry = {};
      for (const field of item.querySelectorAll('[data-h]')) {
        const key = field.dataset.h;
        entry[key] = field.type === 'checkbox' ? field.checked : ['points','notes'].includes(key) ? lines(field.value) : ['from','to'].includes(key) ? readDay(field.value) : field.value.trim();
        if (['from','to'].includes(key) && field.value.trim() && !entry[key] && !field.disabled) {
          item.open = true;
          field.focus();
          throw new Error('Write dates as month and year, for example 03/2021.');
        }
      }
      if (entry.current) entry.to = '';
      out[item.dataset.kind].push(entry);
    }
    const own = key => $(`[data-h-top="${key}"]`,root).value;
    return Object.assign(WorkHistory.clean({...out,summary:own('summary'),certificates:lines(own('certificates')),languages:csvWords(own('languages'))}),{at:Date.now()});
  }
  VIEWS.history = async v => {
    v.className = 'page narrow';
    const person = S.user;
    const owner = person.id;
    const saved = person.profile.history;
    const source = person.resumes.find(file => file.id === S.historyFrom) || (!saved?.at ? person.resumes.find(file => file.isDefault) || person.resumes[0] : null);
    S.historyFrom = null;
    let history = WorkHistory.clean(saved), skills = person.profile.skills || [], spare = [], added = '';
    if (source) {
      v.innerHTML = `<h1>Work history</h1><p class="sub" role="status">Reading ${esc(source.name)} in this browser…</p>`;
      try {
        const file = await Desk.file(owner,source.id);
        const found = file && await ProfileReader.suggest(file);
        if (!v.isConnected || owner !== S.userId) return;
        if (found?.history) {
          added = WorkHistory.sum(found.history);
          history = saved?.at ? WorkHistory.merge(history,found.history) : WorkHistory.clean(found.history);
          skills = [...new Map([...skills,...(found.profile.skills || [])].map(skill => [skill.toLowerCase(),skill])).values()].slice(0,60);
          spare = found.spare || [];
        }
      } catch { /* The page still works by hand. */ }
    }
    const checked = !!saved?.at && !source;
    v.innerHTML = `<div class="page-head"><h1>${checked ? 'Work history' : 'Check your work history'}</h1></div>
      <p class="sub">${checked ? 'Tailored résumés and forms that ask for past jobs use this.' : added ? `AutoApply read ${added} from ${esc(source.name)}. Correct anything that is wrong. After you save, it makes a résumé for each job from this.` :
        'Add your jobs and schools once. AutoApply makes a résumé for each job from them.'} It stays in this browser.</p>
      <form id="historyForm" class="stack">
        ${section('work','Jobs','Add job',history.work.map(job => jobBlock(job,!checked && (!job.title || !job.company || !job.from))),history.work.some(vague) ? 'Some dates have no month. Many employers ask for it, so add it where you can.' : '')}
        ${section('schools','Education','Add school',history.schools.map(study => schoolBlock(study,!checked && !study.school)))}
        <section class="card"><h2>Skills and more</h2><div class="form">
          <label class="f wide"><span>Skills</span><textarea data-h-top="skills" rows="${Math.max(2,Math.ceil(skills.join(', ').length / 95))}" maxlength="3000">${esc(skills.join(', '))}</textarea><small>Comma separated. Only what you can back up.</small></label>
          <label class="f wide"><span>Certificates and licences</span><textarea data-h-top="certificates" rows="${Math.max(2,history.certificates.length)}">${esc(history.certificates.join('\n'))}</textarea><small>One per line.</small></label>
          <label class="f wide"><span>Languages</span><input data-h-top="languages" maxlength="600" value="${esc(history.languages.join(', '))}" placeholder="English, French (basic)"></label>
          <label class="f wide"><span>Summary (optional)</span><textarea data-h-top="summary" rows="${rowsFor(history.summary.split('\n'))}">${esc(history.summary)}</textarea></label></div></section>
        ${section('projects','Projects','Add project',history.projects.map(project => projectBlock(project)))}
        ${section('extras','Other sections','Add section',history.extras.map(extra => extraBlock(extra)),'Volunteering, awards and anything else from your résumé.')}
        ${spare.length ? `<section class="card"><h2>Lines without a place</h2><p class="muted">These were on your résumé, but it wasn’t clear where they belong. Copy what matters into a section above.</p><ul class="plain-list">${spare.slice(0,14).map(own => `<li>${esc(own)}</li>`).join('')}</ul></section>` : ''}
        <div class="row save-actions sticky-save"><button class="btn primary" id="saveHistory">${checked ? 'Save work history' : 'Looks right, save'}</button>${person.resumes.length && checked ? button('rereadResume','Read my résumé again') : tabButton('home','Later','ghost')}</div>
      </form>`;
    const form = $('#historyForm',v);
    Unsaved.watch(form);
    form.onclick = event => {
      if (event.target.closest('[data-add],[data-drop]')) Unsaved.mark(form);
      const add = event.target.closest('[data-add]');
      if (add) {
        const box = $('.h-items',add.closest('[data-list]'));
        box.insertAdjacentHTML(add.dataset.add === 'work' ? 'afterbegin' : 'beforeend',blank[add.dataset.add]({},true));
        const item = add.dataset.add === 'work' ? box.firstElementChild : box.lastElementChild;
        item.querySelector('input').focus();
      }
      if (event.target.closest('[data-drop]')) event.target.closest('.h-item').remove();
    };
    form.onchange = event => {
      const now = event.target.closest('[data-h="current"]');
      if (now) $('[data-h="to"]',now.closest('.h-item')).disabled = now.checked;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const send = $('#saveHistory',form);
      try {
        const next = read(form,history);
        const words = csvWords($('[data-h-top="skills"]',form).value).slice(0,60);
        send.disabled = true;
        await editSettings(current => {
          if (current.profile.history?.at !== saved?.at) throw new Error('Your work history was changed in another tab. Reopen this page first.');
          const before = ResumeTailor.newest(current.profile.history?.work || [])[0], top = ResumeTailor.newest(next.work)[0];
          const follow = key => !current.profile[key === 'title' ? 'currentTitle' : 'currentCompany'] || before && current.profile[key === 'title' ? 'currentTitle' : 'currentCompany'] === before[key];
          if (top?.title && follow('title')) current.profile.currentTitle = top.title;
          if (top?.company && follow('company')) current.profile.currentCompany = top.company;
          if (current.profile.yearsExperience == null) current.profile.yearsExperience = ProfileReader.yearsWorked(next.work);
          current.profile.history = next;
          current.profile.skills = words;
        });
        Unsaved.clear();
        toast(checked ? 'Work history saved.' : 'Saved. Each job you apply to now gets its own résumé.');
        if (owner === S.userId) visit(checked ? 'profile' : 'matches');
      } catch (error) {
        fail(error);
        send.disabled = false;
      }
    };
  };
  actions.rereadResume = () => {
    const person = S.user;
    S.historyFrom = (person.resumes.find(file => file.isDefault) || person.resumes[0])?.id;
    visit('history');
  };
  actions.readInto = id => {
    S.historyFrom = id;
    visit('history');
  };
  actions.skipTailor = async () => {
    await Desk.change(S.userId,person => { person.tailor = false; });
    toast('Your own résumé file will be sent. Turn this on again under Documents.');
  };
})();
/** Shown where things wait for the applicant, never on the job list. */
const historyPrompt = person => WorkHistory.pending(person) ? `<section class="card prompt"><h2>Get a résumé made for each job</h2>
  <p>AutoApply can put the points that fit a job first and leave out weaker ones. It only uses what is on your résumé. Check what it read once, and it starts.</p>
  <div class="row">${tabButton('history','Check my work history','primary')}${button('skipTailor','Keep sending my file','ghost')}</div></section>` : '';
