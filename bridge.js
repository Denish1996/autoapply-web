// Opened by the AutoApply button on an employer page. It answers that one page, from
// this browser's storage, and closes. The connect-src 'none' policy on this page
// means it cannot send anything over the network. The employer password leaves it only
// for a page that belongs to a tracked job: a known hiring system, or a site the
// applicant has approved here once.
const Bridge = (() => {
  const engineVersion = 4;
  const accountSites = /(?:^|\.)(?:myworkdayjobs|myworkdaysite|myworkday|icims|taleo|oraclecloud|successfactors|sapsf|brassring|ultipro|smartrecruiters|jobvite|dayforcehcm|avature)\.(?:com|net|eu)$/;
  const recent = 14 * 86400000;
  const tidy = FormAnswers.tidy;

  /** The public posting behind a form address, including Greenhouse's embedded form. */
  function posting(value) {
    try {
      const url = new URL(value);
      const board = url.searchParams.get('for');
      const token = url.searchParams.get('token');
      if (/^(?:job-)?boards(?:\.eu)?\.greenhouse\.io$/.test(url.hostname) && url.pathname.startsWith('/embed/job_app') &&
          /^[\w-]+$/.test(board || '') && /^\d+$/.test(token || '')) return `https://job-boards.greenhouse.io/${board}/jobs/${token}`;
      url.hash = '';
      // Workday's form has pages of its own below the posting.
      if (/\.myworkday(?:jobs|site)\.com$/.test(url.hostname)) url.pathname = url.pathname.replace(/\/apply\/.*$/i,'');
      url.pathname = url.pathname.replace(/\/(?:c\/new|apply|application|confirmation|thanks)\/?$/i,'');
      return ApplicationKit.safeLink(url.href);
    } catch { return ''; }
  }
  const originOf = value => {
    try { return new URL(value).origin; } catch { return ''; }
  };
  const live = job => !['submitted','closed','skipped'].includes(job.state);
  /** Which tracked job does this page belong to, and how sure are we? */
  function locate(people, currentId, url, origin, now = Date.now()) {
    const ordered = [...people].sort((a,b)=>Number(b.id === currentId) - Number(a.id === currentId));
    // The page reports its own address, so trust it only for the origin the browser confirmed.
    const address = originOf(url) === origin ? posting(url) : '';
    const identity = address && JobSearch.identity({url:address});
    if (identity) for (const person of ordered) {
      const job = person.jobs.find(item=>JobSearch.identity(item) === identity);
      if (job) return {person,job,sure:true};
    }
    const person = ordered[0];
    if (!person) return {};
    // The address names one posting, and it is not in the tracker yet. Another job at the same employer is not this one.
    if (address && ApplicationKit.provider(address).ats) return {person,sure:false};
    const opened = person.jobs.filter(job=>live(job) && now - (job.openedAt || 0) < recent).sort((a,b)=>b.openedAt - a.openedAt);
    const sameSite = opened.filter(job=>job.formOrigin === origin || originOf(job.url) === origin);
    if (sameSite.length) return {person,job:sameSite[0],sure:sameSite.length === 1 && sameSite[0].formOrigin === origin};
    return {person,job:opened[0],sure:false};
  }
  /** Everything the page may receive: answers to the questions it asked, nothing else. */
  function reply(person, job, fields) {
    const fills = [];
    const left = [];
    const files = [];
    const asked = [];
    const past = WorkHistory.entries(person);
    fields.forEach((field,i) => {
      // An answer given for this very application comes first.
      const given = field.kind === 'file' ? undefined : job?.replies?.[`q:${FormAnswers.key(field.label)}`];
      if (given !== undefined && given !== '') {
        const all = Array.isArray(given);
        return fills.push({i,value:all ? given.join('; ') : given,wants:all ? given : FormAnswers.agreeing(String(given),FormAnswers.saved(person,field.label,job,false) || []),...(all ? {all} : {})});
      }
      // Past jobs and schools are filled in entry by entry from the work history. Without one,
      // only the first entry can be the current job.
      if (field.part && (past[field.part === 'work' ? 'work' : 'schools'].length || field.row > 1)) {
        const known = field.kind !== 'agree' && FormAnswers.saved(person,field.label,job,false);
        if (known) fills.push({i,value:known[0],wants:known});
        else left.push({i,why:'unknown'});
        return;
      }
      const result = FormAnswers.answer(person,field.part ? {...field,label:field.base || field.label} : field,job);
      if (result.type === 'skills' && ['combo','list'].includes(field.kind)) {
        // One search after the other. A handful says enough.
        const skills = (person.profile.skills || []).slice(0,8);
        return fills.push({i,value:skills.join('; '),wants:skills,all:true});
      }
      if (field.kind === 'agree') {
        // A lone tick box is ticked only for a standing or saved yes to exactly that.
        if (['consent','saved'].includes(result.type) && /^(?:yes|agreed?|i agree)$/i.test(result.value)) fills.push({i,value:'Yes',wants:['Yes']});
        else left.push({i,why:'yours'});
      } else if (result.type === 'resume' || result.type === 'letterFile') files.push({i,kind:result.type === 'resume' ? 'resume' : 'letter',field});
      else if (result.type === 'letter') {
        const text = ApplicationKit.letter(person,job);
        if (field.max && text.length > field.max) left.push({i,why:'unknown'});
        else fills.push({i,value:text,wants:[text]});
      } else if (result.value) {
        // Several ticks saved as one answer: "Email; Phone".
        const several = result.type === 'saved' && ['list','combo'].includes(field.kind) && result.value.includes('; ');
        fills.push({i,value:result.value,wants:several ? result.value.split('; ') : result.wants,...(several ? {all:true} : {})});
      }
      else if (['text','textarea'].includes(field.kind) && field.required && DirectApply.motivation.test(field.label) && DirectApply.draft(person,job,field.max)) {
        const text = DirectApply.draft(person,job,field.max);
        fills.push({i,value:text,wants:[text]});
      } else {
        left.push({i,why:result.skip});
        if (field.required && !field.part && result.skip === 'unknown' && !result.type && FormAnswers.reusable(field)) {
          asked.push({question:tidy(field.label).slice(0,280),options:field.options.slice(0,30),required:field.required});
        }
      }
    });
    // Use one résumé field. Some forms add a second "autofill from résumé" upload.
    const resumes = files.filter(file=>file.kind === 'resume');
    const main = resumes.find(file=>!/\b(?:autofill|parse|import)\b/i.test(`${file.field.label} ${file.field.hint}`)) || resumes[0];
    return {fills,left,asked,files:files.filter(file=>file.kind !== 'resume' || file === main)};
  }
  /** The résumé and cover letter files a form asked for. */
  async function files(person, job, wanted) {
    const out = [];
    const missing = [];
    let sent = null;
    for (const {i,kind,field} of wanted) {
      try {
        if (kind === 'resume') {
          let resume = ApplicationKit.chooseResume(person,job);
          // A form that does not take this kind of file gets the applicant's own one.
          if (resume?.tailored && !takes(field,resume.name)) resume = ApplicationKit.savedResume(person,job) || resume;
          const blob = resume && await Desk.file(person.id,resume.id);
          if (!blob?.size) throw new Error('No file');
          out.push({i,kind,name:blob.name || resume.name,type:blob.type,bytes:await blob.arrayBuffer()});
          sent = {key:resume.id,name:blob.name || resume.name,tailored:resume.tailored === true};
        } else {
          const text = ApplicationKit.letter(person,job);
          const word = !field.accept || /docx|\*\/\*|wordprocessingml/i.test(field.accept);
          if (!word && !/\.?txt|text\/plain/i.test(field.accept)) throw new Error('File type');
          const blob = word ? await LetterFile.docx(text) : new Blob([text],{type:'text/plain'});
          const name = LetterFile.name(person,job);
          out.push({i,kind,name:word ? name : name.replace(/docx$/,'txt'),type:blob.type,bytes:await blob.arrayBuffer()});
        }
      } catch { missing.push({i,why:'unknown'}); }
    }
    return {out,missing,sent};
  }
  const takes = (field, name) => {
    const accept = String(field?.accept || '').toLowerCase(), ending = name.split('.').pop().toLowerCase();
    return !accept || accept.includes('*/*') || accept.includes(ending) || ending === 'docx' && /wordprocessingml/.test(accept);
  };
  function checked(fields) {
    if (!Array.isArray(fields)) return [];
    const text = (value,max) => typeof value === 'string' ? value.slice(0,max) : '';
    return fields.slice(0,240).map(field=>({kind:text(field?.kind,12),type:text(field?.type,20),label:text(field?.label,600),
      base:text(field?.base,600),about:text(field?.about,3000),hint:text(field?.hint,300),placeholder:text(field?.placeholder,200),autocomplete:text(field?.autocomplete,80),accept:text(field?.accept,300),
      max:Number.isInteger(field?.max) && field.max > 0 ? field.max : 0,required:field?.required === true,
      part:['work','school'].includes(field?.part) ? field.part : '',row:Number.isInteger(field?.row) && field.row > 0 ? field.row : 0,
      options:(Array.isArray(field?.options) ? field.options : []).slice(0,60).map(value=>text(value,160)).filter(Boolean)}));
  }
  /** Questions worth answering once. They appear under "For you" in AutoApply. */
  function remember(person, asked, company) {
    const known = new Set([...(person.askedSkip || []),...[...(person.answers || []),...(person.asked || [])].map(item=>FormAnswers.key(item.question))]);
    const next = asked.filter(item=>!known.has(FormAnswers.key(item.question))).map(item=>({...item,id:Desk.key(),company,at:Date.now()}));
    person.asked = [...(person.asked || []),...next].slice(-60);
  }
  /** The next prepared job on an employer's own page, for "Save and open next job". */
  const following = (person, id) => person.jobs.filter(job=>job.id !== id && ['ready','signin'].includes(job.state) && ApplicationKit.employerUrl(job))
    .sort((a,b)=>Number(b.state === 'ready') - Number(a.state === 'ready'))[0];
  return {posting,locate,reply,files,checked,remember,following,accountSites,engineVersion};
})();

