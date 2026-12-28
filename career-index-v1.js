// The only external requests here are anonymous HEAD and byte ranges of fixed
// public, daily CC0 datasets (https://data.stapply.ai). The search stays local.
importScripts('./vendor/column-reader-v1.js', './country-index-v1.js', './job-countries-v1.js?v=11', './job-search-v1.js?v=11', './places-v1.js?v=11', './job-facts.js?v=11');
const day = 86400000;
const files = new Map();
const blocks = new Map();
let held = 0;
let current;
const compressors = {
  ZSTD(data, length) {
    if (!Number.isInteger(length) || length < 0 || length > 12_000_000) throw new Error('Invalid page size');
    return ColumnReader.decompress(data, new Uint8Array(length));
  }
};
function request(url, signal, options) {
  return fetch(url, {credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
    signal:AbortSignal.any([signal, AbortSignal.timeout(12500)]), ...options});
}
// The index changes once a day. What was read stays on this device until then, so another
// search or filter does not download it again. Only public postings are kept here.
const diskName = 'autoapply-index-v1';
const diskKey = (source, version, range) => new URL(`./index-cache/${source}/${encodeURIComponent(version)}/${range}`,self.location).href;
async function fromDisk(key) {
  try { return await (await (await caches.open(diskName)).match(key))?.arrayBuffer() || null; } catch { return null; }
}
async function toDisk(key, block) {
  try { await (await caches.open(diskName)).put(key,new Response(block)); } catch { /* No room. It is read again next time. */ }
}
/** Yesterday's copy of a source is of no use any more. */
async function tidyDisk(source, version) {
  try {
    const disk = await caches.open(diskName), now = diskKey(source,version,'');
    for (const {url} of await disk.keys()) if (url.includes(`/index-cache/${source}/`) && !url.startsWith(now)) await disk.delete(url);
  } catch { /* Nothing kept. */ }
}
async function open(source, signal) {
  const prev = files.get(source);
  if (prev && Date.now() - prev.created < 15*60000) return prev;
  const url = `https://storage.stapply.ai/jobs/v1/${source}/jobs.parquet`;
  const head = await request(url, signal, {method:'HEAD'});
  const updated = Date.parse(head.headers.get('last-modified'));
  const byteLength = Number(head.headers.get('content-length'));
  const version = head.headers.get('etag');
  if (!head.ok || !byteLength || !version || !updated || Date.now() - updated > 3*day) {
    throw new Error('Index unavailable or out of date');
  }
  async function range(start, end, signal) {
    if (start < 0 || end > byteLength || end <= start || end - start > 4_000_000) throw new Error('Invalid range');
    const key = `${source}:${version}:${start}:${end}`;
    if (blocks.has(key)) return blocks.get(key);
    const place = diskKey(source,version,`${start}-${end}`);
    const kept = await fromDisk(place);
    signal.throwIfAborted();
    if (kept?.byteLength === end - start) return kept;
    const response = await request(url,signal,{headers:{Range:`bytes=${start}-${end-1}`}});
    if (response.status !== 206 || response.headers.get('etag') !== version ||
        response.headers.get('content-range') !== `bytes ${start}-${end-1}/${byteLength}`) {
      await response.body?.cancel();
      files.delete(source);
      throw new Error('Index changed or server did not honor range');
    }
    const block = await response.arrayBuffer();
    if (block.byteLength !== end-start) throw new Error('Incomplete index');
    signal.throwIfAborted();
    // Cache only compressed columns. Avoid repeatedly downloading a board
    // when the user changes country, filters or search terms.
    while (held + block.byteLength > 18_000_000 && blocks.size) {
      const oldest = blocks.keys().next().value;
      held -= blocks.get(oldest).byteLength;
      blocks.delete(oldest);
    }
    if (!blocks.has(key)) held += block.byteLength;
    blocks.set(key,block);
    toDisk(place,block);
    return block;
  }
  const file = {byteLength, slice:(start,end=byteLength) => range(start,end,signal)};
  const metadata = await ColumnReader.parquetMetadataAsync(file,{initialFetchSize:128*1024});
  if (!metadata.row_groups.length || metadata.row_groups.length > 500) throw new Error('Unexpected dataset');
  let offset = 0;
  const groups = metadata.row_groups.map(group => {
    const start = offset;
    offset += Number(group.num_rows);
    if (offset-start>65536) throw new Error('Unexpected row group');
    const cols = Object.fromEntries(group.columns.map(c => [c.meta_data.path_in_schema[0],c.meta_data]));
    return {start, end:offset, cols};
  });
  const entry = {source, groups, byteLength, updated, version, metadata, range, created:Date.now()};
  if (prev?.version !== version) tidyDisk(source,version);
  files.set(source,entry);
  return entry;
}

