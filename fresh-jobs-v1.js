// The dashboard checks public job IDs, not the applicant's profile or search.
// An incomplete board, timeout, CORS failure, or busy site is never proof of closure.
const FreshJobs = (() => {
  const day = 86400000;
  const ttl = 15 * 60000;
  const boards = new Map();
  const pending = new Map();
  const backoff = new Map();
  const text = value => typeof value === 'string' ? value.trim() : '';
  const uniq = items => [...new Set(items.filter(Boolean))].join(' · ');
  const canonical = value => text(value).toLowerCase().replace(/\s+/g, ' ');
  const safeId = value => /^[a-z\d][a-z\d._-]{0,149}$/i.test(value);
  const validDate = value => {
    if (!value || (typeof value !== 'number' && !/^\d{4}-\d\d-\d\d(?:$|T| )/.test(value))) return 0;
    const time = typeof value === 'number' ? value : Date.parse(value);
    return time >= Date.UTC(2000, 0) && time <= Date.now() + 5 * 60000 ? time : 0;
  };
  const dateOf = (job, current) => {
    if (current) return { time: validDate(current.published), label: current.label || 'Posted', ...(current.estimated ? {estimated:true} : {}) };
    const time = validDate(job.postedAt);
    const found = validDate(job.foundAt) || validDate(job.createdAt);
    // Legacy feed responses substitute a local timestamp when the board has no date.
    if (time && time !== found && time !== validDate(job.createdAt)) {
      return { time, label: job.ats === 'lever' ? 'Created' : job.ats === 'greenhouse' ? 'Listed or edited' : 'Posted' };
    }
    const relative = /^posted\s+(today|yesterday|(\d+)(\+)?\s+days? ago)$/i.exec(text(job.postedAt));
    if (found && relative) {
      const amount = relative[2] ? Number(relative[2]) : /yesterday/i.test(relative[1]) ? 1 : 0;
      return { time: found - amount * day, label: relative[3] ? 'Posted on or before' : 'Posted around', estimated: true };
    }
    return { time: 0, label: 'Posting date unknown' };
  };

  function reference(job) {
    const source = text(job.ats).toLowerCase();
    const board = text(job.board);
    const id = String(job.externalId ?? '');
    if (source === 'workday') {
      const match = /^(?:https:\/\/)?([a-z\d.-]+\.myworkdayjobs\.com)\/(?:[a-z]{2}-[a-z]{2}\/)?([\w.-]+)\/?$/i.exec(board);
      if (!match || !/^\/job\//.test(id) || /[?#\\]|\.\./.test(id)) return null;
      const [, host, site] = match;
      return { source, id, single: true, key: `${source}:${board}:${id}`,
        url: `https://${host}/wday/cxs/${host.split('.')[0]}/${encodeURIComponent(site)}${id}` };
    }
    if (source === 'manatal') {
      // The board has no posting dates, but it can list what was added since a date.
      if (!/^[\w-]{1,120}$/.test(board) || !safeId(id)) return null;
      const days = [1,3,7].includes(job.checkDays) ? job.checkDays : 30;
      const since = new Date(Date.now() - days * day).toISOString().slice(0,19) + 'Z';
      return { source, id, days, key: `manatal:${board.toLowerCase()}:${days}`,
        url: `https://api.manatal.com/open/v3/career-page/${encodeURIComponent(board)}/jobs/?created_at__gte=${encodeURIComponent(since)}&page_size=100` };
    }
    if (!safeId(board) || !safeId(id)) return null;
    if (source === 'recruitee') {
      if (!/^[a-z\d][a-z\d-]{0,62}$/i.test(board)) return null;
      return { source, key:`recruitee:${board.toLowerCase()}`, id, url:`https://${board.toLowerCase()}.recruitee.com/api/offers/` };
    }
    const slug = encodeURIComponent(board);
    const key = `${source}:${board.toLowerCase()}`;
    if (source === 'greenhouse') return { source, key, id, url: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs` };
    if (source === 'lever') return { source, key, id, url: `https://api.lever.co/v0/postings/${slug}?mode=json` };
    if (source === 'ashby') return { source, key, id, url: `https://api.ashbyhq.com/posting-api/job-board/${slug}` };
    if (source === 'workable') return { source, key, id, url: `https://apply.workable.com/api/v1/widget/accounts/${slug}` };
    if (source === 'smartrecruiters') return { source, key, id, url: `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100&offset=0` };
    return null;
  }

  function parse(ref, data) {
    const list = new Map();
    let complete = false;
    function add(id, title, location, published, extras = {}) {
      if (!id || !text(title)) return;
      list.set(String(id), { title: text(title), location: text(location), published, ...extras });
    }
    switch (ref.source) {
      case 'greenhouse':
        for (const item of data.jobs) {
          add(item.id, item.title, item.location?.name, item.first_published, {
            deadline: item.application_deadline, changedAt: item.updated_at
          });
        }
        complete = Number.isInteger(data.meta?.total) && list.size === data.meta.total;
        break;
      case 'lever':
        for (const item of data) {
          const extra = Array.isArray(item.categories?.allLocations) ? item.categories.allLocations : [];
          add(item.id, item.text, uniq([item.categories?.location, item.workplaceType]), item.createdAt, {
            label: 'Created', countries: [item.country], otherLocations: extra
          });
        }
        complete = Array.isArray(data) && data.length === list.size;
        break;
      case 'ashby':
        for (const item of data.jobs) {
          add(item.id, item.title, uniq([item.location, item.isRemote ? 'Remote' : '', item.workplaceType]),
            item.publishedAt, {
              removed: item.isListed === false,
              countries: [item.address?.postalAddress?.addressCountry],
              otherLocations: Array.isArray(item.secondaryLocations)
                ? item.secondaryLocations.map(place => place.address?.postalAddress?.addressCountry || place.location) : []
            });
        }
        complete = list.size === data.jobs.length && !data.nextPage && !data.hasMore;
        break;
      case 'workable':
        for (const item of data.jobs) {
          add(item.shortcode, item.title, '', item.published_on, {
            countries: [item.country_code || item.country],
            otherLocations: Array.isArray(item.locations) ? item.locations.map(place => place.country_code || place.country || place.city) : []
          });
        }
        complete = list.size === data.jobs.length && !data.next && !data.paging;
        break;
      case 'recruitee':
        for (const item of data.offers) {
          if (item.status && item.status !== 'published') continue;
          const extra = { countries: [item.country_code], deadline: item.close_at };
          const published = text(item.published_at).replace(/^(\S+) (\S+) UTC$/, '$1T$2Z');
          // Links use the slug and the daily index uses the number.
          add(item.id, item.title, '', published, extra);
          add(item.slug, item.title, '', published, extra);
        }
        complete = list.size > 0;
        break;
      case 'manatal':
        for (const item of data.results) {
          add(item.hash, item.position_name, '', Date.now() - ref.days * day + 2 * 3600000, {
            label: ref.days === 1 ? 'Posted in the past day' : `Posted in the past ${ref.days} days`, estimated: true
          });
        }
        // Older jobs are left out of this list, so a missing one is unknown, not closed.
        return { list, complete: false, at: Date.now() };
      case 'smartrecruiters':
        for (const item of data.content) {
          add(item.id, item.name, '', item.releasedDate, { countries: [item.location?.country] });
        }
        complete = data.offset === 0 && data.totalFound === list.size;
        break;
      case 'workday': {
        const job = data.jobPostingInfo;
        add(ref.id, job.title, uniq([job.location, ...(job.additionalLocations ?? [])]), job.startDate, {
          deadline: job.endDate, removed: job.isActive === false
        });
        break;
      }
    }
    if (!list.size) throw new Error('No usable board data');
    // Treat truncation and a suspicious empty response as unknown, never closed.
    if (data.hasMore || data.next || data.nextPage || data.next_page || data.pagination?.next) complete = false;
    return { list, complete, at: Date.now() };
  }

  function cached(ref) {
    const entry = ref && boards.get(ref.key);
    return entry && Date.now() - entry.at < ttl ? entry : null;
  }
  async function load(ref, maxAge = ttl, signal) {
    if (!ref || !navigator.onLine) return;
    const prior = cached(ref);
    if (prior && Date.now() - prior.at < maxAge) return;
    if (backoff.get(ref.key) > Date.now()) return;
    if (pending.has(ref.key)) return pending.get(ref.key);
    const request = (async () => {
      try {
        const response = await fetch(ref.url, {
          credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
          redirect: 'error', signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(6500)]) : AbortSignal.timeout(6500)
        });
        if (!response.ok) {
          const seconds = Number(response.headers.get('retry-after'));
          if (seconds > 0) backoff.set(ref.key, Date.now() + 1000 * seconds);
          throw new Error('Unavailable');
        }
        const entry = parse(ref, await response.json());
        boards.set(ref.key, entry);
        if (boards.size > 160) boards.delete(boards.keys().next().value);
        backoff.delete(ref.key);
      } catch {
        if (signal?.aborted) return;
        backoff.set(ref.key, Math.max(backoff.get(ref.key) || 0, Date.now() + 5 * 60000));
      } finally {
        pending.delete(ref.key);
      }
    })();
    pending.set(ref.key, request);
    return request;
  }

  function inspect(job, offline = false) {
    const ref = reference(job);
    const snapshot = offline ? null : cached(ref);
    const current = snapshot?.list.get(ref.id);
    const posted = dateOf(job, current);
    const deadline = current?.deadline ?? job.application_deadline ?? job.validThrough;
    const cutoff = /^\d{4}-\d\d-\d\d$/.test(deadline) ? Date.parse(deadline + 'T23:59:59Z') : Date.parse(deadline);
    const closed = !!(current?.removed || (!current && snapshot?.complete) || (cutoff && cutoff < Date.now()));
    const live = !!current && !closed;
    const title = current?.title || job.title;
    const location = current?.location || job.location;
    const changed = live && (!!job.title && canonical(title) !== canonical(job.title) ||
      !!job.location && canonical(location) !== canonical(job.location));
    const freshness = { ...posted, live, closed, changed, checkedAt: snapshot?.at, key: ref ? `${ref.key}/${ref.id}` : job.id };
    if (current?.countries) freshness.countries = current.countries.map(text).filter(Boolean);
    if (current?.otherLocations) freshness.otherLocations = current.otherLocations.map(text).filter(Boolean);
    return { ...job, title, location, freshness, ...(changed ? { locCount: 1, pay: null } : {}) };
  }
  function batch(rows, force = false) {
    const needed = new Map();
    for (const row of rows) {
      const ref = reference(row);
      if (!ref || ref.single || (!force && cached(ref)) || backoff.get(ref.key) > Date.now()) continue;
      needed.set(ref.key, ref);
    }
    if (!needed.size || !navigator.onLine) return null;
    // One public catalog per board, not one request per candidate, with bounded concurrency.
    const items = [...needed.values()].slice(0, 40);
    const consume = async () => {
      while (items.length) await load(items.shift(), force ? 30000 : ttl);
    };
    return Promise.all(Array.from({ length: Math.min(4, items.length) }, consume));
  }
  async function verify(job, signal) {
    signal?.throwIfAborted();
    const request = load(reference(job), 90000, signal);
    if (!signal) await request;
    else {
      let onStop;
      const cancelled = new Promise((_, reject) => {
        onStop = () => reject(signal.reason);
        signal.addEventListener('abort', onStop, { once: true });
      });
      try { await Promise.race([request, cancelled]); }
      finally { signal.removeEventListener('abort', onStop); }
    }
    signal?.throwIfAborted();
    return inspect(job);
  }

  function when(job) {
    const info = job.freshness;
    const date = info.time ? new Date(info.time).toLocaleDateString(undefined, {
      day: 'numeric', month: 'short', year: 'numeric'
    }) : '';
    return date ? `${info.label} ${date}` : info.label;
  }
  function badge(job) {
    const info = job.freshness;
    if (info.closed) return 'No longer listed';
    if (!info.live) return 'Not verified';
    return info.changed ? 'Listing changed' : 'Verified open';
  }
  function matchesTitle(job, terms) {
    if (!terms?.length) return true;
    return terms.some(term => {
      const key = text(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s-]+');
      return key && new RegExp(`(?:^|[^a-z0-9])${key}(?:$|[^a-z0-9])`, 'i').test(job.title);
    });
  }
  function filter(data, settings, offline = false) {
    const seen = new Set();
    let removed = 0;
    const rows = [];
    for (const raw of data.rows) {
      const row = inspect(raw, offline);
      const info = row.freshness;
      if (info.closed) { removed++; continue; }
      if (seen.has(info.key)) continue;
      if (settings.verified && !info.live) continue;
      if (settings.titleOnly && !matchesTitle(row, data.terms)) continue;
      // Unknown and imprecise dates cannot support a strict last-N-days filter.
      if (settings.days && (!info.time || info.estimated || info.label === 'Listed or edited' ||
          Date.now() - info.time > settings.days * day)) continue;
      if (settings.workplace && info.changed) {
        const remote = /remote/i.test(row.location);
        const hybrid = /hybrid/i.test(row.location);
        if (settings.workplace === 'remote' ? !remote : settings.workplace === 'hybrid' ? !hybrid : remote || hybrid) continue;
      }
      seen.add(info.key);
      rows.push(row);
    }
    const newest = (a, b) => b.freshness.time - a.freshness.time;
    const match = (a, b) => (b.score || 0) - (a.score || 0);
    rows.sort((a, b) => settings.sort === 'newest' ? newest(a, b) || match(a, b) : match(a, b) || newest(a, b));
    const top = rows.filter(j => j.status === 'matched' && !j.freshness.changed).sort(match).slice(0, 5);
    return { ...data, rows, total: rows.length, removed, verified: rows.filter(j => j.freshness.live).length,
      sourceTotal: data.total, sourceCount: data.rows.length,
      side: { ...data.side, upNext: top } };
  }
  return { inspect, verify, batch, filter, badge, when, matchesTitle };
})();
