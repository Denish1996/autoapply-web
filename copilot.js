// Answers the extension's side panel on an employer's page: which job this is, how the résumé fits,
// and what to keep from it. Loaded by the website, and by copilot.html when the website is not open.
// Everything is read from this browser's storage. The page that asks gets only what it asked for.
const Copilot = (() => {
  const asks = new Set(['look','begin','learn','have','tailor','file','choose','next','report','applied']);
  const text = (value, max) => typeof value === 'string' ? value.replace(/\s+/g,' ').trim().slice(0,max) : '';
  /** The signed-in account of this browser, or ''. */
  function account() {
    try {
      const id = localStorage.getItem(Desk.accountKey);
      const session = JSON.parse(localStorage.getItem('aa.auth.v1'));
      return id && !localStorage.getItem('aa.auth.signed-out') && session?.user?.id === id ? id : '';
    } catch { return ''; }
  }
  /** Opens this account's storage where no website has done that yet. */
  function ready() {
    if (Desk.permitted()) return true;
    const id = account();
    if (!id) return false;
    try { Desk.bind(id); } catch { return false; }
    return Desk.permitted();
  }
  const pageOf = raw => ({url:text(raw?.url,2048),title:text(raw?.title,210),company:text(raw?.company,140),location:text(raw?.location,200),
    text:typeof raw?.text === 'string' ? raw.text.slice(0,48000) : ''});
  /** The applicant and the job behind a page. A page is matched by its address, never by its title alone. */
  async function find(message) {
    const people = await Desk.list(), page = pageOf(message.page);
    const origin = /^https:\/\/[^/]+$/.test(message.origin || '') ? message.origin : '';
    if (message.run?.job) {
      const person = people.find(item => item.id === message.run.person), job = person?.jobs.find(item => item.id === message.run.job);
      if (job) return {person,job,page,origin,sure:true};
    }
    const found = Bridge.locate(people,Desk.current(),page.url,origin);
    return {person:found.person || people[0],job:found.sure ? found.job : null,page,origin,sure:!!found.sure};
  }
  const sheet = (person, job) => {
    const pick = job ? ApplicationKit.chooseResume(person,job) : person.resumes.find(file => file.isDefault) || person.resumes[0];
    return pick ? {name:pick.name,tailored:pick.tailored === true} : null;
  };
  function describe(person, job, page) {
    const own = job && (job.descriptionOverride || job.description);
    const words = own || ApplicationMaterials.description(page.text);
    const item = {title:job?.title || page.title,company:job?.company || page.company,description:words};
    const fit = words.length > 300 ? JobKeywords.compare(person,item) : null;
    return {item,fit:fit ? {percent:fit.percent,have:fit.have.map(word => word.name),missing:fit.missing.map(({name,kind,near}) => ({name,kind,near:near || ''}))} : null};
  }
  async function look(message) {
    const {person,job,page} = await find(message);
    if (!person) return {empty:true};
    const {fit} = describe(person,job,page);
    const data = ApplicationKit.fields(person);
    const past = ResumeTailor.ready(person) ? ResumeTailor.newest(person.profile.history.work).slice(0,4).map(work => [`${work.title || 'Job'}${work.company ? ` at ${work.company}` : ''}`,[ResumeTailor.dates(work),...(work.points || []).map(point => `• ${point}`)].filter(Boolean).join('\n')]) : [];
    const rows = [['Name',data.name],['Email',data.email],['Phone',data.phone],['Location',data.location],['LinkedIn',data.linkedin_url],['Website',data.website_url || data.github_url],['Current role',[data.title,data.company].filter(Boolean).join(' at ')],['School',[data.degree,data.school].filter(Boolean).join(', ')]];
    return {person:{name:data.name || data.email,initials:`${data.first_name[0] || ''}${data.last_name[0] || ''}`.toUpperCase() || 'Me'},
      job:{title:job?.title || page.title,company:job?.company || page.company,location:job?.location || page.location,state:job?.state || '',busy:!!job && ['queued','preparing','approved','sending'].includes(job.state),
        applied:job?.state === 'submitted' ? job.submittedAt : 0,saved:!!job,posted:job?.postedAt ? new Date(job.postedAt).getTime() : 0,letter:!!job},
      fit,resume:sheet(person,job),files:person.resumes.map(({id,name}) => ({id,name,on:job?.resumeId ? job.resumeId === id : false})),tailors:ResumeTailor.on(person),password:await Vault.has().catch(() => false),
      copy:[...rows,...past].filter(([,value]) => value).map(([label,value]) => ({label,value})),settings:{keep:person.learn !== false}};
  }
  /** The applicant pressed Start or Autofill. The page becomes a tracked job, and this visit gets its own number. */
  async function begin(message) {
    const {person,job,page,origin} = await find(message);
    if (!person) return {empty:true};
    if (job && ['queued','preparing','approved','sending'].includes(job.state)) return {busy:true};
    const address = Bridge.posting(page.url);
    if (!job && !address) return {error:'link'};
    const next = job ? null : ApplicationKit.job({url:address,title:page.title,company:page.company,location:page.location});
    const words = ApplicationMaterials.description(page.text), attempt = Desk.key();
    let kept;
    await Desk.change(person.id,saved => {
      const item = saved.jobs.find(entry => entry.id === job?.id || next && entry.identity === next.identity);
      kept = item || next;
      if (!item) saved.jobs.push(Object.assign(next,{note:'Added from the employer’s page.'}));
      if (!kept.description && words.length > 300) kept.description = words;
      const over = ['submitted','closed'].includes(kept.state);
      Object.assign(kept,{attempt,guided:true,formOrigin:origin || kept.formOrigin,openedAt:Date.now(),updated:Date.now(),parked:null,approval:null,spec:null,
        ...(over ? {} : {state:'opened',note:'You are filling in this one with the side panel.'})});
    });
    return {run:{person:person.id,job:kept.id,attempt,title:kept.title,company:kept.company,email:ApplicationKit.fields(person).email}};
  }
  /** Answers the applicant typed on the form, kept for the next one. Never anything personal or secret. */
  async function learn({run,items}) {
    const good = (Array.isArray(items) ? items : []).slice(0,40).map(item => ({label:FormAnswers.tidy(text(item?.label,400)).slice(0,280),kind:text(item?.kind,12),value:typeof item?.value === 'string' ? item.value.trim() : ''}))
      .filter(item => item.value && item.value.length <= 2200 && FormAnswers.reusable(item));
    let count = 0;
    if (good.length) await Desk.change(run.person,person => {
      if (person.learn === false) return false;
      for (const {label,value} of good) {
        const key = FormAnswers.key(label), known = person.answers.find(entry => FormAnswers.key(entry.question) === key);
        if (known?.answer === value) continue;
        if (known) known.answer = value;
        else person.answers.push({question:label,answer:value});
        person.asked = (person.asked || []).filter(entry => FormAnswers.key(entry.question) !== key);
        count++;
      }
      if (!count) return false;
      person.answers = person.answers.slice(-300);
      DeviceQueue.invalidate(person);
    });
    return {count};
  }
  /** One press on a missing keyword: the applicant has it. */
  async function have(message) {
    const {person} = await find(message);
    const word = text(message.word,60), kind = text(message.kind,12);
    if (!person || !word) return {};
    const name = /^[a-z][a-z /&’'-]+$/.test(word) ? word[0].toUpperCase() + word.slice(1) : word;
    await Desk.change(person.id,saved => {
      const history = saved.profile.history;
      const list = history?.at && kind === 'cert' ? history.certificates : history?.at && kind === 'language' ? history.languages : null;
      if (list) {
        if (!list.some(known => WorkHistory.alike(known,name))) list.push(name);
      } else {
        const skills = saved.profile.skills || [];
        if (!skills.some(known => WorkHistory.alike(known,name))) saved.profile.skills = [name,...skills].slice(0,60);
      }
      DeviceQueue.invalidate(saved);
    });
    return look(message);
  }
  /** A résumé for this job. The applicant asked for it here and sees it before the form is sent. */
  async function tailor(message) {
    const {run} = message;
    const person = await Desk.get(run.person), job = person?.jobs.find(item => item.id === run.job);
    if (!job) return {error:'gone'};
    if (!ResumeTailor.ready(person)) return {error:'history'};
    if (!ResumeTailor.describes(job)) return {error:'thin'};
    const made = await ResumeTailor.make(person,job);
    const cv = {key:`cv-${job.id}`,name:made.file.name,size:made.file.size,at:Date.now(),revision:person.settingsRevision,covered:made.covered,total:made.total,hidden:made.hidden,show:job.cv?.show || [],hide:job.cv?.hide || [],ok:true,off:false};
    await Desk.change(person.id,(saved,storage) => {
      const item = saved.jobs.find(entry => entry.id === job.id);
      if (!item) return false;
      item.cv = cv;
      storage.put(cv.key,made.file);
    },{blobs:true});
    return {covered:made.covered,total:made.total,name:made.file.name};
  }
  /** The résumé or letter as a file, to look at it before it is sent. */
  async function file({run,kind}) {
    const person = await Desk.get(run.person), job = person?.jobs.find(item => item.id === run.job);
    if (!job) return {error:'gone'};
    let blob, name;
    if (kind === 'letter') {
      blob = await LetterFile.docx(ApplicationKit.letter(person,job));
      name = LetterFile.name(person,job);
    } else {
      const pick = ApplicationKit.chooseResume(person,job);
      blob = pick && await Desk.file(person.id,pick.id);
      name = blob?.name || pick?.name;
    }
    return blob ? {name,type:blob.type,data:await ApplicationKit.readFile(blob,AbortSignal.timeout(20000)),...(kind === 'letter' ? {text:ApplicationKit.letter(person,job)} : {})} : {error:'none'};
  }
  const choose = ({run,id}) => Desk.change(run.person,person => {
    const job = person.jobs.find(item => item.id === run.job);
    if (!job || id !== 'tailored' && !person.resumes.some(item => item.id === id)) return false;
    if (id !== 'tailored') job.resumeId = id;
    if (job.cv) job.cv.off = id !== 'tailored';
  }).then(() => ({ok:true}));
  /** What else is saved, for after this one was sent. */
  async function next({run}) {
    const person = await Desk.get(run.person);
    return {jobs:(person?.jobs || []).filter(job => job.id !== run.job && !job.archived && ['saved','ready'].includes(job.state)).sort((a,b) => Number(b.state === 'ready') - Number(a.state === 'ready') || b.updated - a.updated).slice(0,3)
      .map(job => ({title:job.title,company:job.company,location:job.location.slice(0,80),url:ApplicationKit.employerUrl(job)})).filter(job => job.url)};
  }
  /** Kept here until AutoApply is open and can pass it on. */
  async function report(message) {
    const {person} = await find(message);
    if (!person || !text(message.text,3000)) return {error:'empty'};
    const entry = {topic:'form',message:String(message.text).trim().slice(0,3000),context:{page:text(message.page?.url,400),extension:text(message.version,20),step:text(message.step,60)},at:Date.now()};
    await Desk.change(person.id,saved => { saved.outbox = [...(saved.outbox || []),entry].slice(-20); });
    return {ok:true};
  }
  const applied = ({run}) => Desk.change(run.person,person => {
    const job = person.jobs.find(item => item.id === run.job);
    if (!job || job.state === 'submitted') return false;
    Object.assign(job,{state:'submitted',submittedAt:Date.now(),stage:'applied',approval:null,parked:null,attempt:null,updated:Date.now(),note:'Recorded from the employer’s page by you.'});
  }).then(() => ({ok:true}));
  const handlers = {look,begin,learn,have,tailor,file,choose,next,report,applied};
  async function reply(message) {
    if (!ready()) return {signedOut:true};
    const what = message.what;
    if (['learn','tailor','file','choose','next','applied'].includes(what) && !message.run) return {error:'failed'};
    return await handlers[what](message) || {};
  }
  return {asks,reply,ready};
})();
