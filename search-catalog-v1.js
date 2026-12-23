// Device search: no account fetch, online service or personal data in worker queries.
const CareerIndex = (() => {
  let worker;
  let state;
  let serial = 0;
  let timer;
  const optedIn = new Set();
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
    const limits = strict ? {greenhouse:10,ashby:10,recruitee:10,manatal:12} : {greenhouse:5,recruitee:4,manatal:12};
    for (const job of rows) {
      const ref = `${job.ats}:${job.board}`;
      if (!job.board || !limits[job.ats] || refs.has(ref)) continue;
      refs.set(ref,job);
      limits[job.ats]--;
    }
    return refs.size ? FreshJobs.batch([...refs.values()]) : null;
  }
  function listed(session, plan) {
    const filters = session.filter;
    const current = [];
    for (const indexed of session.rows) {
      const row = indexed.ats ? FreshJobs.inspect(indexed) : indexed;
      if (row.freshness.closed || ((filters.verified || indexed.needsCheck) && !row.freshness.live)) continue;
      if (row.freshness.live) {
        const hit = plan.clauses.length ? JobSearch.evidence(row,plan,filters) : indexed.evidence;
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
      current.push({...row,postedAt:row.freshness.estimated ? '' : date, freshness:{...row.freshness,time:date}});
    }
    return current;
  }
  // One batch is often thin for a specific title. Read on until there is a page of
  // results, within a small limit, and never on a metered phone connection.
  const enough = 60;
  // Browsers that hide the connection type get a smaller limit on phones.
  const firstReads = matchMedia('(pointer:coarse)').matches ? 2 : 4;
  function keepGoing(session, valid) {
    const metered = navigator.connection?.saveData || navigator.connection?.type === 'cellular';
    if (metered || !valid() || !session.more || session.failed || session.limited || session.page >= firstReads) return;
    if (listed(session,JobSearch.compile(session.filter.query)).length < enough) {
      start(session);
      session.notify();
    }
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
      worker ||= new Worker('./career-index-v1.js?v=6');
      timer = setTimeout(fail,30000);
      worker.onerror = fail;
      worker.onmessage = async event => {
        const result = event.data;
        if (!valid() || result.seq !== seq) return;
        clearTimeout(timer);
        session.rows.push(...result.rows);
        session.visited = result.visited || session.visited;
        session.page++;
        session.busy = false;
        session.failed = !!result.failed;
        session.more = !!result.more;
        session.limited ||= !!result.limited;
        const verify = publicChecks(result.rows,session.filter.verified || session.filter.direct);
        session.checking = !!verify;
        session.notify();
        if (verify) {
          await verify;
          if (!valid()) return;
          session.checking = false;
          session.notify();
        }
        keepGoing(session,valid);
      };
      worker.postMessage({seq,filter:session.filter,page:session.page,visited:session.visited});
    } catch { queueMicrotask(fail); }
  }
  function disabled(f, search) {
    if (!navigator.onLine) return 'offline';
    if (navigator.connection?.saveData && !optedIn.has(f.uid)) return 'metered';
    if (f.query && !JobSearch.compile(f.query).clauses.length) return 'off';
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
      titleOnly:feed.titleOnly,verified:feed.verified,direct:!!feed.direct,workplace:feed.workplace,emp:feed.emp,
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
      notify};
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
    if (session.reason === 'offline') return 'Offline · Your saved queue is still available.';
    if (session.reason === 'off') return 'Enter a title, skill or company.';
    if (session.reason === 'metered') return 'Data saver is on. <button type="button" class="search-action" data-expand-jobs>Search the public index</button>';
    const parts = [];
    if (session.busy) parts.push('Searching employers…');
    if (session.checking) parts.push('Checking employer listings…');
    if (number) parts.push(`${number.toLocaleString()} from the daily index`);
    if (session.failed) parts.push(session.visited.length ? 'Some sources unavailable' : 'Daily index unavailable');
    if (!session.busy && !session.checking && session.limited) parts.push('Narrow the search for more specific results');
    if (!number && !session.busy && !session.checking && !session.failed) parts.push('No additional matches on this page');
    const link = !session.busy && !session.checking && (session.more || session.failed)
      ? `<button class="search-action" type="button" data-expand-jobs>${session.more ? 'Search more employers' : 'Retry index'}</button>` : '';
    return `<span>${parts.join(' · ')}</span>${link}`;
  }
  return {results,listed,more,status,cancel};
})();
