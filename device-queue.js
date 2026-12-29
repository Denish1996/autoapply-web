// Browser-only queue. No task messages, server fallbacks, alarms or background sync.
const DeviceQueue = (() => {
  const work = new Set(['queued','preparing','approved','sending']);
  const waiting = new Set(['ready','details','tailored','review','verify','check','opened','signin']);
  const uncertain = 'The connection ended before a receipt arrived. Check with the employer. This job will not be sent again automatically.';
  const extension = () => typeof Extension !== 'undefined' && Extension.connected();
  // A hidden tab is slowed down too much to rely on, unless the extension keeps time for it.
  const usable = () => navigator.onLine && (document.visibilityState === 'visible' || extension());
  const jobsFor = person => person.jobs.filter(j => work.has(j.state) || waiting.has(j.state));
  const sameDay = at => at && new Date(at).toDateString() === new Date().toDateString();
  // Applications AutoApply sent itself today, including any without a receipt yet.
  const sentToday = person => person.jobs.filter(j => (['sending','check'].includes(j.state) || j.state === 'submitted' && j.receipt) &&
    sameDay(j.sentAt || j.submittedAt)).length;
  const direct = item => !!ApplicationKit.direct(item);
  const oneClick = item => direct(item) || typeof Extension !== 'undefined' && Extension.covers(item);
  const touched = (item, changes) => Object.assign(item,changes,{updated:Date.now()});
  let owner;
  let active;
  let timer;
  let turn = 0;
  let unavailable = false;
  let cancelled = false;
  let retryMs = 3000;
  const message = (title, body) => window.dispatchEvent(new CustomEvent('queue:status',{detail:{title,body}}));
  const changed = () => window.dispatchEvent(new Event('queue:paint'));
  const valid = run => active === run && run.id === owner && !run.controller.signal.aborted &&
    !cancelled && usable() && Desk.current() === owner;
  function guard(run) {
    if (!valid(run)) throw new DOMException('Paused','AbortError');
  }
  const pause = ms => extension() ? Extension.wait(ms) : new Promise(resolve => setTimeout(resolve,ms));
  function cancel() {
    clearTimeout(timer);
    turn++;
    active?.controller.abort();
    changed();
  }
  function wake(wait = 0) {
    clearTimeout(timer);
    const mine = ++turn;
    if (owner && !cancelled && usable() && Desk.current() === owner) {
      const go = () => { if (mine === turn) pump().catch(failed); };
      if (document.hidden && extension()) Extension.wait(wait).then(go);
      else timer = setTimeout(go,wait);
    }
    changed();
  }
  function failed(error) {
    if (error.name === 'AbortError') return;
    cancelled = true;
    cancel();
    message('Paused', 'This browser could not save progress. Check available storage and try Resume.');
  }
  function attach(id) {
    cancel();
    owner = id;
    cancelled = false;
    unavailable = false;
    retryMs = 3000;
    wake();
  }
  function detach() {
    cancel();
    owner = null;
    cancelled = true;
  }
  async function stop() {
    // Stop is different from going offline. It survives a reload and an online event.
    cancelled = true;
    cancel();
    const id = owner;
    await Desk.change(id,person => {
      person.stopped = true;
      for (const item of person.jobs) {
        if (item.state === 'preparing') touched(item,{state:'queued',note:''});
        if (item.state === 'approved') touched(item,{state:'review',approval:null,note:'Stopped. Review before sending.'});
        if (item.state === 'sending') touched(item,{state:'check',approval:null,note:uncertain});
      }
    });
    message('Stopped','Nothing else will run until you press Resume.');
  }
  async function resume() {
    const id = owner;
    await Desk.change(id,person => { person.stopped = false; });
    if (id !== owner) return;
    cancelled = false;
    wake();
  }
  function sync(person) {
    if (!person || person.id !== owner || Desk.current() !== owner || person.stopped) {
      if (person?.id === owner && person.stopped) cancelled = true;
      cancel();
      return;
    }
    if (active?.item && !person.jobs.some(job=>job.id === active.item)) cancel();
    cancelled = false;
    if (!active && person.jobs.some(j => work.has(j.state))) wake();
    else changed();
  }
  function track(person, item) {
    if (!person.batch.includes(item.id)) person.batch.push(item.id);
  }
  /** auto: the applicant pressed Apply, so a complete 1-click form may be sent. */
  function enqueue(person, rows, auto = false, pilot = false) {
    const found = [];
    if (!person.jobs.some(j => work.has(j.state))) person.batch = [];
    for (const row of rows) {
      const next = ApplicationKit.job(row);
      const prior = person.jobs.find(j => j.identity === next.identity);
      if (prior && ['saved','skipped'].includes(prior.state)) {
        touched(prior,{state:'queued',approval:null,spec:null,tries:0,refused:false,archived:false,note:'',auto:auto && oneClick(prior)});
        if (pilot) prior.pilot = Date.now();
        track(person,prior);
        found.push(prior);
        continue;
      }
      if (prior) {
        if (auto && oneClick(prior) && !prior.auto) {
          prior.auto = true;
          if (['ready','review'].includes(prior.state) && !prior.refused) {
            touched(prior,{state:'queued',approval:null,spec:null,note:''});
            track(person,prior);
          }
        }
        found.push(prior);
        continue;
      }
      if (person.jobs.filter(j=>work.has(j.state)).length >= 100) throw new Error('Finish the current batch before adding more than 100 jobs.');
      if (auto && oneClick(next)) next.auto = true;
      if (pilot) next.pilot = Date.now();
      person.jobs.push(next);
      person.batch.push(next.id);
      found.push(next);
    }
    return found;
  }
  async function add(rows, {auto = false, pilot = false} = {}) {
    const id = owner;
    let selected;
    let size;
    const saved = await Desk.change(id,person => {
      if (id !== owner || Desk.current() !== id) throw new Error('Profile changed. Check the selected person.');
      const before = new Set(person.jobs.filter(j => work.has(j.state)).map(j => j.id));
      selected = enqueue(person,rows,auto,pilot);
      size = selected.filter(j => work.has(j.state) && !before.has(j.id)).length;
    });
    if (id !== owner) return;
    if (size) {
      const note = saved.stopped ? 'Queue stopped. Press Resume when ready.' : !usable() ? 'Saved on this device. Processing resumes when you return online.' : typeof ResumeTailor !== 'undefined' && ResumeTailor.on(saved) && ResumeTailor.reviewed(saved) ? `Making ${size === 1 ? 'a résumé for it. You approve it' : 'a résumé for each. You approve them'} before anything is sent.` :
        auto && saved.oneClick ? 'Filling in and sending. You can keep browsing.' : 'Preparing on this device.';
      message(`${size} ${size === 1 ? 'job' : 'jobs'} in line`,note);
    } else message('Already in your tracker','No duplicate was added.');
    wake();
    return selected[0]?.id;
  }
  /** Keeps a posting for later. Nothing is prepared or sent. Returns the saved job's id. */
  async function save(row, {description = ''} = {}) {
    const id = owner;
    let kept;
    await Desk.change(id,person => {
      if (id !== owner || Desk.current() !== id) throw new Error('Profile changed. Check the selected person.');
      const next = ApplicationKit.job(row);
      const text = ApplicationMaterials.description(description);
      kept = person.jobs.find(j => j.identity === next.identity);
      if (kept) {
        if (kept.description || !text) return false;
        kept.description = text;
        return;
      }
      kept = Object.assign(next,{state:'saved',savedAt:Date.now(),...(text ? {description:text} : {})});
      person.jobs.push(kept);
    });
    return kept?.id;
  }
  /** Puts jobs that were left for the applicant back in line for one-click applying. */
  async function retry(ids) {
    const id = owner;
    await Desk.change(id,person => {
      if (id !== owner || Desk.current() !== id) throw new Error('Profile changed. Check the selected person.');
      if (!person.jobs.some(j => work.has(j.state))) person.batch = [];
      for (const item of person.jobs) {
        if (!ids.includes(item.id) || !['saved','ready','opened','signin','verify'].includes(item.state)) continue;
        touched(item,{state:'queued',auto:true,refused:false,parked:null,attempt:null,approval:null,spec:null,tries:0,note:''});
        track(person,item);
      }
    });
    if (id === owner) wake();
  }
  function edit(id, callback, options) {
    const personId = owner;
    return Desk.change(personId, (person,storage) => {
      if (personId !== owner || personId !== Desk.current()) throw new Error('Profile changed.');
      const item = person.jobs.find(job => job.id === id);
      if (!item) throw new Error('This job is no longer in the queue.');
      callback(item,person,storage);
      item.updated = Date.now();
    },options);
  }

  // ---- a résumé for each job ----
  /** The facts kept beside the job. The file itself is stored like every other file. */
  const facts = (made, item, person) => ({key:`cv-${item.id}`,name:made.file.name,size:made.file.size,at:Date.now(),revision:person.settingsRevision,
    covered:made.covered,total:made.total,hidden:made.hidden,show:item.cv?.show || [],hide:item.cv?.hide || [],ok:false,off:false});
  /** Makes one unless this job has an approved one, uses the applicant's own file or says too little. */
  async function tailor(person, item) {
    if (typeof ResumeTailor === 'undefined' || !ResumeTailor.on(person) || item.cv?.ok || item.cv?.off || !ResumeTailor.describes(item)) return null;
    const made = await ResumeTailor.make(person,item);
    return {file:made.file,cv:facts(made,item,person)};
  }
  const outdated = (person, item) => ['tailored','saved'].includes(item.state) && !!item.cv && !item.cv.ok && item.cv.revision !== person.settingsRevision;
  /** Changes what the résumé for one job shows, and makes it again. */
  async function retailor(id, change = () => {}) {
    const person = await Desk.get(owner);
    const now = person?.jobs.find(job => job.id === id);
    if (!now?.cv || !['saved','tailored','details','ready','review'].includes(now.state)) throw new Error('This application changed. Open it again.');
    const item = {...now,cv:{...now.cv,show:[...(now.cv.show || [])],hide:[...(now.cv.hide || [])]}};
    change(item.cv);
    const made = await ResumeTailor.make(person,item);
    await edit(id,(job,current,storage) => {
      if (job.state !== now.state || current.settingsRevision !== person.settingsRevision) throw new Error('This application changed. Open it again.');
      job.cv = {...facts(made,item,person),ok:now.cv.ok};
      storage.put(job.cv.key,made.file);
    },{blobs:true});
  }
  /** The applicant pasted what the job asks for. Now there is something to make a résumé from. */
  async function described(id) {
    const person = await Desk.get(owner);
    const now = person?.jobs.find(job => job.id === id);
    if (!now || now.state !== 'saved' && now.cv?.off || !['saved','ready','tailored','review','details'].includes(now.state)) return false;
    const item = {...now,cv:now.cv && {...now.cv,ok:false,off:false}};
    const made = await tailor(person,item);
    if (!made) return false;
    const hold = ResumeTailor.reviewed(person);
    await edit(id,(job,current,storage) => {
      if (job.state !== now.state || current.settingsRevision !== person.settingsRevision) throw new Error('This application changed. Open it again.');
      job.cv = {...made.cv,ok:!hold};
      storage.put(made.cv.key,made.file);
      if (hold && ['ready','review'].includes(job.state)) touched(job,{state:'tailored',approval:null,spec:null,note:'A résumé was made for this job. Look it over before it is sent.'});
      // A form that is ready to send names its attachment, so it is filled in again.
      else if (job.state === 'review') {
        touched(job,{state:'queued',approval:null,spec:null,note:''});
        track(current,job);
      }
    },{blobs:true});
    wake();
    return true;
  }
  /** Goes on after the applicant looked at the résumé. own: send the saved file instead. */
  async function approveResume(ids, {own = false} = {}) {
    const personId = owner;
    const before = await Desk.get(personId);
    // What was on the screen came from the profile as it is now. So must the file.
    if (!own) for (const item of before?.jobs || []) if (ids.includes(item.id) && outdated(before,item)) await retailor(item.id);
    await Desk.change(personId,person => {
      if (personId !== owner || personId !== Desk.current()) throw new Error('Profile changed.');
      if (!person.jobs.some(j => work.has(j.state))) person.batch = [];
      for (const item of person.jobs) {
        if (!ids.includes(item.id) || !['saved','tailored'].includes(item.state) || !item.cv) continue;
        Object.assign(item.cv,{ok:!own,off:own});
        // Made for a job that is only saved so far. It waits there until the applicant applies.
        if (item.state === 'saved') continue;
        // A job for the employer's own page has nothing left to prepare.
        if (!item.auto && !direct(item)) touched(item,{state:'ready',note:'Résumé ready. Apply on the employer’s page.'});
        else {
          touched(item,{state:'queued',approval:null,spec:null,tries:0,note:''});
          track(person,item);
        }
      }
    });
    if (personId === owner) wake();
  }
  /** Takes a job off the list together with the files made for it. */
  function remove(id) {
    return edit(id,(job,person,storage) => {
      if (['approved','sending'].includes(job.state)) throw new Error('This one is being sent. Check its status first.');
      if (job.cv?.key) storage.remove(job.cv.key);
      if (job.given) storage.remove(`given-${job.id}`);
      if (job.sent?.key && job.sent.key !== job.cv?.key && !person.resumes.some(file => file.id === job.sent.key) && !person.jobs.some(other => other.id !== id && other.sent?.key === job.sent.key)) storage.remove(job.sent.key);
      // A job that was applied to is not offered again.
      if (['submitted','check'].includes(job.state)) person.hidden = [...new Set([...person.hidden,JobSearch.identity(job)])].slice(-1000);
      person.jobs = person.jobs.filter(item => item.id !== id);
      person.batch = person.batch.filter(key => key !== id);
    },{blobs:true});
  }
  async function approve(id, snapshot) {
    if (!usable()) throw new Error('Return online to approve this application.');
    await edit(id,(item,person) => {
      if (cancelled || person.stopped) throw new Error('Resume the queue first.');
      if (item.state !== 'review' || !item.spec || item.spec.revision !== person.settingsRevision ||
          JSON.stringify(item.spec) !== snapshot || !direct(item)) {
        throw new Error('Details changed. Review this role again.');
      }
      if (sentToday(person) >= person.search.dailyCap) throw new Error('Daily limit reached. Try again tomorrow.');
      item.approval = snapshot;
      item.approvedAt = Date.now();
      item.state = 'approved';
      item.note = 'Approved. Rechecking the employer form…';
      if (!person.jobs.some(j => j.id !== id && work.has(j.state))) person.batch = [id];
      else if (!person.batch.includes(id)) person.batch.push(id);
    });
    wake();
  }
  /** Saves the missing answers for one application, then lets it continue. */
  async function answer(id, {replies = {}, profile = {}, keep = [], resume = null, approve = false} = {}) {
    const personId = owner;
    await Desk.change(personId,(person,storage) => {
      if (personId !== owner || personId !== Desk.current()) throw new Error('Profile changed.');
      const item = person.jobs.find(job => job.id === id);
      if (!item || item.state !== 'details') throw new Error('This application changed. Open it again.');
      let general = Object.keys(profile).length > 0;
      Object.assign(person.profile,profile);
      if (resume) {
        for (const other of person.resumes) other.isDefault = false;
        person.resumes.push({...resume.record,isDefault:true});
        storage.put(resume.record.id,resume.file);
        general = true;
      }
      if (keep.length && AnswerBook.learn(person,item,keep,[],true)) general = true;
      item.replies = {...item.replies,...replies};
      if (person.oneClick) item.auto = true;
      // New contact details change the résumé too, so it is made again below.
      if (approve && item.cv && !item.cv.off) item.cv.ok = !Object.keys(profile).length;
      if (general) invalidate(person);
      if (item.state !== 'queued') touched(item,{state:'queued',approval:null,spec:null,note:''});
      track(person,item);
    },{blobs:!!resume});
    wake();
  }
  /** Prepared applications are prepared again with what is new. except: the one that is being filled in right now. */
  function invalidate(person, except = '') {
    person.settingsRevision++;
    for (const item of person.jobs) {
      if (item.id !== except && ['details','review','approved','preparing'].includes(item.state)) {
        touched(item,{state:'queued',approval:null,spec:null,note:''});
        if (!person.batch.includes(item.id)) person.batch.push(item.id);
      }
    }
  }
  function counts(person) {
    const batch = person.jobs.filter(j => person.batch.includes(j.id));
    const all = jobsFor(person);
    const busy = all.filter(j=>work.has(j.state));
    const sent = batch.filter(j => j.state === 'submitted').length;
    const processed = batch.filter(j=>!work.has(j.state)).length;
    const need = all.length - busy.length;
    const current = busy.find(j=>['preparing','sending','approved'].includes(j.state)) || busy[0];
    const stopped = person.stopped || cancelled;
    const offline = !navigator.onLine || unavailable;
    const heading = stopped ? 'Stopped' : !busy.length ? need ? 'Ready for you' : 'All done' :
      offline ? 'Paused · offline' : !usable() ? 'Paused · tab hidden' : current.state === 'sending' ? 'Sending application' : 'Preparing applications';
    return {all, busy, current, need, sent, processed, total:batch.length, heading, stopped, offline};
  }
  async function process(run,person,item) {
    const signal = run.controller.signal;
    let approval = item.state === 'approved' ? item.approval : null;
    let sender;
    const revision = person.settingsRevision;
    const attempt = Desk.key();
    run.item = item.id;
    const update = (callback, blobs = false) => Desk.change(run.id, (p,storage) => {
      const current = p.jobs.find(j=>j.id === item.id);
      if (!current || p.stopped || !valid(run) || p.settingsRevision !== revision) return false;
      return callback(current,p,storage);
    },{blobs});
    let claimed = await update(job => {
      if (job.state !== item.state || job.updated !== item.updated) return false;
      touched(job,{attempt, state:approval ? 'approved' : 'preparing',note:'Checking the employer listing…'});
    });
    if (!claimed) return;
    guard(run);
    const stillMine = current => current.attempt === attempt && ['preparing','approved'].includes(current.state);
    async function prepared() {
      try {
        return {tries:0,...await ApplicationKit.prepare(claimed,item,signal)};
      } catch {
        guard(run);
        const tries = (item.tries || 0) + 1;
        if (item.auto && !approval && tries < 3) {
          run.wait = 5000 * tries;
          return {state:'queued',tries,note:'The employer’s system did not answer. Trying again shortly.',spec:null};
        }
        return {state:'ready',tries:0,note:'Could not verify this listing. Check the original site before applying.',spec:null};
      }
    }
    let result = await prepared();
    guard(run);
    // The posting is known now. Make a résumé for it and, unless told otherwise, show it first.
    if (!approval && ['ready','review','details'].includes(result.state)) {
      const made = await tailor(claimed,{...item,...result}).catch(() => null);
      guard(run);
      if (made) {
        const hold = ResumeTailor.reviewed(claimed);
        const asks = result.state === 'details' && result.needs?.length > 0;
        const kept = await update((current,p,storage) => {
          if (!stillMine(current)) return false;
          storage.put(made.cv.key,made.file);
          touched(current,{...result,cv:{...made.cv,ok:!hold},approval:null,...(!hold ? {state:'preparing'} :
            {spec:null,attempt:null,capped:false,...(asks ? {} : {state:'tailored',note:'A résumé was made for this job. Look it over before it is sent.'})})});
        },true);
        if (!kept || hold) return;
        guard(run);
        claimed = kept;
        item = kept.jobs.find(job => job.id === item.id);
        // A form that can be sent from here names its attachment, so it is filled in again with the new one.
        if (direct(item)) result = await prepared();
        guard(run);
      }
    }
    result.capped = false;
    // Pressing Apply was the go-ahead. It covers complete forms only, within the daily limit.
    if (!approval && item.auto && claimed.oneClick === true && result.state === 'review' && !item.refused) {
      if (sentToday(claimed) < claimed.search.dailyCap) {
        approval = JSON.stringify(result.spec);
        sender = 'auto';
      } else {
        result.capped = true;
        result.note = `Ready. Your daily limit of ${claimed.search.dailyCap} is reached, so it goes out tomorrow when you open AutoApply.`;
      }
    }
    let body;
    if (approval && result.state === 'review' && approval === JSON.stringify(result.spec) &&
        (sender || Date.now()-item.approvedAt < 10*60000) && sentToday(claimed) < claimed.search.dailyCap) {
      try { body = await ApplicationKit.payload(claimed,{...item,spec:result.spec},signal); }
      catch {
        guard(run);
        result = {state:'details',note:'Check your saved résumé and profile before sending.',spec:null};
      }
    }
    guard(run);
    // No public application API. The extension fills in the employer's own form instead.
    if (!approval && result.state === 'ready' && item.auto && claimed.oneClick === true && !item.refused && oneClick(item) && typeof Extension !== 'undefined' && Extension.covers(item)) {
      const room = sentToday(claimed) < claimed.search.dailyCap;
      const opened = await update(current => {
        if (!stillMine(current)) return false;
        touched(current,{...result,approval:null,...(room ? {state:'preparing',note:'Opening the employer’s form…'} : {state:'review',capped:true,attempt:null,
          note:`Your daily limit of ${claimed.search.dailyCap} is reached. This one goes out when there is room again.`})});
      });
      if (!opened || !room) return;
      await Extension.apply(opened,opened.jobs.find(j => j.id === item.id),signal);
      run.wait = 1200;
      return;
    }
    if (!body) {
      if (approval && !sender && result.state === 'review') result.note = 'Check the current details, daily limit and employer before approving again.';
      await update(current => {
        if (!stillMine(current)) return false;
        touched(current,{...result,approval:null,attempt:null});
      });
      return;
    }
    const marked = await update((job,p,storage) => {
      if (!stillMine(job) || (sender ? !job.auto || !p.oneClick : job.approval !== approval) || sentToday(p) >= p.search.dailyCap) return false;
      const {resumeId} = result.spec, file = resumeId && ApplicationKit.chooseResume(p,job);
      touched(job,{...(sender ? result : {}),approval,sentAt:Date.now(),state:'sending',note:'Sending directly to the employer. Waiting for a receipt…',
        sent:file ? {key:resumeId,name:file.name,tailored:file.tailored === true} : null});
      // What the employer gets is kept with the job, answer by answer.
      const answers = typeof AnswerBook === 'undefined' ? [] : AnswerBook.fromSpec(result.spec,file?.name,ApplicationKit.fields(p));
      if (answers.length) {
        storage.put(AnswerBook.fileOf(job.id),AnswerBook.pack(answers));
        job.given = {at:Date.now(),count:answers.length};
      }
    },true);
    if (!marked) return;
    run.wait = 3200;
    let outcome;
    try {
      guard(run);
      const target = marked.jobs.find(j => j.id === item.id);
      // The progress bar already shows automatic sends; one notice per job is enough.
      if (!sender) message('Application sending', 'Sending directly to the employer. Keep this tab open.');
      outcome = await ApplicationKit.sendApproved(target,body,signal);
    } catch { outcome = {state:'check',note:uncertain}; }
    if (outcome.state === 'review' && sender && (item.tries || 0) < 2) {
      // Turned away for traffic before the form was read, so it is safe to try later.
      outcome = {...outcome,state:'queued',tries:(item.tries || 0) + 1,note:'The employer’s system is busy. Trying again in a minute.'};
      run.wait = 60000;
    }
    // A confirmed receipt is a fact even if Stop raced the response. No other
    // state than 'submitted' with a receipt can supersede Stop's 'check'.
    await Desk.change(run.id,p => {
      const current = p.jobs.find(job=>job.id === item.id);
      if (!current || current.attempt !== attempt) return false;
      if (current.state !== 'sending' && !(outcome.receipt && current.state === 'check')) return false;
      touched(current,{...outcome,approval:null,attempt:null,...(outcome.state === 'ready' ? {refused:true} : {})});
    });
    if (owner === run.id) message(outcome.receipt ? `Applied: ${item.title}` : outcome.state === 'queued' ? 'Employer busy' : 'Check application',outcome.note);
  }
  function recover(person) {
    let updated = false;
    for (const job of person.jobs) {
      if (job.state === 'sending') {
        touched(job,{state:'check',approval:null,note:uncertain});
        updated = true;
      }
      if (job.state === 'preparing') {
        touched(job,{state:'queued',attempt:null,note:''});
        updated = true;
      }
    }
    return updated;
  }
  /** Applications held back by the daily limit go out once there is room again. */
  function release(person) {
    let room = person.oneClick ? person.search.dailyCap - sentToday(person) : 0;
    let updated = false;
    for (const job of person.jobs) {
      if (room <= 0) break;
      if (!job.capped || job.state !== 'review') continue;
      touched(job,{state:'queued',capped:false,note:''});
      track(person,job);
      room--;
      updated = true;
    }
    return updated;
  }
  async function processAll(run) {
    guard(run);
    let person = await Desk.get(run.id);
    if (person && !person.stopped && person.jobs.some(j=>j.capped)) person = await Desk.change(run.id,release) || person;
    // Résumés waiting for a look follow the profile. This needs no connection.
    for (const item of person?.jobs || []) if (typeof ResumeTailor !== 'undefined' && outdated(person,item) && ResumeTailor.ready(person)) {
      await retailor(item.id).catch(() => {});
      guard(run);
    }
    if (!person || person.stopped || !person.jobs.some(j=>work.has(j.state))) return;
    guard(run);
    if (person.jobs.some(j=>['sending','preparing'].includes(j.state))) {
      person = await Desk.change(run.id,recover) || await Desk.get(run.id);
    }
    guard(run);
    // navigator.onLine alone is not reliable (e.g. captive portals). Verify the
    // static origin before starting. No data, job IDs or profile go in this check.
    try {
      const response = await fetch('./index.html', {method:'HEAD', cache:'no-store', credentials:'omit',
        redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.any([run.controller.signal,AbortSignal.timeout(7000)])});
      if (!response.ok) throw new Error('Offline');
    } catch {
      guard(run);
      unavailable = true;
      run.wait = retryMs;
      retryMs = Math.min(60000,retryMs*2);
      return;
    }
    guard(run);
    unavailable = false;
    retryMs = 3000;
    changed();
    let count = 0;
    while (valid(run)) {
      person = await Desk.get(run.id);
      guard(run);
      if (!person || person.stopped) return;
      const next = person.jobs.find(job=>job.state === 'approved') || person.jobs.find(job=>job.state === 'queued');
      if (!next) break;
      await process(run,person,next);
      run.item = null;
      count++;
      guard(run);
      // Yield to Stop and navigation, and stay below public board rate limits.
      if (run.wait) break;
      await pause(100);
    }
    if (valid(run) && count && !run.wait) {
      const status = counts(person);
      const check = person.jobs.filter(job => job.state === 'tailored').length;
      if (check && check === status.need) message(check === 1 ? 'A résumé is ready' : `${check} résumés are ready`,'Look over each one under Autopilot and approve it. It is sent after that.');
      else if (status.need) message('Applications prepared',`${status.need} ${status.need === 1 ? 'job needs' : 'jobs need'} you under Autopilot.`);
      else if (!status.sent) message('All checked','See Tracker for postings that have closed.');
    }
  }
  async function pump() {
    if (active) active.again = true;
    if (active || cancelled || !owner || !usable() || Desk.current() !== owner) return;
    const run = active = {id:owner,controller:new AbortController()};
    try {
      if (!navigator.locks?.request) {
        throw new Error('Browser needs Web Locks for safe multi-tab processing.');
      }
      await navigator.locks.request(`autoapply:queue:${run.id}`, {ifAvailable:true}, async lock => {
        if (!lock) { run.wait = 1300; return; }
        await processAll(run);
      });
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    } finally {
      if (active === run) active = null;
      changed();
      if (owner && !cancelled && usable()) {
        const person = await Desk.get(owner);
        if (person && !person.stopped && (run.again || person.jobs.some(job=>work.has(job.state)))) wake(run.wait || 150);
      }
    }
  }
  window.addEventListener('pagehide',cancel);
  window.addEventListener('offline',cancel);
  document.addEventListener('visibilitychange',() => usable() ? wake() : cancel());
  window.addEventListener('online',()=>wake());
  window.addEventListener('pageshow',()=>wake());
  window.addEventListener('storage',() => { if (owner !== Desk.current()) cancel(); });
  return {work,waiting,usable,jobsFor,sentToday,attach,detach,stop,resume,sync,enqueue,add,save,retry,edit,answer,approve,tailor,retailor,described,approveResume,remove,
    invalidate,counts,recover,cancel,wake};
})();