if (typeof window !== 'undefined' && document.getElementById('view')) (() => {
  const view = document.getElementById('view');
  const opener = window.opener;
  const el = (tag, text, attributes = {}) => {
    const item = document.createElement(tag);
    item.textContent = text || '';
    for (const [name,value] of Object.entries(attributes)) {
      if (typeof value === 'function') item.addEventListener(name,value);
      else item.setAttribute(name,value);
    }
    return item;
  };
  const row = (...items) => {
    const item = el('div','',{class:'row'});
    item.append(...items);
    return item;
  };
  const show = (heading, text, ...items) => view.replaceChildren(el('h1',heading),el('p',text),...items);
  const nameOf = person => ApplicationKit.fields(person).name || person.profile.email || 'your profile';
  if (window.top !== window) return show('Not available here','Open AutoApply in its own tab.');
  if (!opener) return show('Use the AutoApply button','This page opens from the button in your bookmarks while you are on an employer’s form.',row(el('a','Open AutoApply',{class:'b main',href:'./'})));

  function account() {
    try {
      const id = localStorage.getItem(Desk.accountKey);
      const session = JSON.parse(localStorage.getItem('aa.auth.v1'));
      return id && !localStorage.getItem('aa.auth.signed-out') && session?.user?.id === id ? id : '';
    } catch { return ''; }
  }
  let handled = false;
  const send = (origin, message, transfer = []) => {
    opener.postMessage({autoapply:1,...message},origin,transfer);
    setTimeout(()=>window.close(),message.type === 'answers' ? 0 : 900);
  };
  /** The saved employer password, if this page may have it. */
  async function employerPassword(origin, person, message) {
    if (!Number.isInteger(message.passwords) || message.passwords < 1) return {};
    if (!await Vault.has()) return {secret:'none'};
    const host = new URL(origin).hostname;
    if (!Bridge.accountSites.test(host) && !(person.passwordSites || []).includes(origin)) {
      const agreed = await new Promise(done=>show(`Use your employer password on ${host}?`,'This page asks for a password. AutoApply can fill in the one you saved for employer accounts. It asks once per site.',
        row(el('button','Fill it in',{class:'main',type:'button',click:()=>done(true)}),el('button','Not here',{type:'button',click:()=>done(false)}))));
      if (!agreed) return {secret:'declined'};
      await Desk.change(person.id,saved=>{ saved.passwordSites = [...new Set([...(saved.passwordSites || []),origin])].slice(-200); });
    }
    const password = await Vault.read();
    return password ? {password} : {secret:'none'};
  }
  async function fill(origin, message, person, job, track) {
    const secret = track ? await employerPassword(origin,person,message) : {};
    show('Filling the form…',`Using the details saved for ${nameOf(person)}.`);
    const fields = Bridge.checked(message.fields);
    const result = Bridge.reply(person,job,fields);
    const attached = await Bridge.files(person,job,result.files);
    if (track) await Desk.change(person.id,saved=>{
      const item = saved.jobs.find(entry=>entry.id === job.id);
      if (!item) return false;
      Bridge.remember(saved,result.asked,item.company);
      item.formOrigin = origin;
      item.openedAt = Date.now();
      if (attached.sent) item.sent = attached.sent;
      item.filled = {fields:result.fills.length + attached.out.length,left:result.left.length + attached.missing.length,at:Date.now()};
      if (['saved','queued','ready','details','opened','signin','verify'].includes(item.state)) {
        item.state = 'opened';
        item.note = saved.autoSubmit ? 'Filled in, and submitted if nothing was missing. If the page thanked you, confirm it here.' : 'Form filled in. Submit it on the employer’s page, then confirm it here.';
      }
      item.updated = Date.now();
    });
    localStorage.setItem(Desk.pref('autofill'),'ready');
    // Only for a form that has a place for past jobs or schools.
    const past = message.history === true ? WorkHistory.entries(person) : null;
    send(origin,{type:'answers',person:nameOf(person),fills:result.fills,left:[...result.left,...attached.missing],files:attached.out,
      ...(past?.work.length || past?.schools.length ? {history:past,...(past.checked ? {} : {tip:'Your past jobs were read from your résumé. Check them once in AutoApply under Work history.'})} : past ? {tip:'Add your past jobs once in AutoApply under Work history. Then it fills them in too.'} : {}),
      auto:person.autoSubmit === true,...secret,
      update:Number(message.v) < Bridge.engineVersion},attached.out.map(file=>file.bytes));
  }
  /** Add a page the applicant found on their own, so it is tracked like any other job. */
  async function adopt(person, message) {
    const raw = {url:Bridge.posting(message.page?.url),title:message.page?.title,company:message.page?.company};
    const next = ApplicationKit.job(raw);
    Object.assign(next,{state:'opened',openedAt:Date.now(),note:'Added from the employer’s page.'});
    const saved = await Desk.change(person.id,current=>{
      if (current.jobs.some(job=>job.identity === next.identity)) return false;
      current.jobs.push(next);
    });
    return saved?.jobs.find(job=>job.id === next.id) || next;
  }
  function confirm(origin, message, found, finish) {
    const host = new URL(origin).hostname;
    const select = el('select','',{'aria-label':'Which job is this?'});
    const list = found.person.jobs.filter(job=>!['closed','skipped','submitted'].includes(job.state)).sort((a,b)=>(b.openedAt || b.updated || 0) - (a.openedAt || a.updated || 0)).slice(0,60);
    const canAdd = !!Bridge.posting(message.page?.url);
    if (found.job) select.append(el('option',`${found.job.title} · ${found.job.company}`,{value:found.job.id}));
    if (canAdd) select.append(el('option',`Add this page as a new job${message.page?.title ? `: ${tidyTitle(message.page.title)}` : ''}`,{value:'new'}));
    for (const job of list) if (job.id !== found.job?.id) select.append(el('option',`${job.title} · ${job.company}`,{value:job.id}));
    const label = el('label','Which job is this?');
    label.append(select);
    if (!select.options.length) return show('Open the job from AutoApply first','Add this posting in AutoApply, choose Apply, then press the button again.',row(el('a','Open AutoApply',{class:'b main',href:'./',target:'_blank',rel:'noopener'})));
    const accept = el('button',message.type === 'form' ? `Fill as ${nameOf(found.person)}` : 'Save as applied',{class:'main',type:'button',click:async()=>{
      accept.disabled = true;
      try {
        const job = select.value === 'new' ? await adopt(found.person,message) : found.person.jobs.find(item=>item.id === select.value);
        await finish(found.person,job);
      } catch (error) { show('Could not continue',error.message); }
    }});
    show(message.type === 'form' ? `Share your details with ${host}?` : 'Which application did you submit?',
      message.type === 'form' ? 'Only the answers this form asks for, your résumé and your cover letter are used. AutoApply will remember this site for this job.' : 'This only updates your own tracker.',
      label,row(accept,el('button','Cancel',{type:'button',click:()=>send(origin,{type:'cancelled',note:'Nothing was filled.'})})));
  }
  const tidyTitle = value => FormAnswers.tidy(value).slice(0,80);
  async function receive(origin, message) {
    const uid = account();
    if (!uid) {
      const retry = () => { if (account()) receive(origin,message).catch(problem); };
      show('Sign in to AutoApply','Sign in on this browser, then return to this window.',
        row(el('a','Open sign-in',{class:'b main',href:'./',target:'_blank',rel:'noopener'}),el('button','I’ve signed in',{type:'button',click:retry})));
      return;
    }
    Desk.bind(uid);
    const people = await Desk.list();
    if (!people.length) return show('Set up your profile first','Open AutoApply, save your details and résumé, then press the button again.',row(el('a','Open AutoApply',{class:'b main',href:'./',target:'_blank',rel:'noopener'})));
    const current = Desk.current();
    if (origin === location.origin) {
      const person = people.find(item=>item.id === current) || people[0];
      if (message.type !== 'form') return send(origin,{type:'saved',note:'This was the practice form, so nothing was saved. On a real application this records it as applied.'});
      const job = ApplicationKit.job({url:'https://example.com/jobs/practice',title:'Business Analyst',company:'Practice Employer'});
      job.countryCode = person.profile.screening?.countryCode || '';
      job.location = job.countryCode ? JobCountries.label(job.countryCode) : '';
      return fill(origin,message,person,job,false);
    }
    const found = Bridge.locate(people,current,message.page?.url,origin);
    const finish = message.type === 'form' ? (person,job)=>fill(origin,message,person,job,true) : async (person,job) => {
      await Desk.change(person.id,saved=>{
        const item = saved.jobs.find(entry=>entry.id === job.id);
        if (!item || item.state === 'submitted') return false;
        Object.assign(item,{state:'submitted',submittedAt:Date.now(),updated:Date.now(),stage:'applied',approval:null,note:'Recorded from the employer’s page by you.'});
      });
      let next;
      if (message.next === true) await Desk.change(person.id,saved=>{
        next = Bridge.following(saved,job.id);
        if (!next) return false;
        // The button recognizes the next page by this, like opening it from AutoApply.
        Object.assign(next,{openedAt:Date.now(),updated:Date.now(),...(next.state === 'ready' ? {state:'opened',note:'Employer page opened. Come back to record the result.'} : {})});
      });
      show('Saved',`${job.title} is in your applications.`);
      send(origin,{type:'saved',note:`Saved: ${job.title} at ${job.company}.`,next:next ? {url:ApplicationKit.employerUrl(next),title:next.title} : null});
    };
    if (found.job && found.sure) return finish(found.person,found.job);
    confirm(origin,message,found,finish);
  }
  const problem = error => show('Something went wrong',error.message || 'Close this window and try again.');
  window.addEventListener('message',event=>{
    if (handled || event.source !== opener || event.data?.autoapply !== 1 || !['form','submitted'].includes(event.data.type)) return;
    if (!event.origin.startsWith('https://') && event.origin !== location.origin) return;
    handled = true;
    receive(event.origin,event.data).catch(problem);
  });
  opener.postMessage({autoapply:1,type:'ready'},'*');
})();
