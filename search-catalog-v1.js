// Account listings have persistent tracker IDs. Public index hits are read-only
// suggestions until the user explicitly imports a link. Never invent an ID or fit.
const CareerIndex = (() => {
  let worker;
  let state;
  let serial = 0;
  let timer;
  let history;
  const optedIn = new Set();
  const keyFor = owner => `aa.ignored.jobs.${owner}`;
  function hidden(owner) {
    try { return new Set(JSON.parse(store.get(keyFor(owner)) || '[]')); }
    catch { return new Set(); }
  }
  function remember(job) {
    if (!job || !S.userId) return;
    const previous = hidden(S.userId);
    previous.add(JobSearch.identity(job));
    store.set(keyFor(S.userId),JSON.stringify([...previous].slice(-600)));
    if (state?.owner === S.userId) {
      state.skip.add(JobSearch.identity(job));
      state.skip.add(JobSearch.jobShape(job));
    }
  }
  function invalidateHistory() { history = null; }
  function excluded(owner) {
    if (!history || history.owner !== owner || Date.now() - history.at > 180000) {
      const seen = api(`${U()}/jobs?status=applications`).catch(() => []);
      const queued = api(`${U()}/feed?view=saved&all=1&limit=1000`).catch(() => null);
      const promise = Promise.all([seen,queued]).then(([seen,queue]) => {
        const rows = [...(Array.isArray(seen) ? seen : []), ...(queue?.rows || []).filter(job=>job.saved)];
        return rows.flatMap(job => [JobSearch.identity(job),JobSearch.jobShape(job)]).filter(Boolean);
      });
      const deadline = new Promise(resolve => setTimeout(() => resolve([]), 5000));
      history = {owner,at:Date.now(),promise:Promise.race([promise,deadline])};
    }
    return history.promise;
  }
  function cancel(terminate = false) {
    clearTimeout(timer);
    ++serial;
    if (worker) {
      if (terminate) { worker.terminate(); worker = null; }
      else if (state?.busy) worker.postMessage({});
    }
    state = null;
  }
  function publicChecks(rows, strict) {
    // Public board catalogs can be large. Share FreshJobs' cache/backoff and
    // bound the number of employer requests, especially for broad searches.
    const refs = new Map();
    for (const job of rows) {
      if (!job.board || !(job.ats === 'greenhouse' || (strict && job.ats === 'ashby'))) continue;
      refs.set(`${job.ats}:${job.board}`,job);
      if (refs.size >= (strict ? 10 : 5)) break;
    }
    return refs.size ? FreshJobs.batch([...refs.values()]) : null;
  }
  function listed(session, plan) {
    const filters = session.filter;
    const current = [];
    for (const indexed of session.rows) {
      const row = indexed.ats ? FreshJobs.inspect(indexed) : indexed;
      if (row.freshness.closed || (filters.verified && !row.freshness.live)) continue;
      if (row.freshness.live) {
        const hit = JobSearch.evidence(row,plan,filters);
        if (!hit || !JobCountries.matches(row,filters.country)) continue;
        if (row.freshness.changed) {
          const text = `${row.location} ${row.title}`;
          row.workplace = /\bhybrid\b/i.test(text) ? 'hybrid' : /\bremote\b/i.test(text) ? 'remote' :
            /\bon[- ]?site\b/i.test(text) ? 'onsite' : '';
        }
        if (!JobSearch.allowed(row,filters)) continue;
        row.evidence = hit;
      }
      const date = row.freshness.time || indexed.freshness.time;
      if (!date || Date.now()-date > (filters.days || 30)*86400000) continue;
      current.push({...row,postedAt:date, freshness:{...row.freshness,time:date}});
    }
    return current;
  }
  function start(session) {
    if (session.busy || session.checking || state !== session) return;
    const seq = ++serial;
    session.busy = true;
    session.failed = false;
    const valid = () => state === session && seq === serial && session.owner === S.userId && S.tab === 'jobs';
    const fail = () => {
      if (!valid()) return;
      clearTimeout(timer);
      worker?.terminate();
      worker = null;
      session.busy = false;
      session.failed = true;
      session.notify();
    };
    try {
      worker ||= new Worker('./career-index-v1.js');
      timer = setTimeout(fail,30000);
      worker.onerror = fail;
      worker.onmessage = async event => {
        const result = event.data;
        if (!valid() || result.seq !== seq) return;
        const exclusions = await session.history;
        if (!valid()) return;
        clearTimeout(timer);
        for (const key of exclusions) session.skip.add(key);
        session.rows.push(...result.rows);
        session.visited = result.visited || session.visited;
        session.page++;
        session.busy = false;
        session.failed = !!result.failed;
        session.more = !!result.more;
        session.limited ||= !!result.limited;
        const verify = publicChecks(result.rows,session.filter.verified);
        session.checking = !!verify;
        session.notify();
        if (verify) {
          await verify;
          if (!valid()) return;
          session.checking = false;
          session.notify();
        }
      };
      worker.postMessage({seq,filter:session.filter,page:session.page,visited:session.visited});
    } catch { queueMicrotask(fail); }
  }
  function disabled(f, search) {
    if (!f.query || f.view !== 'all' || OFF || !navigator.onLine || f.autoOnly) return 'off';
    if (search.searchEverywhere === false) return 'preferences';
    if (f.min || f.pay || f.maxexp || f.degree || f.visa) return 'filters';
    if (navigator.connection?.saveData && !optedIn.has(f.uid)) return 'metered';
    if (!JobSearch.compile(f.query).clauses.length) return 'off';
    return '';
  }
  function results(feed, search, notify) {
    const reason = disabled(feed,search);
    if (reason) {
      if (state) cancel();
      return {reason, rows:[],skip:new Set()};
    }
    const filter = {
      query:feed.query,country:feed.country,where:feed.where,days:feed.days,
      titleOnly:feed.titleOnly,verified:feed.verified,workplace:feed.workplace,emp:feed.emp,
      companies:feed.companies,skip:search.skipCompanies,exclude:feed.exclude,noclear:feed.noclear,
      sort:feed.searchSort ?? 'relevance'
    };
    const key = JSON.stringify([feed.uid, filter]);
    if (state?.key === key && Date.now() - state.at < 15*60000) {
      state.notify = notify;
      return state;
    }
    cancel();
    state = {owner:feed.uid,filter,key,at:Date.now(),rows:[],page:0,visited:[],
      skip:hidden(feed.uid),history:excluded(feed.uid),notify};
    start(state);
    return state;
  }
  function more() {
    if (!state && navigator.connection?.saveData) {
      optedIn.add(S.userId);
      return redrawLocation?.();
    }
    if (!state || state.busy || state.owner !== S.userId) return;
    start(state);
    state.notify();
  }
  function status(session, number) {
    if (session.reason === 'off') return '';
    if (session.reason === 'filters') return 'Showing account jobs only. The public index lacks the details needed for these filters.';
    if (session.reason === 'preferences') return 'Search everywhere is off in <button type="button" class="search-action" data-tab="preferences">Job preferences</button>';
    if (session.reason === 'metered') return 'Data saver is on. <button type="button" class="search-action" data-expand-jobs>Search the public index</button>';
    const parts = [];
    if (session.busy) parts.push('Searching more employers…');
    if (session.checking) parts.push('Checking employer listings…');
    if (number) parts.push(`${number.toLocaleString()} from the daily index`);
    if (session.failed) parts.push(session.visited.length ? 'Some sources unavailable' : 'Daily index unavailable');
    if (!session.busy && !session.checking && session.limited) parts.push('Narrow the search for more specific results');
    if (!number && !session.busy && !session.checking && !session.failed) parts.push('No additional matches on this page');
    const link = !session.busy && !session.checking && (session.more || session.failed)
      ? `<button class="search-action" type="button" data-expand-jobs>${session.more ? 'Search more employers' : 'Retry index'}</button>` : '';
    return `<span>${parts.join(' · ')}</span>${link}`;
  }
  return {results,listed,more,status,cancel,remember,invalidateHistory};
})();
