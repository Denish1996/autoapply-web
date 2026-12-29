// Shared by Jobs and the public catalog worker. Ranking describes keyword evidence,
// not the résumé score, whether a listing is open, or permission to apply.
const JobSearch = (() => {
  const clean = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\bc\+\+/g, 'cplusplus').replace(/\bc#/g, 'csharp').replace(/\bf#/g, 'fsharp')
    .replace(/\.net\b/g, ' dotnet ').replace(/\b(node|react|vue|next)\.?js\b/g, '$1js')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalized = value => clean(value)
    .replace(/\b(front|back) end\b/g, '$1end').replace(/\bfull stack\b/g, 'fullstack')
    .replace(/\bco op\b/g, 'coop').replace(/\bsr\b/g, 'senior').replace(/\bjr\b/g, 'junior')
    .replace(/\bmgr\b/g, 'manager').replace(/\bdev ops\b/g, 'devops')
    .replace(/\b(analyst|developer|engineer|scientist|designer|technician|programmer|specialist|accountant|manager|nurse|consultant|coordinator)s\b/g, '$1');
  const equivalents = [
    ['business analyst','business systems analyst','business system analyst','IT business analyst'],
    ['BA','business analyst'], ['business systems analyst','BSA'], ['business intelligence','BI'],
    ['software engineer','software developer','SWE'], ['machine learning','ML'],
    ['power bi','powerbi'], ['node.js','nodejs'], ['.NET','dotnet'],
    ['quality assurance','QA'], ['user experience','UX'], ['user interface','UI'],
    ['artificial intelligence','AI'], ['information technology','IT'],
    ['human resources','HR'], ['site reliability engineer','SRE'],
    ['registered nurse','RN'], ['certified public accountant','CPA'],
    ['frontend','front end'], ['backend','back end'], ['fullstack','full stack'],
    ['senior','Sr'], ['junior','Jr'], ['manager','Mgr'], ['project management office','PMO'],
    ['Royal Bank of Canada','RBC'], ['Toronto Dominion','TD Bank']
  ];
  // Expand only a phrase that occurs in the request. Never expand an expansion.
  function variants(input) {
    const base = clean(input);
    const extra = new Set();
    for (const group of equivalents) {
      const from = group.find(value => ` ${base} `.includes(` ${clean(value)} `));
      if (!from) continue;
      for (const value of group) {
        if (value === from || value === 'BA') continue;
        extra.add(` ${base} `.replace(` ${clean(from)} `, ` ${value} `).trim());
      }
    }
    return [...extra];
  }
  const roles = /\b(analyst|developer|engineer|designer|manager|scientist|specialist|coordinator|architect|administrator|technician|programmer|consultant|officer|lead|director|intern|accountant|nurse|teacher|assistant|clerk|associate|advisor|recruiter|executive|writer|salesperson|driver|product owner|lawyer|auditor|chef|mechanic|operator|cashier|support|representative|supervisor|agent|ceo|cfo|cto|swe|sre|bsa|rn)\b/;
  const skills = /\b(sql|python|power bi|powerbi|excel|tableau|sas|salesforce|sap|jira|scrum|agile|pmp|react|angular|vue|nodejs|javascript|typescript|java|docker|kubernetes|cloud|aws|azure|gcp|cplusplus|csharp|dotnet|golang|swift|kotlin|rust|scala|php|figma|wordpress|autocad|solidworks|cad|matlab|spark|databricks|snowflake|oracle|devops|cybersecurity|linux|machine learning|artificial intelligence|tensorflow|deep learning|etl|accounting|bookkeeping|payroll|quickbooks|bilingual|french|spanish|nursing|first aid|cpa|cnc|forklift|welding)\b/;
  const stop = new Set(['and','of','the','for','in','a','an','to','with']);
  const contained = (text, key) => !!key && ` ${text} `.includes(` ${key} `);
  function compile(query) {
    const alternatives = String(query ?? '').slice(0,300).match(/"[^"\n]+"|[^,;|"\n]+/g) || [];
    const clauses = alternatives.flatMap(part => part.startsWith('"') ? [part] : part.split(/\s+or\s+/i))
      .map(s => s.trim()).filter(Boolean).slice(0,12).map(part => {
        const exact = part.startsWith('"');
        const term = exact ? part.slice(1,-1).trim() : part;
        const key = normalized(term);
        const words = [...new Set(key.split(' ').filter(w => w && !stop.has(w)))];
        const extra = exact ? [] : variants(term);
        const related = [...new Set(extra.map(normalized).filter(x => x && x !== key))];
        return {term, key, words, extra, related, exact, skill: !exact && skills.test(key) && !roles.test(key)};
      }).filter(part => part.key && part.words.length);
    const terms = [...new Set(clauses.map(item => item.term))];
    const lookup = [...new Set([...terms, ...clauses.flatMap(item => item.extra)])].slice(0,24);
    // The account API accepts OR terms. One role anchor lets the client catch
    // intervening words or reversed titles. Never show results on that word alone.
    const anchors = new Set();
    for (const part of clauses) {
      if (part.exact || part.words.length < 2) continue;
      const pick = part.words.findLast(word => roles.test(word)) ||
        part.words.filter(w => !['junior','senior','lead','staff','principal'].includes(w)).sort((a,b) => b.length - a.length)[0];
      if (pick?.length >= 4 && !lookup.some(term => normalized(term) === pick)) anchors.add(pick);
    }
    return {clauses, terms, lookup, anchors:[...anchors].slice(0,4)};
  }

  function titleMatch(title, clause) {
    const { term, key, words, exact, related } = clause;
    if (title === key) return { rank: 6, reason: 'Exact title', term };
    if (contained(title,key)) return { rank: 5, reason: 'Title', term };
    if (exact) return null;
    if (related.some(text => contained(title,text))) return { rank: 4, reason: 'Related title', term };
    if (words.length < 2 || !words.every(word => contained(title,word))) return null;
    // A short token window allows "Analyst, Business Operations" without matching
    // unrelated words in long titles or several separate job names.
    const tokens = title.split(' ');
    const close = tokens.some((value,i) => words.includes(value) &&
      words.every(word => tokens.slice(i,i+words.length+2).includes(word)));
    if (!close) return null;
    if (key === 'business analyst' && !/\b(?:business (?:systems?|process|operations?|methods?|management|data|technology|it|intelligence|solutions?|functional|technical|architecture|application|support|financial) analyst|analyst (?:it |systems? |technical )?business)\b/.test(title)) return null;
    if (key === 'data analyst' && /\b(?:data (?:center|centre|entry|security|protection|privacy)|analyst data (?:center|centre))\b/.test(title)) return null;
    return { rank: 3, reason: 'Title words', term };
  }

  function evidence(job, plan, options = {}) {
    if (!plan?.clauses.length) return null;
    const title = normalized(job.title);
    const company = options.titleOnly ? '' : normalized(job.company);
    let best = null;
    for (const clause of plan.clauses) {
      let hit = titleMatch(title, clause);
      if (!hit && company && (contained(company,clause.key) || clause.related.some(key => contained(company,key)))) {
        hit = {rank: company === clause.key ? 5 : 4, reason:'Company', term:clause.term};
      }
      // matched is populated by the account service when the actual stored text
      // contains a term. A past ATS searchHit flag on its own is not evidence.
      if (!hit && !options.titleOnly && !job.freshness?.changed && (options.descriptions || clause.skill)) {
        const confirmed = job.matched?.some(value => normalized(value) === clause.key) ||
          (job.description && contained(normalized(job.description.slice(0,30000)),clause.key));
        if (confirmed) hit = {rank:1, reason:'Description', term:clause.term};
      }
      if (hit && (!best || hit.rank > best.rank)) best = hit;
    }
    return best;
  }

  function compare(order) {
    const recency = (a,b) => (b.freshness?.time || 0) - (a.freshness?.time || 0);
    const similarity = (a,b) => (b.score ?? -1) - (a.score ?? -1);
    const relevance = (a,b) => (b.evidence?.rank || 0) - (a.evidence?.rank || 0);
    if (order === 'newest') return (a,b) => recency(a,b) || relevance(a,b) || similarity(a,b);
    if (order === '') return (a,b) => similarity(a,b) || relevance(a,b) || recency(a,b);
    return (a,b) => relevance(a,b) || recency(a,b) || similarity(a,b);
  }
  function identity(job) {
    const raw = job.url || job.applyUrl;
    if (raw) {
      try {
        const {hostname, pathname, searchParams} = new URL(raw);
        const path = pathname.toLowerCase().replace(/\/(apply|application)\/?$/, '').replace(/\/$/,'');
        const gh = searchParams.get('gh_jid') || (hostname.endsWith('.greenhouse.io') && path.match(/\/jobs\/(\d+)$/)?.[1]);
        if (gh) return 'gh:' + gh;
        // Its form lives below the posting: /job/…/apply/applyManually.
        if (hostname.endsWith('.myworkdayjobs.com') && path.includes('/job/')) return hostname + path.slice(path.indexOf('/job/')).replace(/\/apply\/.*$/,'');
        if (hostname.endsWith('.myworkdaysite.com') && path.includes('/job/')) return hostname + path.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/recruiting\/)/,'').replace(/\/apply\/.*$/,'');
        const id = searchParams.get('jobId') || searchParams.get('jobid') || searchParams.get('id');
        if (id) return hostname + path + '?' + id;
        for (const param of [...searchParams.keys()]) {
          if (/^(?:utm_|source$|ref$|gh_src$|src$|lever-source$)/i.test(param)) searchParams.delete(param);
        }
        searchParams.sort();
        return hostname + path + (searchParams.size ? '?' + searchParams.toString() : '');
      } catch { /* Older jobs may have no usable URL. */ }
    }
    if (job.ats && job.externalId) {
      if (job.ats === 'greenhouse') return 'gh:' + job.externalId;
      return [job.ats, job.board, job.externalId].join(':').toLowerCase();
    }
    return job.id;
  }
  function jobShape(job) {
    if (!job.company || !job.title) return '';
    const first = String(job.location ?? '').split(/[,;·|(]/)[0];
    const place = clean(first).replace(/\s+(?:canada|ontario|quebec|usa|united states|remote|hybrid)$/, '').split(' ').slice(0,2).join(' ');
    // "Mock Water (AW)" and "Mock Water (Agency feed)" are one employer, and so are a bank and its initials.
    const name = clean(String(job.company).replace(/\([^)]*\)/g,' ')).replace(/ (inc|corp|ltd|llc|limited|corporation|scientific)$/,'');
    const company = {'royal bank of canada':'rbc','td synnex':'synnex','toronto dominion bank':'td','bank of montreal':'bmo'}[name] || name;
    return [company, clean(job.title), place].join('|');
  }
  function safeListing(source, raw) {
    if (typeof raw !== 'string' || raw.length > 1800) return '';
    try {
      const url = new URL(raw);
      const host = url.hostname;
      if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname.length < 3) return '';
      const approved = {
        jobbankca: () => host === 'www.jobbank.gc.ca' && /^\/jobsearch\/jobposting\/\d+/.test(url.pathname),
        workday: () => host.endsWith('.myworkdayjobs.com') && url.pathname.includes('/job/'),
        greenhouse: () => /^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host) && /\/jobs\/\d+/.test(url.pathname),
        lever: () => /^jobs(\.eu)?\.lever\.co$/.test(host),
        ashby: () => host === 'jobs.ashbyhq.com',
        // Recruitee employers can use their own domain. The offer path stays the same.
        recruitee: () => /\/o\/[a-z0-9-]+\/?$/i.test(url.pathname) && !/\.(?:local|internal|localhost|test|invalid)$/i.test(host),
        manatal: () => host === 'www.careers-page.com' && /^\/[\w-]+\/job\/[A-Z0-9]+\/?$/.test(url.pathname),
        phenom: () => /^(careers?|jobs?|recruiting|emploi|talent)\./.test(host) && /\/job\//.test(url.pathname) && !/\.(?:local|internal|localhost|test|invalid)$/i.test(host)
      };
      if (!Object.hasOwn(approved,source) || !approved[source]() || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) return '';
      url.hash = '';
      return url.href;
    } catch { return ''; }
  }
  function allowed(job, filters) {
    const value = normalized(`${job.title} ${job.company} ${job.location}`);
    const company = clean(job.company);
    if (filters.skip?.some(item => clean(item) === company)) return false;
    if (filters.exclude?.some(term => contained(value, normalized(term)))) return false;
    if (filters.companies?.length && !filters.companies.some(item => clean(item) === company)) return false;
    if (filters.where && !filters.where.split(';').some(city => contained(clean(job.location),clean(city)))) return false;
    if (filters.emp?.length && !filters.emp.includes(job.employment)) return false;
    const styles = [].concat(filters.workplace || []);
    if (styles.length && !styles.includes(job.workplace)) return false;
    if (filters.noclear && /\b(clearance|cleared|secret|ts sci)\b/.test(value)) return false;
    return true;
  }
  function queueReady(job) {
    return !job.catalog && !!job.autoApply && !job.freshness?.closed && !job.freshness?.changed &&
      !['submitted','needs_input','skipped','rejected','applying'].includes(job.status);
  }
  function canBatch(job, threshold) {
    return queueReady(job) && job.status === 'matched' && Number.isFinite(job.score) && job.score >= threshold && job.evidence?.rank !== 1;
  }
  function combine(account, other, order, ignored = new Set()) {
    const ids = new Set();
    const shapes = new Set();
    const rows = [];
    for (const job of [...account, ...other]) {
      const id = identity(job);
      const shape = jobShape(job);
      if (ids.has(id) || (job.catalog && (ignored.has(id) || (shape && (shapes.has(shape) || ignored.has(shape)))))) continue;
      ids.add(id);
      if (shape) shapes.add(shape);
      rows.push(job);
    }
    rows.sort(compare(order));
    // Preserve relevance tiers but don't lead with a wall of identical
    // postings from a single company across dozens of different cities.
    if (order === 'relevance') {
      const seen = new Map();
      const repeat = new Map();
      for (const row of rows) {
        const name = clean(row.company) + '|' + clean(row.title);
        const i = seen.get(name) || 0;
        seen.set(name,i+1);
        repeat.set(row,Math.floor(i/2));
      }
      rows.sort((a,b) => (b.evidence?.rank || 0) - (a.evidence?.rank || 0) || repeat.get(a) - repeat.get(b));
    }
    return rows;
  }
  return {compile, clean, normalized, evidence, compare, identity, jobShape, safeListing, allowed, combine, queueReady, canBatch};
})();
