// Device search: no account fetch, online service or personal data in worker queries.
const CareerIndex = (() => {
  const keepFor = 15 * 60000;
  // Matches, Jobs and Autopilot can ask for different things. Each search is kept for a
  // while, so moving between them does not read the index again.
  const sessions = new Map();
  let worker;
  let state;
  let serial = 0;
  let timer;
  const optedIn = new Set();
  /** Stops reading. What was found so far stays and reading goes on when it is asked for again. */
  function pause() {
    clearTimeout(timer);
    ++serial;
    if (worker && state?.busy) worker.postMessage({});
    if (state) {
      state.paused ||= state.busy || state.checking;
      state.busy = state.checking = false;
    }
    state = null;
  }
  function cancel(terminate = false) {
    pause();
    sessions.clear();
    if (worker && terminate) {
      worker.terminate();
      worker = null;
    }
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
        if (!hit) continue;
        if (row.freshness.changed) {
          const text = `${row.location} ${row.title}`;
          row.workplace = /\bhybrid\b/i.test(text) ? 'hybrid' : /\bremote\b/i.test(text) ? 'remote' :
            /\bon[- ]?site\b/i.test(text) ? 'onsite' : '';
        }
        if (!Places.match(row,session.places) || !JobSearch.allowed(row,filters) || !JobFacts.fits(row,filters)) continue;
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
  // Browsers that hide the connection type get a smaller limit on phones. A computer may read the
  // whole index for a narrow search: it is kept on the device for the rest of the day.
  const firstReads = matchMedia('(pointer:coarse)').matches ? 2 : 12;
  const showing = new Set(['home','matches','jobs','autopilot']);
  const onScreen = session => state === session && session.owner === S.userId && showing.has(S.tab);
  function keepGoing(session) {
    const {saveData,type,effectiveType} = navigator.connection || {};
    if (saveData || type === 'cellular' || /2g|3g/.test(effectiveType || '') || !onScreen(session) || !session.more || session.failed || session.limited) return;
    // Home needs only the best few. The pages behind it read on.
    if (session.page >= (S.tab === 'home' ? 2 : firstReads)) return;
    if (listed(session,JobSearch.compile(session.filter.query)).length < enough) {
      start(session);
      session.notify();
    }
  }
  function start(session) {
    if (session.busy || session.checking || state !== session) return;
    const seq = ++serial;
    session.busy = true;
    session.failed = session.paused = false;
    const valid = () => seq === serial && onScreen(session);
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
      worker ||= new Worker('./career-index-v1.js?v=10');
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
        keepGoing(session);
      };
      worker.postMessage({seq,filter:session.filter,page:session.page,visited:session.visited});
    } catch { queueMicrotask(fail); }
  }
  function disabled(f) {
    if (!navigator.onLine) return 'offline';
    if (navigator.connection?.saveData && !optedIn.has(f.uid)) return 'metered';
    if (f.query && !JobSearch.compile(f.query).clauses.length) return 'off';
    return '';
  }
  function results(feed, search, notify) {
    const reason = disabled(feed);
    if (reason) {
      if (state) pause();
      return {reason, rows:[]};
    }
    const list = value => Array.isArray(value) ? value : [];
    const filter = {
      query:feed.query,places:list(feed.places),days:feed.days || 0,
      titleOnly:!!feed.titleOnly,verified:!!feed.verified,direct:!!feed.direct,workplace:list(feed.workplace),emp:list(feed.emp),
      levels:list(feed.levels),cats:list(feed.cats),pay:Number(feed.pay) || 0,payPer:feed.payPer || 'YEAR',
      companies:list(feed.companies),skip:search.skipCompanies,exclude:search.titleExclude,noclear:!!feed.noclear,
      sort:feed.sort || 'relevance'
    };
    const key = JSON.stringify([feed.uid, filter]);
    const held = sessions.get(key);
    if (held && Date.now() - held.at < keepFor) {
      if (state !== held) {
        pause();
        state = held;
      }
      held.notify = notify;
      if (held.paused || !held.page && !held.busy && !held.failed) start(held);
      else if (!held.busy && !held.checking) queueMicrotask(() => keepGoing(held));
      return held;
    }
    pause();
    state = {owner:feed.uid,filter,places:Places.compile(filter.places),key,at:Date.now(),rows:[],page:0,visited:[],notify};
    sessions.delete(key);
    sessions.set(key,state);
    while (sessions.size > 6) sessions.delete(sessions.keys().next().value);
    start(state);
    return state;
  }
  /** Reads the same search again from the start. */
  function refresh() {
    if (state) sessions.delete(state.key);
    pause();
  }
  function more() {
    if (!state && navigator.connection?.saveData) {
      optedIn.add(S.userId);
      return S.redraw?.();
    }
    if (!state || state.busy || state.owner !== S.userId) return;
    start(state);
    state.notify();
  }
  /** One line about the search itself: busy, incomplete or unavailable. */
  function status(session, number) {
    if (session.reason === 'offline') return 'Offline. Your saved applications are still available.';
    if (session.reason === 'off') return 'Enter a title, skill or company.';
    if (session.reason === 'metered') return 'Data saver is on. <button type="button" class="link" data-expand-jobs>Search the public index</button>';
    if (session.busy) return number ? 'Searching more employers…' : 'Searching employers…';
    if (session.checking) return 'Checking which are still open…';
    if (session.failed) return `${session.visited.length ? 'Some sources did not answer.' : 'The job index did not answer.'} <button class="link" type="button" data-expand-jobs>Try again</button>`;
    if (session.limited && number) return 'Add a filter for more specific results.';
    return '';
  }
  return {results,listed,more,status,cancel,pause,refresh};
})();
