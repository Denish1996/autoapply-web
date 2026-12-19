// Browser-only queue. No task messages, server fallbacks, alarms or background sync.
const DeviceQueue = (() => {
  const work = new Set(['queued','preparing','approved','sending']);
  const waiting = new Set(['ready','details','review','verify','check','opened','signin']);
  const uncertain = 'The connection ended before a receipt arrived. Check with the employer. This job will not be sent again automatically.';
  const usable = () => navigator.onLine && document.visibilityState === 'visible';
  const jobsFor = person => person.jobs.filter(j => work.has(j.state) || waiting.has(j.state));
  const sameDay = at => at && new Date(at).toDateString() === new Date().toDateString();
  const sentToday = person => person.jobs.filter(j => j.state === 'submitted' && sameDay(j.submittedAt)).length;
  const touched = (item, changes) => Object.assign(item,changes,{updated:Date.now()});
  let owner;
  let active;
  let timer;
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
  function cancel() {
    clearTimeout(timer);
    active?.controller.abort();
    changed();
  }
  function wake(wait = 0) {
    clearTimeout(timer);
    if (owner && !cancelled && usable() && Desk.current() === owner) {
      timer = setTimeout(() => pump().catch(failed),wait);
    }
    changed();
  }
  function failed(error) {
    if (error.name === 'AbortError') return;
    cancelled = true;
    cancel();
    message('Queue paused', 'This browser could not save progress. Check available storage and try Resume.');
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
        if (item.state === 'preparing') touched(item,{state:'queued'});
        if (item.state === 'approved') touched(item,{state:'review',approval:null,note:'Stopped. Review before sending.'});
        if (item.state === 'sending') touched(item,{state:'check',approval:null,note:uncertain});
      }
    });
    message('Queue stopped','Nothing else will run until you press Resume.');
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
  function enqueue(person, rows) {
    const found = [];
    if (!person.jobs.some(j => work.has(j.state))) person.batch = [];
    for (const row of rows) {
      const next = ApplicationKit.job(row);
      const prior = person.jobs.find(j => j.identity === next.identity);
      if (prior) {
        found.push(prior);
        continue;
      }
      if (person.jobs.filter(j=>work.has(j.state)).length >= 100) throw new Error('Finish the current batch before adding more than 100 jobs.');
      person.jobs.push(next);
      person.batch.push(next.id);
      found.push(next);
    }
    return found;
  }
  async function add(rows) {
    const id = owner;
    let selected;
    let size;
    const saved = await Desk.change(id,person => {
      if (id !== owner || Desk.current() !== id) throw new Error('Profile changed. Check the selected person.');
      const before = person.jobs.length;
      selected = enqueue(person,rows);
      size = person.jobs.length - before;
    });
    if (id !== owner) return;
    if (size) {
      const note = saved.stopped ? 'Queue stopped. Press Resume when ready.' : !usable() ? 'Saved on this device. Processing resumes when you return online.' : 'Preparing on this device.';
      message(`${size} ${size === 1 ? 'job' : 'jobs'} queued`,note);
      wake();
    } else message('Already tracked','No duplicate was added.');
    return selected[0]?.id;
  }
  function edit(id, callback) {
    const personId = owner;
    return Desk.change(personId, person => {
      if (personId !== owner || personId !== Desk.current()) throw new Error('Profile changed.');
      const item = person.jobs.find(job => job.id === id);
      if (!item) throw new Error('This job is no longer in the queue.');
      callback(item,person);
      item.updated = Date.now();
    });
  }
  async function approve(id, snapshot) {
    if (!usable()) throw new Error('Return online to approve this application.');
    await edit(id,(item,person) => {
      if (cancelled || person.stopped) throw new Error('Resume the queue first.');
      if (item.state !== 'review' || !item.spec || item.spec.revision !== person.settingsRevision ||
          JSON.stringify(item.spec) !== snapshot || !ApplicationKit.provider(item.url).endpoint) {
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
  function invalidate(person) {
    person.settingsRevision++;
    for (const item of person.jobs) {
      if (['details','review','approved','preparing'].includes(item.state)) {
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
    const heading = stopped ? 'Queue stopped' : !busy.length ? need ? 'Ready for you' : 'Queue complete' :
      offline ? 'Paused · offline' : document.hidden ? 'Paused · tab hidden' : current.state === 'sending' ? 'Sending application' : 'Preparing applications';
    return {all, busy, current, need, sent, processed, total:batch.length, heading, stopped, offline};
  }
  async function process(run,person,item) {
    const signal = run.controller.signal;
    const approval = item.state === 'approved' ? item.approval : null;
    const revision = person.settingsRevision;
    const attempt = Desk.key();
    run.item = item.id;
    const update = callback => Desk.change(run.id, p => {
      const current = p.jobs.find(j=>j.id === item.id);
      if (!current || p.stopped || !valid(run) || p.settingsRevision !== revision) return false;
      return callback(current,p);
    });
    const claimed = await update(job => {
      if (job.state !== item.state || job.updated !== item.updated) return false;
      touched(job,{attempt, state:approval ? 'approved' : 'preparing',note:'Checking the employer listing…'});
    });
    if (!claimed) return;
    guard(run);
    const stillMine = current => current.attempt === attempt && ['preparing','approved'].includes(current.state);
    let result;
    try {
      result = await ApplicationKit.prepare(claimed,item,signal);
    } catch (error) {
      guard(run);
      result = {state:'ready',note:'Could not verify this listing. Check the original site before applying.',spec:null};
    }
    guard(run);
    let body;
    if (approval && result.state === 'review' && approval === JSON.stringify(result.spec) &&
        Date.now()-item.approvedAt < 10*60000 && sentToday(claimed) < claimed.search.dailyCap) {
      try { body = await ApplicationKit.payload(claimed,item,signal); }
      catch {
        guard(run);
        result = {state:'details',note:'Check your saved résumé and profile before sending.',spec:null};
      }
    }
    guard(run);
    if (!body) {
      if (approval && result.state === 'review') result.note = 'Check the current details, daily limit and employer before approving again.';
      await update(current => {
        if (!stillMine(current)) return false;
        touched(current,{...result,approval:null,attempt:null});
      });
      return;
    }
    const marked = await update((job,p) => {
      if (!stillMine(job) || job.approval !== approval || sentToday(p) >= p.search.dailyCap) return false;
      touched(job,{state:'sending',note:'Sending directly to the employer. Waiting for a receipt…'});
    });
    if (!marked) return;
    let outcome;
    try {
      guard(run);
      const target = marked.jobs.find(j => j.id === item.id);
      message('Application sending', 'Sending directly to the employer. Keep this tab open.');
      outcome = await ApplicationKit.sendApproved(target,body,signal);
    } catch { outcome = {state:'check',note:uncertain}; }
    // A confirmed receipt is a fact even if Stop raced the response. No other
    // state than 'submitted' with a receipt can supersede Stop's 'check'.
    await Desk.change(run.id,p => {
      const current = p.jobs.find(job=>job.id === item.id);
      if (!current || current.attempt !== attempt) return false;
      if (current.state !== 'sending' && !(outcome.receipt && current.state === 'check')) return false;
      touched(current,{...outcome,approval:null,attempt:null});
    });
    if (owner === run.id) message(outcome.receipt ? 'Application received' : 'Check application',outcome.note);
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
  async function processAll(run) {
    guard(run);
    let person = await Desk.get(run.id);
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
      if (next.state === 'approved') {
        run.wait = 3200;
        break;
      }
      await new Promise(resolve => setTimeout(resolve,100));
    }
    if (valid(run) && count && !run.wait) {
      const status = counts(person);
      if (status.need) message('Applications prepared',`${status.need} ${status.need === 1 ? 'job needs' : 'jobs need'} your attention in Queue.`);
      else if (!status.sent) message('Queue checked','See Applications for closed listings.');
    }
  }
  async function pump() {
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
        if (person && !person.stopped && person.jobs.some(job=>work.has(job.state))) wake(run.wait || 150);
      }
    }
  }
  window.addEventListener('pagehide',cancel);
  window.addEventListener('offline',cancel);
  document.addEventListener('visibilitychange',() => document.hidden ? cancel() : wake());
  window.addEventListener('online',()=>wake());
  window.addEventListener('pageshow',()=>wake());
  window.addEventListener('storage',() => { if (owner !== Desk.current()) cancel(); });
  return {work,waiting,usable,jobsFor,sentToday,attach,detach,stop,resume,sync,enqueue,add,edit,approve,
    invalidate,counts,recover,cancel,wake};
})();