// Load listing fields, not the large description or raw columns. Group adjacent
// byte ranges so a typical batch needs two reads, not one request per column.
async function readGroup(index, group, signal) {
  const {start, end, cols} = group;
  const fields = ['url','title','company','location','country_iso','posted_at'];
  for (const key of ['employment_type','is_remote','application_deadline','workplace_type','company_website',
    'salary_min','salary_max','salary_currency','salary_period','salary_summary']) {
    if (cols[key] && Number(cols[key].statistics?.null_count) !== end-start) fields.push(key);
  }
  // Recruitee names the board behind an employer's own domain only in this small column.
  if (index.source === 'recruitee' && cols.raw) fields.push('raw');
  if (cols.is_stale?.statistics?.max_value !== false || Number(cols.is_stale?.statistics?.null_count) !== 0) fields.push('is_stale');
  const segments = fields.map(name => {
    const col = cols[name];
    const left = Number(col.dictionary_page_offset ?? col.data_page_offset);
    const length = Number(col.total_compressed_size);
    if (!length || Number(col.total_uncompressed_size)>24_000_000) throw new Error('Invalid column');
    return {left, right:left+length};
  }).sort((a,b)=>a.left-b.left);
  const runs = [];
  for (const segment of segments) {
    const last = runs.at(-1);
    if (last && segment.left-last.right < 90_000 && segment.right-last.left < 2_000_000 &&
        !['description','raw'].filter(name => !fields.includes(name)).some(name => {
          const col = cols[name];
          const at = Number(col?.dictionary_page_offset ?? col?.data_page_offset);
          return at >= last.right && at < segment.left;
        })) last.right = segment.right;
    else runs.push(segment);
  }
  await Promise.all(runs.map(async range => {
    range.buffer = await index.range(range.left,range.right,signal);
  }));
  const file = {byteLength:index.byteLength, slice(left,right) {
    const r = runs.find(item => item.left <= left && item.right >= right);
    if (!r) throw new Error('Unsupported column layout');
    return r.buffer.slice(left-r.left,right-r.left);
  }};
  return ColumnReader.parquetReadObjects({file,metadata:index.metadata,columns:fields,compressors,rowStart:start,rowEnd:end});
}
const employmentTypes = {fulltime:'fulltime',parttime:'parttime',contract:'contract',contractor:'contract',temporary:'contract',intern:'internship',internship:'internship'};
// Some feeds arrive with "Workers? Safety" for an apostrophe and all-lowercase titles.
const restore = value => String(value).trim().replace(/(\p{L})\?(?=\p{Ll}|s? \p{Lu})/gu,'$1’');
const heading = value => {
  const text = String(value).trim().replace(/(\p{L})\?(?=\p{Ll})/gu,'$1’');
  return /\p{Lu}/u.test(text.replace(/\([^)]*\)/g,'')) ? text : text.replace(/\p{Ll}/u,letter=>letter.toUpperCase());
};
const prospect = /\b(talent (?:community|pool|network)|future (?:opportunities|openings)|general application|expression of interest|join our network|nonpublic postings|internal (?:applicants|candidates) only)\b/i;
/** Recruitee's stable offer number and board, used to read and send its public form. */
function recruiteeOffer(raw) {
  try {
    const hit = /^https:\/\/([a-z0-9][a-z0-9-]{0,62})\.recruitee\.com\/api\/offers\/(\d{1,12})$/.exec(JSON.parse(raw.raw).recruitee_offer_url);
    return hit && {ats:'recruitee',board:hit[1],externalId:hit[2]};
  } catch { return null; }
}
// Sources whose public boards a browser can check while searching.
const checked = new Set(['greenhouse','ashby','recruitee','manatal']);
function select(raw, index, filter, plan, now) {
  if (raw.is_stale || !raw.title || !raw.company || !raw.location || !raw.url) return;
  if (filter.verified && !checked.has(index.source)) return;
  const country = String(raw.country_iso || '').toUpperCase();
  const multi = /[;|·/]/.test(raw.location);
  const {codes,places} = filter;
  if (codes.length && country && !codes.includes(country) && !multi) return;
  // Manatal lists no dates. Those jobs stay hidden until the employer's board confirms
  // that they were added inside the chosen period.
  const undated = index.source === 'manatal';
  const posted = undated ? now : Date.parse(raw.posted_at);
  if (!posted || posted > now + 300000 || now-posted > (filter.days || 30)*day) return;
  const deadline = raw.application_deadline;
  if (deadline && (!Date.parse(deadline) || Date.parse(deadline) < now)) return;
  if (!plan.clauses.length && !places.length && !undated && now-posted > 7*day) return;
  const evidence = plan.clauses.length ? JobSearch.evidence(raw,plan,filter) : {rank:0,reason:'Recent posting',term:''};
  if (!evidence || prospect.test(raw.title) || prospect.test(raw.company)) return;
  const url = JobSearch.safeListing(index.source,raw.url);
  if (!url) return;
  const job = {
    catalog:index.source, title:heading(raw.title).slice(0,210), company:restore(raw.company).slice(0,150),
    location:raw.location.trim().slice(0,480), countryCode:country, url, evidence,
    employment:employmentTypes[JobSearch.clean(raw.employment_type).replaceAll(' ','')],
    postedAt:raw.posted_at, application_deadline:deadline, indexedAt:index.updated,
    freshness:{time:undated ? 0 : posted,label:'Posted',live:false,changed:false}, autoApply:false
  };
  const paid = JobFacts.pay(raw,country);
  if (paid) job.pay = paid;
  if (typeof raw.company_website === 'string' && /^https?:\/\/[^\s]{4,160}$/.test(raw.company_website)) job.site = raw.company_website;
  if (!JobFacts.fits(job,filter)) return;
  if (undated) Object.assign(job,{needsCheck:true,checkDays:filter.days || 30});
  // Only use matching, public board URLs for optional live confirmation.
  const endpoint = new URL(url);
  const [,board,second,third] = endpoint.pathname.split('/');
  if (index.source === 'greenhouse' && !endpoint.hostname.includes('.eu.') && second === 'jobs' && /^\d+$/.test(third)) {
    Object.assign(job,{ats:'greenhouse',board,externalId:third});
  } else if (index.source === 'lever' && second && endpoint.hostname === 'jobs.lever.co') {
    Object.assign(job,{ats:'lever',board,externalId:second});
  } else if (index.source === 'ashby' && second) {
    Object.assign(job,{ats:'ashby',board,externalId:second});
  } else if (index.source === 'manatal' && second === 'job' && third) {
    Object.assign(job,{ats:'manatal',board,externalId:third});
  } else if (index.source === 'recruitee') {
    Object.assign(job,recruiteeOffer(raw));
    job.employment ||= /"employment_type_code": ?"(fulltime|parttime|internship|contract)/.exec(raw.raw || '')?.[1];
  }
  const style = `${raw.workplace_type || ''} ${job.location} ${job.title}`;
  job.workplace = /\bhybrid\b/i.test(style) ? 'hybrid' : raw.is_remote || /\bremote\b/i.test(style) ? 'remote' :
    /\bon[-_ ]?site\b/i.test(style) ? 'onsite' : '';
  if (!Places.match(job,places) || !JobSearch.allowed(job,filter)) return;
  if (codes.length && multi) {
    const parts = job.location.split(/\s*[;|·/]\s*/);
    const relevant = parts.filter(location => codes.some(code => JobCountries.matches({location},code)));
    if (relevant.length) job.location = relevant.join(' · ');
  }
  return job;
}
function schedule(indexes, config) {
  // Interleave providers instead of letting one employer dominate the first page.
  const groups = indexes.map(index => index.groups.filter(group => {
    const last = Date.parse(group.cols.posted_at?.statistics?.max_value);
    return !last || Date.now()-last <= (config.days || 30)*day;
  }).map(group => ({index,group})));
  const order = [];
  while (groups.some(group=>group.length)) {
    for (const list of groups) if (list.length) order.push(list.shift());
  }
  return order;
}
async function search(message, signal) {
  const {seq, page} = message;
  const places = Places.compile(message.filter.places);
  const filter = {...message.filter,places,codes:Places.codes(places)};
  const plan = JobSearch.compile(filter.query);
  const sources = filter.direct ? ['recruitee','manatal'] : filter.verified ? ['greenhouse','ashby','recruitee','manatal'] :
    ['workday','greenhouse','phenom','recruitee'];
  if (!filter.direct && !filter.verified && (!filter.codes.length || filter.codes.includes('CA'))) sources.unshift('jobbankca');
  if (page > 0 && !filter.verified && !filter.direct) sources.push('manatal','ashby','lever');
  let failed = 0;
  const available = await Promise.all(sources.map(async source => {
    try { return await open(source,signal); }
    catch { failed++; return null; }
  }));
  signal.throwIfAborted();
  const order = schedule(available.filter(Boolean),filter);
  const visited = new Set(message.visited || []);
  const remaining = order.filter(({index,group}) => !visited.has(`${index.source}:${group.start}`));
  const tasks = remaining.slice(0, page === 0 ? 12 : 15);
  const more = remaining.length > tasks.length;
  const rows = [];
  const now = Date.now();
  let completed = 0;
  async function consume() {
    while (tasks.length && (plan.clauses.length || rows.length < 2400)) {
      signal.throwIfAborted();
      const {index,group} = tasks.shift();
      try {
        const records = await readGroup(index,group,signal);
        signal.throwIfAborted();
        for (const [position, raw] of records.entries()) {
          const job = select(raw,index,filter,plan,now);
          if (job && (!filter.verified || job.ats)) {
            if (group.cols.description) job.detailRef = {row:group.start + position, version:index.version};
            rows.push(job);
          }
          if (!plan.clauses.length && rows.length >= 2400) break;
        }
        visited.add(`${index.source}:${group.start}`);
        completed++;
      } catch {
        signal.throwIfAborted();
        failed++;
      }
    }
  }
  await Promise.all([consume(),consume()]);
  signal.throwIfAborted();
  const unique = JobSearch.combine([],rows,filter.sort);
  postMessage({seq,rows:unique.slice(0,650),more:more || !!tasks.length,failed,completed,visited:[...visited],limited:unique.length>650});
}
const detailSources = new Set(['jobbankca','workday','greenhouse','phenom','lever','ashby','recruitee','manatal']);
// Read a description only when its posting is prepared, never in the search results.
// The ETag and exact public posting link prevent mixing up different jobs.
async function readDescription({source,url,detailRef}, signal) {
  if (!detailSources.has(source) || !Number.isSafeInteger(detailRef?.row) || detailRef.row < 0 ||
      !JobSearch.safeListing(source,url)) return '';
  const index = await open(source,signal);
  if (index.version !== detailRef.version) return '';
  const groupNumber = index.groups.findIndex(({start,end}) => start <= detailRef.row && detailRef.row < end);
  if (groupNumber < 0) return '';
  const column = index.metadata.row_groups[groupNumber].columns.find(entry=>entry.meta_data?.path_in_schema[0] === 'description');
  if (!column) return '';
  const hasPages = Number(column.offset_index_offset) > 0 && column.offset_index_length > 0 && column.offset_index_length < 128_000;
  if (!hasPages && (Number(column.meta_data.total_compressed_size) > 1_400_000 ||
      Number(column.meta_data.total_uncompressed_size) > 10_000_000)) return '';
  let budget = 2_400_000;
  const file = {byteLength:index.byteLength, slice(left,right) {
    budget -= right - left;
    if (budget < 0) throw new Error('Posting read limit');
    return index.range(left,right,signal);
  }};
  const [row] = await ColumnReader.parquetReadObjects({file,metadata:index.metadata,columns:['url','description'],
    useOffsetIndex:true,compressors,rowStart:detailRef.row,rowEnd:detailRef.row+1});
  signal.throwIfAborted();
  return JobSearch.safeListing(source,row?.url || '') === url && typeof row?.description === 'string' ? row.description.slice(0,48000) : '';
}
self.onmessage = event => {
  current?.abort();
  if (!event.data?.filter && !event.data?.detail) return;
  current = new AbortController();
  const {signal} = current;
  if (event.data.detail) {
    readDescription(event.data.detail,signal).catch(()=>'').then(description=>{
      if (!signal.aborted) postMessage({description});
    });
    return;
  }
  search(event.data,signal).catch(() => {
    if (!signal.aborted) postMessage({seq:event.data.seq, rows:[],failed:1});
  });
};
