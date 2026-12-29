// The optional AutoApply browser extension opens an employer's form in a background tab
// of this browser. This file answers it. Every answer, limit and choice is read here, from
// this browser's storage, at the moment the form asks. Nothing passes through a server.
const Extension = (() => {
  // The Chrome Web Store page. Until it is filled in, only admins see the extension page.
  const listing = '';
  const live = ['preparing','sending','verify','signin','opened','check'];
  // Not employers' own forms. These send applicants elsewhere or do not allow automation.
  const boards = /(?:^|\.)(?:jobbank\.gc\.ca|linkedin\.com|indeed\.com|glassdoor\.(?:com|ca)|monster\.com|ziprecruiter\.com)$/;
  const silence = 5 * 60000;
  const waiting = new Map();
  const texts = new Map();
  const heard = new Map();
  let info = null;
  const changed = () => window.dispatchEvent(new Event('queue:paint'));
  const tell = (title, body) => window.dispatchEvent(new CustomEvent('queue:status',{detail:{title,body}}));
  const connected = () => !!info;
  const hostOf = value => {
    try { return new URL(value).hostname; } catch { return ''; }
  };
  /** Is this version of the extension from before that one? */
  function older(version, than) {
    const [a,b] = [version,than].map(text => String(text || '').split('.').map(part => Number(part) || 0));
    for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
    return false;
  }

  // ---- which jobs it can handle ----
  function matches(origins, url) {
    const host = url.startsWith('https://') && hostOf(url);
    return !!host && origins.some(pattern => {
      const place = /^(?:https|\*):\/\/([^/]+)\/\*$/.exec(pattern)?.[1];
      if (!place) return pattern === '<all_urls>';
      return place === '*' || (place.startsWith('*.') ? host === place.slice(2) || host.endsWith(place.slice(1)) : host === place);
    });
  }
  /** The page to open for a job. Greenhouse forms also live at their own address. */
  function target(job) {
    const url = ApplicationKit.employerUrl(job);
    if (job.ats === 'greenhouse' && url && !/(?:^|\.)greenhouse\.io$/.test(hostOf(url)) && /^[\w-]+$/.test(job.board || '') && /^\d+$/.test(job.externalId || '')) {
      return `https://job-boards.greenhouse.io/embed/job_app?for=${job.board}&token=${job.externalId}`;
    }
    return url;
  }
  function covers(job) {
    if (!info) return false;
    const url = target(job);
    return !!url && !boards.test(hostOf(url)) && matches(info.origins,url);
  }

  // ---- messages ----
  function request(type, data = {}, limit = 9000) {
    return new Promise(done => {
      const id = Desk.key();
      const timer = setTimeout(() => {
        waiting.delete(id);
        done({error:'gone'});
      },limit);
      waiting.set(id,value => {
        clearTimeout(timer);
        done(value || {});
      });
      window.postMessage({autoapplySite:1,type,id,data},location.origin);
    });
  }
  function update(next) {
    const before = JSON.stringify(info);
    info = next?.version && Array.isArray(next.origins) ? {version:String(next.version),origins:next.origins.map(String),gmail:next.gmail === true} : null;
    if (JSON.stringify(info) !== before) window.dispatchEvent(new Event('extension:change'));
  }
  const refresh = () => request('info').then(update);
  /** Timers in a hidden tab are slowed down. The extension keeps time then. */
  async function wait(ms) {
    if (!info || !document.hidden) return new Promise(done => setTimeout(done,ms));
    const reply = await request('wait',{ms},ms + 9000);
    if (reply.error) update(null);
  }
  const control = (type, data) => info ? request(type,data) : Promise.resolve({error:'gone'});

  // ---- what each result means for the job ----
  const kindOf = need => {
    const some = need.options?.length > 0;
    switch (need.kind) {
      case 'agree': return 'agree';
      case 'textarea': return 'textarea';
      case 'list': return some ? 'multi' : 'text';
      case 'buttons': case 'select': case 'radio': case 'combo':
      case 'pick': return some ? 'choice' : need.kind === 'buttons' ? 'yesno' : 'text';
      default: return {email:'email',tel:'phone',date:'date',number:'number',month:'month'}[need.type] || 'text';
    }
  };
  const isResume = need => /\b(?:r[eé]sum[eé]|cv|curriculum vitae)\b/i.test(`${need.label} ${need.hint || ''}`);
  const own = need => need.kind === 'history' ? {id:'$history',label:'Check your work history',kind:'history',required:true} : need.id === '$password' ? {id:need.id,label:'Password for employer accounts (at least 8 characters)',kind:'password',required:true} :
    /^\$site:https:\/\/[^/]+$/.test(need.id || '') ? {id:need.id,label:`Use my employer password on ${hostOf(need.id.slice(6))}`,kind:'agree',required:true} : null;
  function missing(person, job, needs) {
    const byHand = note => ({state:'opened',note});
    const list = [];
    for (const need of needs || []) {
      const label = FormAnswers.tidy(need.label).slice(0,600);
      const special = own(need);
      if (special) list.push(special);
      else if (need.kind === 'file') {
        if (!isResume(need)) return byHand(`Asks for a file AutoApply does not have: ${label.slice(0,80) || 'an upload'}. Finish it on the employer’s page.`);
        if (person.resumes.length) return byHand('Your résumé could not be attached. Add it on the employer’s page.');
        list.push({id:'$resume',label:'Résumé (PDF or Word)',kind:'resume',required:true});
      } else if (!FormAnswers.key(label)) return byHand('One field on this form could not be read. Finish it on the employer’s page.');
      else list.push({id:`q:${FormAnswers.key(label)}`,label,kind:kindOf(need),options:(need.options || []).map(String),max:need.max || 0,required:true,wrong:need.wrong === true,
        ...(typeof need.about === 'string' && need.about.length > label.length ? {about:FormAnswers.tidy(need.about).slice(0,3000)} : {})});
    }
    const unique = list.filter((need,i) => list.findIndex(other => other.id === need.id) === i);
    if (!unique.length) return byHand('This form needs a look. Finish it on the employer’s page.');
    // Answered before and still open, so asking again would only go in circles.
    if (unique.every(need => !need.wrong && need.kind !== 'password' && job.replies?.[need.id])) return byHand(`Your answer would not go into this form: ${unique[0].label.slice(0,80)}. Finish it on the employer’s page.`);
    const wrong = unique.filter(need => need.wrong);
    return {state:'details',needs:unique,sentAt:null,note:unique[0].id === '$history' ? 'This form asks for your past jobs. Check your work history once.' : wrong.length === unique.length ? wrong.length === 1 ? `The form did not accept: ${wrong[0].label.slice(0,90)}` : `The form did not accept ${wrong.length} answers.` :
      unique.length === 1 ? 'One answer is missing.' : `${unique.length} answers are missing.`};
  }
  /** Changes one saved job to match what happened on the employer's page. */
  function record(person, job, result) {
    const over = {approval:null,spec:null,parked:null};
    const sending = job.state === 'sending' || job.state === 'check';
    const unsure = {...over,state:'check',note:'The employer’s page did not confirm it. Check before doing anything else. It will not be sent again.'};
    const refused = note => ({...over,state:'ready',refused:true,note});
    const outcome = () => {
      switch (result.state) {
        case 'sent': return {...over,state:'submitted',submittedAt:Date.now(),stage:'applied',attempt:null,receipt:`Confirmation page on ${String(result.host || hostOf(job.url)).slice(0,120)}`,note:'Sent from this browser.'};
        case 'missing': return {...over,...missing(person,job,result.needs)};
        case 'parked': {
          const state = ['challenge','code','mail'].includes(result.why) ? 'verify' : result.why === 'login' ? 'signin' : 'opened';
          return {approval:null,parked:String(result.why || 'stuck').slice(0,20),state,openedAt:Date.now(),
            ...(state === 'verify' ? {verifyAt:Date.now()} : {}),note:String(result.text || '').slice(0,240)};
        }
        case 'duplicate': return {...over,state:'check',note:'The employer says you already applied. Check before doing anything else.'};
        case 'closed': return {...over,state:'closed',note:'The employer’s page says this job is no longer open.'};
        case 'cap': return {...over,state:'review',capped:true,note:`Your daily limit of ${person.search.dailyCap} is reached. This one goes out when there is room again.`};
        case 'unsure': return unsure;
        case 'halted': return sending ? unsure : {...over,state:'opened',note:'You stopped this one. Finish it on the employer’s page, or start it again.'};
        case 'gone':
          if (sending) return unsure;
          return job.state === 'preparing' ? refused('The employer’s tab was closed before it was sent.') :
            {...over,state:'opened',note:'That tab was closed before it was sent. Start it again, or finish it on the employer’s page.'};
        case 'elsewhere': return sending ? unsure : refused('The form is on a site the extension may not open. Allow all employer sites in the extension, or finish it there.');
        default: return sending ? unsure : refused('The employer’s form could not be opened. Try again or finish it on their page.');
      }
    };
    Object.assign(job,outcome(),{updated:Date.now()});
    return job;
  }
  /** The last question before anything is sent. Runs inside one storage transaction. */
  function gate(person, job) {
    if (person.stopped) return {hold:'stopped'};
    if (person.oneClick !== true || person.autoSubmit !== true) return {hold:'submit'};
    if (DeviceQueue.sentToday({jobs:person.jobs.filter(other => other.id !== job.id)}) >= person.search.dailyCap) return {hold:'cap'};
    const queued = ['preparing','sending'].includes(job.state);
    Object.assign(job,{state:queued ? 'sending' : 'check',parked:null,sentAt:Date.now(),updated:Date.now(),
      note:queued ? 'Sending on the employer’s page…' : 'Waiting for the employer’s confirmation…'});
    return {ok:true};
  }

  // ---- questions from the employer's page ----
  const mine = (person, run) => {
    const job = person?.jobs.find(item => item.id === run.job);
    // Someone filling in a form by hand may do so for a job that is already recorded as sent.
    const open = live.includes(job?.state) || job?.guided && ['submitted','closed'].includes(job.state);
    return job && job.attempt === run.attempt && open ? job : null;
  };
  /** Changes this run's job, or reports that the run is out of date. */
  async function edit(run, callback) {
    let value;
    const saved = await Desk.change(run.person,person => {
      const job = mine(person,run);
      if (!job) return false;
      value = callback(person,job);
      if (value?.hold) return false;
    });
    return value || (saved ? {ok:true} : {stale:true});
  }
  async function password(person, job, origin, agreed = false) {
    const host = hostOf(origin);
    const site = `$site:${origin}`;
    if (!Bridge.accountSites.test(host) && !(person.passwordSites || []).includes(origin)) {
      if (!agreed && job.replies?.[site] !== 'Yes') return {need:{id:site,label:'',kind:'agree'}};
      await Desk.change(person.id,saved => { saved.passwordSites = [...new Set([...(saved.passwordSites || []),origin])].slice(-200); });
    }
    const secret = await Vault.read();
    return secret ? {password:secret,known:(person.employerAccounts || []).includes(origin)} : {need:{id:'$password',label:'',kind:'password'}};
  }
  async function answers(person, job, message) {
    const result = Bridge.reply(person,job,Bridge.checked(message.fields));
    const attached = await Bridge.files(person,job,result.files);
    // Remember which résumé this employer gets.
    if (attached.sent && attached.sent.key !== job.sent?.key) await Desk.change(person.id,saved => {
      const item = saved.jobs.find(entry => entry.id === job.id);
      if (!item || item.attempt !== job.attempt) return false;
      item.sent = attached.sent;
    });
    const files = await Promise.all(attached.out.map(async ({bytes,...file}) => ({...file,data:await ApplicationKit.readFile(new Blob([bytes]),AbortSignal.timeout(20000))})));
    return {fills:result.fills,left:[...result.left,...attached.missing],files};
  }
  async function reply(message) {
    const {run,what} = message;
    // The side panel's own questions. They are the applicant's presses on that page, not the queue's work.
    if (typeof Copilot !== 'undefined' && Copilot.asks.has(what)) return Copilot.reply(message);
    if (typeof Copilot !== 'undefined' && run?.guided) Copilot.ready();
    if (!run || !Desk.permitted()) return {away:true};
    const person = await Desk.get(run.person);
    const job = mine(person,run);
    if (!job) return {stale:true};
    heard.set(run.attempt,Date.now());
    // Stop holds a form that was already open. It carries on after Resume.
    if (person.stopped && !job.guided && ['answers','password','history'].includes(what)) return {away:true,stopped:true};
    switch (what) {
      case 'answers': return answers(person,job,message);
      // Asked for only by a form that takes past jobs or schools one by one.
      case 'history': {
        // A résumé that was just added may not have been read yet.
        if (WorkHistory.unread(person)) await WorkHistory.readJobs(person).catch(() => {});
        const latest = await Desk.get(run.person) || person, history = WorkHistory.entries(latest);
        // Only the open website can read a résumé. The panel says what to do.
        if (!history.work.length && !history.schools.length) return {history,tip:WorkHistory.unread(latest) ? 'unread' : 'none'};
        // Before 2.1 the extension could not tell that nobody has looked at these yet, and Autopilot would have sent them.
        return {history:history.checked || job.guided || !older(message.version,'2.1.0') ? history : {work:[],schools:[]}};
      }
      // One page of the form, as it was when it was left. It stays with this job.
      case 'given':
        await AnswerBook.keep(run.person,job.id,{items:message.items,learn:message.learn !== false,except:!job.guided});
        return {ok:true};
      case 'gate': return edit(run,gate);
      case 'password': return password(person,job,message.origin,job.guided && message.agree === true);
      case 'account':
        await Desk.change(run.person,saved => {
          const others = (saved.employerAccounts || []).filter(origin => origin !== message.origin);
          saved.employerAccounts = message.forget ? others : [...others,message.origin].slice(-400);
        });
        return {ok:true};
      case 'status':
        texts.set(job.id,String(message.text || '').slice(0,120));
        if (job.parked) await edit(run,(saved,item) => {
          Object.assign(item,{parked:null,state:item.state === 'check' ? 'check' : 'opened',note:'Carrying on in its own tab…',updated:Date.now()});
        });
        changed();
        return {ok:true};
      case 'result': {
        const done = await edit(run,(saved,item) => { record(saved,item,message.result || {}); });
        texts.delete(job.id);
        changed();
        if (!done.stale && message.result?.state === 'sent') tell(`Applied: ${job.title}`,`${job.company} confirmed it on their page.`);
        if (!done.stale && message.result?.state === 'missing') tell('An answer is needed',`${job.title} · ${job.company}`);
        return done;
      }
      default: return {error:'failed'};
    }
  }
  window.addEventListener('message',event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.autoapplyExtension !== 1) return;
    const {type,id,data} = event.data;
    if (type === 'info') update(data);
    if (type === 'done') {
      waiting.get(id)?.(data);
      waiting.delete(id);
    }
    if (type === 'ask') reply(data).catch(() => ({away:true})).then(answer =>
      window.postMessage({autoapplySite:1,type:'reply',id,data:answer},location.origin));
  });

  // ---- running one application ----
  /** Opens the form and returns when this application no longer holds up the queue. */
  async function apply(person, job, signal) {
    if (job.guided) await Desk.change(person.id,saved => {
      const item = saved.jobs.find(entry => entry.id === job.id);
      if (item) item.guided = false;
    });
    const run = {person:person.id,job:job.id,attempt:job.attempt,title:job.title,company:job.company,email:ApplicationKit.fields(person).email};
    heard.set(run.attempt,Date.now());
    const end = () => { control('stop',{attempt:run.attempt}); };
    signal.addEventListener('abort',end,{once:true});
    try {
      const started = await request('start',{run,url:target(job)},15000);
      if (signal.aborted) return end();
      if (started.error) {
        if (started.error === 'gone') update(null);
        return await edit(run,(saved,item) => { record(saved,item,{state:started.error === 'elsewhere' ? 'elsewhere' : 'failed'}); });
      }
      while (!signal.aborted) {
        const now = mine(await Desk.get(run.person),run);
        if (!now || !['preparing','sending'].includes(now.state)) return;
        if (Date.now() - heard.get(run.attempt) > silence) {
          end();
          return await edit(run,(saved,item) => { record(saved,item,{state:'gone'}); });
        }
        let wake;
        const moved = new Promise(done => {
          wake = done;
          window.addEventListener('desk:change',done,{once:true});
          signal.addEventListener('abort',done,{once:true});
        });
        await Promise.race([moved,wait(4000)]);
        window.removeEventListener('desk:change',wake);
        signal.removeEventListener('abort',wake);
      }
    } finally {
      signal.removeEventListener('abort',end);
      heard.delete(run.attempt);
      texts.delete(job.id);
      changed();
    }
  }
  return {listing,connected,info:() => info,older,refresh,covers,target,matches,record,gate,apply,wait,
    stop:job => job?.attempt ? control('stop',{attempt:job.attempt}) : Promise.resolve(),
    show:id => control('show',{job:id}),
    again:id => control('again',{job:id}),
    status:id => texts.get(id) || ''};
})();
if (typeof document !== 'undefined') Extension.refresh();
