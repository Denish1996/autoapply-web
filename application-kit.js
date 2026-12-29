// Public metadata is read anonymously. Only sendApproved() can transmit a profile, and
// only to a hiring system with a public application API. Others use their own page.
const ApplicationKit = (() => {
  const clean = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const slug = value => /^[a-z0-9][a-z0-9_-]{0,149}$/i.test(value);
  function safeLink(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.port || url.username || url.password || url.href.length > 2048 ||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) || /\.(?:internal|local|localhost)$/i.test(url.hostname)) return '';
      // Store public job links only, never login or one-time verification links.
      if (Array.from(url.searchParams.keys()).some(k => /token|password|signature|verification|^code$|^session/i.test(k))) return '';
      if (/access_token|refresh_token|id_token|code=/i.test(url.hash)) return '';
      return url.href;
    } catch { return ''; }
  }
  function provider(value) {
    const url = safeLink(value);
    if (!url) return {};
    const {hostname:host,pathname:path} = new URL(url);
    const parts = path.split('/').filter(Boolean);
    const [board, second, third] = parts;
    if (host === 'jobs.worklittle.com' || host === 'api.worklittle.com') {
      const api = host === 'api.worklittle.com';
      const company = api ? second : board;
      const job = api ? parts[3] : (second === 'jobs' || second === 'job') ? third : second;
      if (api && (board !== 'job-boards' || third !== 'jobs' || parts.length !== 4)) return {};
      if (!api && parts.length !== (second === 'jobs' || second === 'job' ? 3 : 2)) return {};
      if (slug(company || '') && slug(job || '')) {
        return {ats:'worklittle', board:company, externalId:job,
          endpoint:`https://api.worklittle.com/job-boards/${company}/jobs/${job}`};
      }
    }
    if (slug(board || '') && /^(job-)?boards\.greenhouse\.io$/.test(host) && second === 'jobs' && /^\d+$/.test(third)) {
      return {ats:'greenhouse', board, externalId:third};
    }
    if (slug(board || '') && slug(second || '')) {
      if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') return {ats:'lever', board, externalId:second, eu:host === 'jobs.eu.lever.co'};
      if (host === 'jobs.ashbyhq.com') return {ats:'ashby', board, externalId:second};
    }
    const recruitee = /^([a-z0-9][a-z0-9-]{0,62})\.recruitee\.com$/.exec(host)?.[1];
    if (recruitee && !/^(?:www|api|app|docs|support|help|status)$/.test(recruitee)) {
      const offer = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?o\/([a-z0-9-]{1,200})(?:\/c\/new)?\/?$/i.exec(path)?.[1];
      if (offer) return {ats:'recruitee', board:recruitee, externalId:offer};
    }
    if (host === 'www.careers-page.com' || host === 'careers-page.com') {
      const hit = /^\/([\w-]{1,120})\/job\/([A-Z0-9]{4,20})(?:\/apply)?\/?$/.exec(path);
      if (hit) return {ats:'manatal', board:hit[1], externalId:hit[2]};
    }
    if (host.endsWith('.myworkdayjobs.com') && path.includes('/job/')) return {ats:'workday'};
    return {};
  }
  function job(raw) {
    const url = safeLink(raw.url);
    if (!url) throw new Error('Use a public HTTPS job link, not a sign-in or verification link.');
    const {hostname} = new URL(url);
    const item = {
      url, title:clean(raw.title).slice(0,220) || 'Job posting',
      company:clean(raw.company).slice(0,160) || hostname,
      location:clean(raw.location).slice(0,480), countryCode:clean(raw.countryCode).slice(0,3),
      postedAt:raw.postedAt, application_deadline:raw.application_deadline || raw.validThrough,
      catalog:raw.catalog, indexedAt:raw.indexedAt, employment:raw.employment, workplace:raw.workplace,
      ...(raw.pay?.min > 0 && raw.pay.per ? {pay:{min:raw.pay.min,max:raw.pay.max,currency:clean(raw.pay.currency).slice(0,3),per:clean(raw.pay.per).slice(0,5)}} : {}),
      ...(safeLink(raw.site) ? {site:safeLink(raw.site)} : {}),
      detailRef:Number.isSafeInteger(raw.detailRef?.row) && raw.detailRef.row >= 0 &&
        typeof raw.detailRef.version === 'string' && raw.detailRef.version.length < 160 ? raw.detailRef : null,
      ats:clean(raw.ats), board:clean(raw.board), externalId:clean(raw.externalId),
      ...(/^\d{1,12}$/.test(String(raw.directId ?? '')) ? {directId:String(raw.directId)} : {}),
      resumeId:clean(raw.resumeId), id:Desk.key(), updated:Date.now(), state:'queued'
    };
    const {endpoint, ...metadata} = provider(url);
    Object.assign(item, metadata);
    item.identity = endpoint || JobSearch.identity(item);
    return item;
  }
  /** Where this job can be applied to from here with one click, or null. */
  function direct(item) {
    const ref = provider(item.url);
    if (ref.endpoint) return ref;
    return typeof DirectApply === 'undefined' ? null : DirectApply.reference(item);
  }
  /** Jobs that need one press: sent from here, or on the employer's page by the extension. */
  const oneClick = item => !!direct(item) || typeof Extension !== 'undefined' && Extension.covers(item);
  /** The file to attach: the one made for this job once the applicant allows it, otherwise a saved one. */
  function chooseResume(person, listing) {
    const own = person.tailor !== false && !listing.cv?.off && listing.cv;
    return own?.ok && own.key ? {id:own.key,name:own.name,size:own.size,tailored:true} : savedResume(person,listing);
  }
  function savedResume(person, listing) {
    const selected = person.resumes.find(item => item.id === listing.resumeId);
    if (selected) return selected;
    const targeted = person.resumes.map(item => ({item, hit:JobSearch.evidence(listing,
      JobSearch.compile((item.targetTitles || []).join(', ')),{titleOnly:true})?.rank || 0}));
    targeted.sort((a,b) => b.hit - a.hit || Number(!!b.item.isDefault) - Number(!!a.item.isDefault));
    return targeted[0]?.item;
  }
  function fields(person) {
    const p = person.profile;
    const location = p.location || {};
    const links = p.links || {};
    return {
      name:clean([p.firstName,p.lastName].filter(Boolean).join(' ')),
      first_name:clean(p.firstName), last_name:clean(p.lastName),
      email:clean(p.email), phone:clean(p.phone),
      location:clean(location.display || [location.city,location.state,location.country].filter(Boolean).join(', ')),
      linkedin_url:clean(links.linkedin), github_url:clean(links.github), website_url:clean(links.portfolio),
      company:clean(p.currentCompany), title:clean(p.currentTitle), availability:clean(p.availability),
      years:clean(p.yearsExperience), school:clean(p.education?.school), degree:clean(p.education?.degree)
    };
  }
  function letter(person, item) {
    return item.letterOverride || ApplicationMaterials.letter({profile:person.profile,contact:fields(person),item,resume:savedResume(person,item)});
  }
  const {sensitive,key:answerKey} = ApplicationMaterials;
  function known(person, label, item) {
    if (!label || sensitive.test(label)) return '';
    const normalized = answerKey(label);
    if (ApplicationMaterials.scoped.test(normalized)) return ApplicationMaterials.recurring(person.profile,label,item);
    const exact = person.answers?.find(answer => answerKey(answer.question) === normalized);
    if (exact) return clean(exact.answer);
    const data = fields(person);
    const mapping = new Map([
      ['first name','first_name'], ['last name','last_name'], ['full name','name'],
      ['email','email'], ['email address','email'], ['contact email','email'], ['phone','phone'], ['phone number','phone'],
      ['location','location'], ['current location','location'], ['current company','company'], ['current employer','company'],
      ['linkedin','linkedin_url'], ['linkedin profile','linkedin_url'], ['linkedin url','linkedin_url'],
      ['github','github_url'], ['github url','github_url'], ['website','website_url'], ['portfolio','website_url'],
      ['current title','title'], ['current role','title'], ['notice period','availability'],
      ['when can you start','availability'], ['when could you start','availability'], ['available start date','availability'],
      ['years of experience','years'], ['how many years of experience do you have','years']
    ]);
    return ApplicationMaterials.recurring(person.profile,label,item) || data[mapping.get(normalized)] || '';
  }
  function employerUrl(item) {
    const source = safeLink(item.url);
    if (!source) return '';
    const url = new URL(source);
    if (/^jobs(\.eu)?\.lever\.co$/.test(url.hostname) && /^\/[\w-]+\/[\w-]+\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/$/,'') + '/apply';
    } else if (url.hostname === 'jobs.ashbyhq.com' && /^\/[\w-]+\/[\w-]+\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/$/,'') + '/application';
    } else if (url.hostname === 'api.worklittle.com' && provider(source).endpoint) {
      const ref = provider(source);
      return `https://jobs.worklittle.com/${ref.board}`;
    } else if ((provider(source).ats === 'recruitee' || direct(item)?.ats === 'recruitee') && !/\/c\/new\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/$/,'') + '/c/new';
    }
    return url.href;
  }
  function hint(item) {
    switch (provider(item.url).ats) {
      case 'workday': return 'Open the form and press the AutoApply button on each step, including the account page. Keep your inbox open in case Workday emails a code.';
      default: return 'This employer only accepts applications on its own page. Open it and press the AutoApply button to fill it in.';
    }
  }
  async function publicData(url, signal) {
    const response = await fetch(url, {signal:AbortSignal.any([signal,AbortSignal.timeout(9000)]),
      credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
    if (!response.ok) throw new Error('Listing details unavailable');
    const data = await response.json();
    signal.throwIfAborted();
    return data;
  }
  function listingDescription(raw, method) {
    const description = ApplicationMaterials.description(raw);
    return description ? {description,descriptionSource:method} : {};
  }
  function samePosting(first,second) {
    try {
      const a = new URL(first), b = new URL(second);
      return a.origin === b.origin && a.pathname.replace(/\/$/,'') === b.pathname.replace(/\/$/,'');
    } catch { return false; }
  }
  async function publishedDetails(item,signal) {
    const ref = provider(item.url);
    if (ref.ats === 'greenhouse') {
      const data = await publicData(`https://boards-api.greenhouse.io/v1/boards/${ref.board}/jobs/${ref.externalId}?content=true&questions=true`,signal);
      const resolved = provider(data.absolute_url);
      if (String(data.id) !== ref.externalId || resolved.ats === 'greenhouse' && resolved.externalId !== ref.externalId) return {};
      const questions = (Array.isArray(data.questions) ? data.questions : []).filter(q => q.label && !sensitive.test(q.label) &&
        !/^(first name|last name|email|phone|resume\/cv|cover letter)$/i.test(q.label)).slice(0,30)
        .map(q=>({label:clean(q.label).slice(0,360),required:!!q.required}));
      return {...listingDescription(data.content,'Employer posting'),questions,
        ...(data.title ? {title:clean(data.title).slice(0,220)} : {}),
        ...(data.company_name ? {company:clean(data.company_name).slice(0,160)} : {}),
        ...(data.location?.name ? {location:clean(data.location.name).slice(0,450)} : {})};
    }
    if (ref.ats === 'lever') {
      const host = ref.eu ? 'api.eu.lever.co' : 'api.lever.co';
      const data = await publicData(`https://${host}/v0/postings/${ref.board}/${ref.externalId}`,signal);
      if (data.id !== ref.externalId || !samePosting(data.hostedUrl,item.url)) return {};
      return {...listingDescription([data.descriptionPlain || data.description,...(data.lists || []).map(list=>list.content),
          data.additionalPlain || data.additional].filter(Boolean).join('\n'),'Employer posting'),
        ...(data.text ? {title:clean(data.text).slice(0,220)} : {}),
        ...(data.categories?.location ? {location:clean(data.categories.location).slice(0,450)} : {})};
    }
    if (ref.ats === 'ashby') {
      const data = await publicData(`https://api.ashbyhq.com/posting-api/job-board/${ref.board}`,signal);
      const match = Array.isArray(data.jobs) && data.jobs.find(row=>samePosting(row.jobUrl,item.url));
      if (!match || match.isListed === false) return {};
      return {...listingDescription(match.descriptionPlain || match.descriptionHtml,'Employer posting'),
        ...(match.title ? {title:clean(match.title).slice(0,220)} : {}),
        ...(match.location ? {location:clean(match.location).slice(0,450)} : {})};
    }
    return {};
  }
  // One worker reads descriptions one after another, so the index is opened once and not for every job.
  let reader = null;
  let idle;
  let line = Promise.resolve();
  function indexedDetails(item,signal) {
    if (!item.detailRef || !item.catalog) return Promise.resolve({});
    const next = line.then(() => readIndexed(item,signal));
    line = next.catch(() => {});
    return next;
  }
  function readIndexed(item,signal) {
    return new Promise(resolve => {
      let timer;
      function end(value) {
        clearTimeout(timer);
        signal.removeEventListener('abort',stop);
        if (reader) reader.onmessage = reader.onerror = null;
        idle = setTimeout(() => {
          reader?.terminate();
          reader = null;
        },45000);
        resolve(listingDescription(value,'Public job index'));
      }
      const stop = () => {
        reader?.terminate();
        reader = null;
        end('');
      };
      clearTimeout(idle);
      if (signal.aborted) return end('');
      try {
        reader ||= new Worker('./career-index-v1.js?v=13');
        signal.addEventListener('abort',stop,{once:true});
        reader.onmessage = event => end(event.data.description);
        reader.onerror = stop;
        timer = setTimeout(stop,12000);
        reader.postMessage({detail:{source:item.catalog,url:item.url,detailRef:item.detailRef}});
      } catch { stop(); }
    });
  }
  /** Posting text for the preview panel. Sends no profile data. */
  async function describe(raw,signal) {
    const item = job(raw);
    const indexed = await indexedDetails(item,signal);
    if (indexed.description) return indexed;
    if (direct(item)?.ats && !provider(item.url).endpoint) return DirectApply.describe(item,signal).catch(()=>({}));
    return ['greenhouse','lever','ashby'].includes(provider(item.url).ats) ? publishedDetails(item,signal).catch(()=>({})) : {};
  }
  /** The same text from boards that answer for one job with a few kilobytes. Nothing from the large index. */
  async function glance(raw,signal) {
    const item = job(raw);
    if (['greenhouse','lever'].includes(provider(item.url).ats)) return publishedDetails(item,signal).catch(()=>({}));
    const ref = direct(item);
    // Manatal answers for one job only when its number is known.
    return ref?.ats === 'recruitee' || ref?.ats === 'manatal' && item.directId ? DirectApply.describe(item,signal).catch(()=>({})) : {};
  }
  // https://docs.worklittle.com/business/api/public-job-board
  // Only an exact public board URL can select this adapter. Never use a listing's
  // arbitrary apply_url, and never send answers to a private or redirected form.
  function assess(data, ref, person, item, resume) {
    const job = data.job ?? data.data?.job ?? data.data ?? data;
    const external = {state:'ready', note:'Complete this form on the employer site.'};
    const gates = [data, data.data, job, data.features, data.data?.features, job?.features].filter(Boolean);
    if (!job || typeof job !== 'object' || gates.some(value => value.preview)) return external;
    if (job.accepting_applicants === false || job.open_to_candidates === false || job.public_visible === false ||
        job.status && !['published','open'].includes(job.status) || Date.parse(job.end_date) < Date.now()) {
      return {state:'closed',note:'This role is not accepting applications.'};
    }
    const org = data.organization ?? data.company ?? job.organization ?? job.company;
    const company = clean(typeof org === 'string' ? org : org?.name || job.company_name || item.company);
    const id = String(job.id || job.public_job_id || job.job_id || '');
    if (!slug(id) || !job.title || (org?.slug && org.slug !== ref.board) ||
        ![job.slug,job.public_slug,job.id,job.job_id,job.public_job_id].includes(ref.externalId)) return external;
    const role = {title:clean(job.title).slice(0,220), company:company.slice(0,160),
      location:clean(job.location || item.location).slice(0,450)};
    const context = {...item,...role,countryCode:JobCountries.resolve(job.location_country) || item.countryCode};
    const form = Array.isArray(job.application_fields) ? job.application_fields : [];
    const questions = form.filter(field => field.kind === 'custom' && field.label && !sensitive.test(field.label)).slice(0,30)
      .map(field => ({label:clean(field.label).slice(0,360),required:!!field.required}));
    const details = {...role,...listingDescription(job.description,'Employer posting'),questions,
      ...(context.countryCode ? {countryCode:context.countryCode} : {})};
    if (gates.some(value => value.requires_login || value.requires_account)) {
      return {...external,...details,state:'signin',note:'This employer asks applicants to sign in on its site.'};
    }
    if (job.apply_url || gates.some(value => value.requires_captcha || value.captcha_required || value.requires_verification ||
        value.verification_required || value.email_verification_required || value.requires_consent || value.consent_required) ||
        !form.length || form.length > 45) return {...external,...details};
    const values = fields(person);
    const send = [];
    const answers = [];
    const missing = [];
    const identifiers = new Set();
    const manual = {...external,...details,note:'This form has questions or documents to complete on the employer site.'};
    for (const field of form) {
      if (field.kind === 'custom') {
        const question = clean(field.label).slice(0,360);
        if (!['short_text','long_text'].includes(field.type) || !slug(field.id || '') || identifiers.has(field.id) ||
            ['constructor','prototype','toString'].includes(field.id) || !question || sensitive.test(question)) return manual;
        identifiers.add(field.id);
        const answer = known(person,question,context);
        if (!answer) {
          if (field.required) return manual;
          continue;
        }
        if (answer.length > (field.type === 'short_text' ? 240 : 2200)) return manual;
        answers.push({id:field.id,question,answer});
        continue;
      }
      const key = field.builtin || field.id;
      if (field.kind !== 'builtin' || !['name','phone','email','resume_file'].includes(key)) return manual;
      const value = key === 'resume_file' ? resume?.id : values[key];
      if (field.required && !value) missing.push(key.replace('_file',''));
      if (value) send.push(key);
    }
    if (!values.first_name || !values.last_name) missing.push('full name');
    if (!/^\S+@\S+\.\S+$/.test(values.email) || /@example\.(?:org|com|net)$/i.test(values.email)) missing.push('valid email');
    if ((!send.includes('email') || !send.includes('name')) && !missing.length) return {...external,...details};
    if (missing.length) return {...details,state:'details',note:`Add ${[...new Set(missing)].join(', ')} to continue.`};
    if (send.includes('resume_file') && resume.size > 10 * 1024 * 1024) return {...details,state:'details',note:'Choose a résumé of 10 MB or less.'};
    const spec = {id, board:ref.board, send:[...new Set(send)].sort(), revision:person.settingsRevision,
      resumeId:send.includes('resume_file') ? resume.id : null,
      alerts:(data.features ?? job.features)?.similar_job_alerts !== false,
      jobId:job.job_id || job.public_job_id || null, ...role};
    if (answers.length) spec.answers = answers.sort((a,b)=>a.id.localeCompare(b.id));
    return {...details,state:'review', spec, note:'Review the details prepared on this device.'};
  }
  async function prepare(person,item,signal) {
    const ref = provider(item.url);
    const resume = chooseResume(person,item);
    const common = {resumeId:savedResume(person,item)?.id || item.resumeId || '',preparedAt:Date.now(),spec:null,questions:[]};
    if (FreshJobs.inspect(item).freshness.closed) return {...common, state:'closed',note:'The listing has closed.'};
    if (!ref.endpoint && direct(item)) return DirectApply.prepare(person,item,signal);
    if (ref.endpoint) {
      const data = await publicData(ref.endpoint,signal);
      return {...common,...assess(data,ref,person,item,resume)};
    }
    const verified = await FreshJobs.verify(item,signal);
    signal.throwIfAborted();
    if (verified.freshness.closed) return {...common,state:'closed',note:'The listing has closed.'};
    // Indexed results already have an exact pointer. Ask a public ATS feed for
    // questions (Greenhouse) or as a fallback, not for arbitrary employer URLs.
    const details = ref.ats === 'greenhouse' ? await publishedDetails(item,signal).catch(()=>({})) : {};
    if (!details.description) Object.assign(details, await indexedDetails(item,signal));
    if (!details.description && ['lever','ashby'].includes(ref.ats)) Object.assign(details,await publishedDetails(item,signal).catch(()=>({})));
    signal.throwIfAborted();
    const note = verified.freshness.changed ? 'The employer updated this role. Review the changes on the job site.' :
      verified.freshness.live ? 'Listing verified. Finish on the employer site.' : 'Prepared. Check that the job is still open on the employer site.';
    return {...common,title:verified.title,location:verified.location,...details,state:'ready',note};
  }
  function readFile(blob,signal) {
    return new Promise((resolve,reject) => {
      signal.throwIfAborted();
      const reader = new FileReader();
      const stop = () => reader.abort();
      signal.addEventListener('abort',stop,{once:true});
      reader.onloadend = () => signal.removeEventListener('abort',stop);
      reader.onabort = () => reject(signal.reason);
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
  }
  async function payload(person,item,signal) {
    const spec = item.spec;
    if (spec.ats) return DirectApply.payload(person,item,signal);
    const data = fields(person);
    const body = {};
    if (spec.alerts) body.similar_job_alerts = false;
    if (spec.answers?.length) body.answers = Object.fromEntries(spec.answers.map(({id,answer})=>[id,answer]));
    for (const key of spec.send) {
      if (key === 'resume_file') {
        const blob = await Desk.file(person.id,spec.resumeId);
        if (!blob || !blob.size || blob.size > 10*1024*1024) throw new Error('Select the résumé again.');
        const content = await readFile(blob,signal);
        body.resume_file = {filename:blob.name, mime:blob.type, content_base64:content};
      } else body[key] = data[key];
    }
    return JSON.stringify(body);
  }
  async function sendApproved(item, body, signal) {
    if (item.spec?.ats) return DirectApply.send(item,body,signal);
    const ref = provider(item.url);
    if (!ref.endpoint || item.state !== 'sending' || !item.approval || item.approval !== JSON.stringify(item.spec)) {
      throw new Error('Approval missing.');
    }
    signal.throwIfAborted();
    const response = await fetch(`${ref.endpoint}/apply`, {
      method:'POST', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      cache:'no-store', headers:{'Content-Type':'application/json'}, body,
      signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])
    });
    const data = await response.json().catch(() => ({}));
    const receipt = data.application;
    if (response.status === 201 && typeof receipt?.id === 'string' && receipt.id.trim() &&
        (!item.spec.jobId || !receipt.job_id || item.spec.jobId === receipt.job_id)) {
      return {state:'submitted',submittedAt:Date.now(),stage:'applied',receipt:receipt.id.slice(0,180), note:'Receipt from Worklittle'};
    }
    const code = data.error?.code || data.code || data.error;
    if (response.status === 400 && code === 'role_closed') return {state:'closed',note:'No longer accepting applications.'};
    if (response.status === 400 && code === 'validation_error') return {state:'ready',note:'Check the details on the employer form. The application wasn’t accepted.'};
    if (response.status === 400 && code === 'duplicate_application') return {state:'check',note:'The employer reports an existing application. Verify before taking any other action.'};
    throw new Error('No reliable receipt. Check the employer before trying again.');
  }
  return {job, safeLink, provider, direct, oneClick, readFile, fields, chooseResume, savedResume, known, sensitive, letter, employerUrl, hint,
    assess, prepare, describe, glance, payload, sendApproved};
})();
