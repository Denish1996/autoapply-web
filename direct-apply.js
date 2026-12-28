// One-click applications. Two hiring systems publish an open application API that a
// browser may call without a key, so these forms can be read, filled and sent from
// the applicant's own device. https://docs.recruitee.com/reference/intro-to-careers-site-api
// and https://developers.manatal.com. Everything else goes through the employer's page.
const DirectApply = (() => {
  const clean = value => FormAnswers.tidy(value);
  const names = {recruitee:'Recruitee',manatal:'Manatal'};
  const maxFile = 10 * 1024 * 1024;
  const board = value => /^(?!(?:www|api|app|docs|support|help|status)$)[a-z0-9][a-z0-9-]{0,62}$/.test(value || '');
  const hostOf = value => {
    try { return new URL(value).hostname; } catch { return ''; }
  };
  const slugOf = value => {
    try { return /\/o\/([a-z0-9-]+)/i.exec(new URL(value).pathname)?.[1] || ''; } catch { return ''; }
  };
  /** Where this job's public form lives, or null when it has none we can use. */
  function reference(item) {
    const known = ApplicationKit.provider(item.url);
    if (['recruitee','manatal'].includes(known.ats)) return known;
    // Employers can put their own domain in front of Recruitee. The offer itself has
    // to name the same address before anything is sent (checked in recruitee()).
    if (item.ats === 'recruitee' && board(item.board) && /^\d+$/.test(item.externalId || '') && slugOf(item.url)) {
      return {ats:'recruitee',board:item.board,externalId:item.externalId,mapped:true};
    }
    return null;
  }
  const apiRoot = ref => ref.ats === 'recruitee' ? `https://${ref.board}.recruitee.com/api/offers`
    : `https://api.manatal.com/open/v3/career-page/${encodeURIComponent(ref.board)}/jobs`;
  const closed = note => ({state:'closed',note:note || 'The listing has closed.'});
  const byHand = note => ({state:'ready',note});
  async function read(url, signal) {
    const response = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
      credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new Error('Listing details unavailable');
    const data = await response.json();
    signal.throwIfAborted();
    return data;
  }

  // ---- answers ----
  const motivation = /\b(?:why (?:do|are|would|did) you|why (?:this|our)|what (?:interests|attracts|motivates|excites) you|motivat\w*|tell us (?:a (?:little|bit) )?(?:more )?about yourself|introduce yourself|interest(?:ed)? in (?:this|the|our|working))\b/i;
  /** The body of this job's cover letter, without greeting or sign-off. */
  function draft(person, item, max = 0) {
    const parts = ApplicationKit.letter(person,item).split(/\n{2,}/).map(part => part.trim()).filter(Boolean)
      .filter((part,i,all) => !(i === 0 && /^dear\b/i.test(part)) && !(i === all.length - 1 && /^(?:best|kind|warm|sincerely|regards|yours)\b/i.test(part)));
    let text = parts.join('\n\n');
    while (max && text.length > max && parts.length > 1) {
      parts.pop();
      text = parts.join('\n\n');
    }
    return max && text.length > max ? '' : text;
  }
  function convert(field, given) {
    const list = (Array.isArray(given) ? given : [given]).map(value => clean(value)).filter(Boolean);
    const first = list[0];
    if (!first) return null;
    switch (field.kind) {
      case 'choice': {
        const at = FormAnswers.pick(field.options.map(option => option.text),list);
        return at < 0 ? null : {value:field.options[at].id,answer:field.options[at].text};
      }
      case 'multi': {
        const parts = Array.isArray(given) ? list : first.split(/\s*;\s*/);
        const found = parts.map(part => FormAnswers.pick(field.options.map(option => option.text),[part]));
        if (found.some(at => at < 0)) return null;
        const chosen = [...new Set(found)].map(at => field.options[at]);
        return {value:chosen.map(option => option.id),answer:chosen.map(option => option.text).join('; ')};
      }
      case 'yesno': {
        const word = first.toLowerCase();
        if (!/^(?:yes|no|true|false)\b/.test(word)) return null;
        const value = /^(?:yes|true)\b/.test(word);
        return {value,answer:value ? 'Yes' : 'No'};
      }
      case 'agree': return /^(?:yes|true|agree|i (?:agree|accept|consent|confirm))\b/i.test(first) ? {value:true,answer:'Agreed'} : null;
      case 'date': {
        const value = FormAnswers.dateFrom(first);
        return value ? {value,answer:value} : null;
      }
      case 'number': {
        const value = FormAnswers.numberFrom(first);
        return value == null ? null : {value,answer:String(value)};
      }
      default: {
        const text = String(Array.isArray(given) ? given.join('; ') : given).trim();
        return field.max && text.length > field.max ? null : {value:text,answer:text};
      }
    }
  }
  const formKind = {choice:'radio',multi:'list',yesno:'radio',agree:'radio',textarea:'textarea'};
  /** One employer question, from this application's own replies or anything saved. */
  function settle(person, item, field) {
    const reply = item.replies?.[field.id];
    if (reply !== undefined && reply !== '') {
      const own = convert(field,reply);
      if (own) return own;
    }
    const texts = field.options.map(option => option.text);
    const options = field.kind === 'yesno' ? ['Yes','No'] : field.kind === 'agree' ? ['I agree'] : texts;
    const found = FormAnswers.answer(person,{kind:formKind[field.kind] || 'text',type:field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text',
      label:field.label,options,max:field.max},item);
    const text = ['text','textarea'].includes(field.kind);
    if (found.type === 'letter' && text) return convert(field,ApplicationKit.letter(person,item));
    if (found.value) {
      if (field.kind === 'agree' && found.type !== 'consent' && found.type !== 'eligibility') return null;
      for (const want of [found.value,...(found.wants || [])]) {
        const value = convert(field,want);
        if (value) return value;
      }
    }
    if (text && field.required && motivation.test(field.label)) {
      const written = draft(person,item,field.max);
      if (written) return {value:written,answer:written,drafted:true};
    }
    return null;
  }
  const ask = field => ({id:field.id,label:field.label,kind:field.kind,max:field.max || 0,
    ...(field.hint ? {hint:field.hint} : {}),options:field.options.map(option => option.text)});
  /** Contact details every form asks for. What is missing is asked once and saved to the profile. */
  function contact(person, resume, required) {
    const data = ApplicationKit.fields(person);
    const needs = [];
    if (!person.profile.firstName || !person.profile.lastName) needs.push({id:'$name',label:'Your full name',kind:'text',max:120,options:[]});
    if (!/^\S+@\S+\.\S+$/.test(data.email) || /@example\.(?:org|com|net)$/i.test(data.email)) needs.push({id:'$email',label:'Your email address',kind:'email',max:180,options:[]});
    if (required.phone && data.phone.replace(/\D/g,'').length < 7) needs.push({id:'$phone',label:'Your phone number',kind:'phone',max:40,options:[]});
    if (required.resume && !resume) needs.push({id:'$resume',label:'Your résumé',kind:'resume',max:0,options:[]});
    return {data,needs};
  }
  function outcome({person,item,details,fields,required,resume,base}) {
    const context = {...item,...details};
    const {data,needs} = contact(person,resume,required);
    if (resume && required.resumeUsed && resume.size > maxFile) return {...details,state:'details',needs:[],note:'Choose a résumé of 10 MB or less.'};
    const answers = [];
    for (const field of fields) {
      const value = settle(person,context,field);
      if (value) answers.push({id:field.id,kind:field.kind,question:field.label,...value});
      else if (field.required) needs.push(ask(field));
    }
    if (needs.length) {
      return {...details,state:'details',needs,note:needs.length === 1 ? 'One thing is missing. Answer it and the application goes out.' :
        `${needs.length} things are missing. Answer them and the application goes out.`};
    }
    const spec = {...base,revision:person.settingsRevision,company:details.company || item.company,title:details.title || item.title,
      location:details.location || item.location || '',name:data.name,email:data.email,phone:required.phoneUsed ? data.phone : '',
      resumeId:required.resumeUsed && resume ? resume.id : null,letter:required.letter ? ApplicationKit.letter(person,context) : '',answers};
    return {...details,state:'review',spec,needs:[],note:'Filled in and ready to send.'};
  }

  // ---- Recruitee ----
  const kinds = {string:'text',text:'textarea',single_choice:'choice',multi_choice:'multi',boolean:'yesno',legal:'agree',date:'date',number:'number',salary:'number'};
  async function recruitee(person, item, ref, resume, signal) {
    const data = await read(`${apiRoot(ref)}/${encodeURIComponent(ref.externalId)}`,signal);
    const offer = data?.offer;
    if (!data) return closed();
    if (!offer?.id || !offer.slug || !offer.title) return byHand('Finish this one on the employer’s site.');
    if (offer.status && offer.status !== 'published' || Date.parse(offer.close_at) < Date.now()) return closed();
    if (![offer.slug,String(offer.id)].includes(ref.externalId)) return byHand('The employer changed this listing. Check it on their site.');
    if (ref.mapped && (hostOf(offer.careers_url) !== hostOf(item.url) || slugOf(offer.careers_url) !== slugOf(item.url))) {
      return byHand('This listing moved. Finish it on the employer’s site.');
    }
    const description = ApplicationMaterials.description([offer.description,offer.requirements].filter(Boolean).join('\n'));
    const open = (Array.isArray(offer.open_questions) ? offer.open_questions : []).filter(question => question?.kind !== 'infobox')
      .sort((a,b) => (a.position || 0) - (b.position || 0));
    const details = {title:clean(offer.title).slice(0,220),company:clean(offer.company_name || item.company).slice(0,160),
      location:clean(offer.location || [offer.city,offer.country].filter(Boolean).join(', ') || item.location).slice(0,450),
      ...(/^[a-z]{2}$/i.test(offer.country_code || '') ? {countryCode:offer.country_code.toUpperCase()} : {}),
      ...(description ? {description,descriptionSource:'Employer posting'} : {}),
      questions:open.slice(0,40).map(question => ({label:clean(question.body).slice(0,360),required:!!question.required}))};
    const elsewhere = offer.careers_apply_url && hostOf(offer.careers_apply_url) !== hostOf(offer.careers_url);
    const wants = name => offer[`options_${name}`] || (name === 'photo' || name === 'salutation' || name === 'title' ? 'off' : 'optional');
    const place = offer.locations_question_required && offer.location_question_visible !== false && (offer.locations || []).length > 1;
    if (elsewhere) return {...details,...byHand('This employer takes applications on another site.')};
    if (place || ['photo','salutation','title'].some(name => wants(name) === 'required') ||
        open.some(question => question.required && !kinds[question.kind]) || open.length > 45) {
      return {...details,...byHand('This form asks for something that has to be added on the employer’s site.')};
    }
    const fields = open.filter(question => kinds[question.kind] && question.id && clean(question.body)).map(question => ({
      id:String(question.id),label:clean(question.body).slice(0,900),kind:kinds[question.kind],required:!!question.required,
      max:Number(question.options?.length) > 0 ? Number(question.options.length) : 0,
      options:(question.open_question_options || []).slice().sort((a,b) => (a.position || 0) - (b.position || 0))
        .map(option => ({id:clean(option.body),text:clean(option.body)})).filter(option => option.text)
    }));
    return outcome({person,item,details,fields,resume,base:{ats:'recruitee',board:ref.board,slug:offer.slug,id:String(offer.id)},
      required:{phone:wants('phone') === 'required',phoneUsed:wants('phone') !== 'off',resume:wants('cv') === 'required',
        resumeUsed:wants('cv') !== 'off',letter:wants('cover_letter') !== 'off'}});
  }

  // ---- Manatal ----
  async function manatalJob(ref, item, signal) {
    const words = clean(item.title).split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2).slice(0,1);
    const find = page => page?.results?.find(row => row.hash === ref.externalId);
    if (/^\d+$/.test(item.directId || '')) {
      const same = await read(`${apiRoot(ref)}/${item.directId}/`,signal).catch(() => null);
      if (same?.hash === ref.externalId) return same;
    }
    if (words.length) {
      const quick = find(await read(`${apiRoot(ref)}/?page_size=100&position_name__icontains=${encodeURIComponent(words[0])}`,signal));
      if (quick) return quick;
    }
    for (let page = 1; page <= 5; page++) {
      const data = await read(`${apiRoot(ref)}/?page_size=100&page=${page}&ordering=-created_at`,signal);
      if (!data) return null;
      const hit = find(data);
      if (hit) return hit;
      if (!data.next) return null;
    }
    return undefined;
  }
  const textual = {char:'text',text:'text',longtext:'textarea',long_text:'textarea',integer:'number',decimal:'number',float:'number',number:'number',date:'date',boolean:'yesno'};
  async function manatal(person, item, ref, resume, signal) {
    const job = await manatalJob(ref,item,signal);
    if (job === null) return closed();
    if (!job) return byHand('Could not find this listing on the employer’s board. Check it on their site.');
    const raw = await read(`${apiRoot(ref)}/${job.id}/application-form/`,signal);
    const form = Array.isArray(raw) ? raw : raw?.results;
    const description = ApplicationMaterials.description(job.description || '');
    const country = JobCountries.resolve(job.country || '');
    const details = {title:clean(job.position_name || item.title).slice(0,220),company:item.company,
      location:clean(job.location_display || [job.city,job.state,job.country].filter(Boolean).join(', ') || item.location).slice(0,450),
      ...(country ? {countryCode:country} : {}),...(description ? {description,descriptionSource:'Employer posting'} : {})};
    if (!Array.isArray(form) || !form.length || form.length > 60) return {...details,...byHand('Finish this one on the employer’s site.')};
    const base = {ats:'manatal',board:ref.board,id:String(job.id),hash:ref.externalId,map:{}};
    const required = {phone:false,phoneUsed:false,resume:false,resumeUsed:false,letter:false};
    const fields = [];
    let blocked = false;
    for (const field of form) {
      const id = String(field.id ?? '');
      const must = !!field.is_required;
      const label = clean(field.label).slice(0,900);
      if (!/^\d+$/.test(id)) { blocked ||= must; continue; }
      if (field.slug === 'full_name' || field.slug === 'email') { base.map[field.slug === 'email' ? 'email' : 'name'] = id; continue; }
      if (field.slug === 'phone_number') { base.map.phone = id; required.phoneUsed = true; required.phone = must; continue; }
      if (field.field_category === 'resume') { base.map.resume = id; required.resumeUsed = true; required.resume = must; continue; }
      if (field.slug === 'description' && /letter|lettre|motivation|brief|schreiben|carta/i.test(label)) { base.map.letter = id; required.letter = true; continue; }
      if (['attachment','experiences','educations'].includes(field.field_category) || ['nationalities','languages'].includes(field.slug)) {
        blocked ||= must;
        continue;
      }
      const options = (Array.isArray(field.choices) ? field.choices : []).map(choice => typeof choice === 'object' && choice
        ? {id:choice.value ?? choice.id ?? choice.label ?? choice.name,text:clean(choice.label ?? choice.name ?? choice.value)} : {id:choice,text:clean(choice)}).filter(option => option.text);
      const kind = options.length ? field.display_type === 'multi_select' || field.type === 'array' ? 'multi' : 'choice' :
        /dropdown|choice|select/.test(field.display_type || '') ? '' : /consent/.test(field.slug || '') ? 'agree' : textual[field.type];
      if (!kind || !label) { blocked ||= must; continue; }
      fields.push({id,label:field.slug === 'city' && !/province|state|country/i.test(label) ? 'City' : label,kind,required:must,max:0,options});
    }
    details.questions = fields.slice(0,40).map(field => ({label:field.label.slice(0,360),required:field.required}));
    if (blocked || !base.map.name || !base.map.email) return {...details,...byHand('This form asks for something that has to be added on the employer’s site.')};
    return outcome({person,item,details,fields,resume,base,required});
  }

  async function prepare(person, item, signal) {
    const ref = reference(item);
    const resume = ApplicationKit.chooseResume(person,item);
    const read = ref.ats === 'recruitee' ? recruitee : manatal;
    const result = await read(person,item,ref,resume,signal);
    return {resumeId:ApplicationKit.savedResume(person,item)?.id || item.resumeId || '',preparedAt:Date.now(),spec:null,questions:[],needs:[],...result};
  }

  /** Posting text only, for the preview panel. */
  async function describe(item, signal) {
    const ref = reference(item);
    const found = ref.ats === 'recruitee' ? (await read(`${apiRoot(ref)}/${encodeURIComponent(ref.externalId)}`,signal))?.offer : await manatalJob(ref,item,signal);
    const description = ApplicationMaterials.description([found?.description,found?.requirements].filter(Boolean).join('\n'));
    return description ? {description,descriptionSource:'Employer posting'} : {};
  }

  // ---- sending ----
  async function payload(person, item, signal) {
    const spec = item.spec;
    const blob = spec.resumeId ? await Desk.file(person.id,spec.resumeId) : null;
    signal.throwIfAborted();
    if (spec.resumeId && (!blob?.size || blob.size > maxFile)) throw new Error('Select the résumé again.');
    if (spec.ats === 'recruitee') {
      const body = new FormData();
      body.append('candidate[name]',spec.name);
      body.append('candidate[email]',spec.email);
      if (spec.phone) body.append('candidate[phone]',spec.phone);
      if (blob) body.append('candidate[cv]',blob,blob.name || 'resume.pdf');
      if (spec.letter) body.append('candidate[cover_letter]',spec.letter);
      spec.answers.forEach((answer,i) => {
        const at = `candidate[open_question_answers_attributes][${i}]`;
        body.append(`${at}[open_question_id]`,answer.id);
        if (answer.kind === 'multi') answer.value.forEach((value,j) => body.append(`${at}[multi_content][${j}]`,value));
        else if (['yesno','agree'].includes(answer.kind)) body.append(`${at}[flag]`,String(answer.value));
        else body.append(`${at}[content]`,String(answer.value));
      });
      return body;
    }
    const data = {[spec.map.name]:spec.name,[spec.map.email]:spec.email};
    if (spec.phone && spec.map.phone) data[spec.map.phone] = spec.phone;
    if (spec.letter && spec.map.letter) data[spec.map.letter] = spec.letter;
    if (blob && spec.map.resume) data[spec.map.resume] = await ApplicationKit.readFile(blob,signal);
    for (const answer of spec.answers) data[answer.id] = answer.value;
    return JSON.stringify({application_data:data});
  }
  /** The two addresses an application can go to. Built from the checked reference, never from a listing link. */
  function destination(item) {
    const ref = reference(item);
    const {spec} = item;
    if (!ref || !spec || ref.ats !== spec.ats || ref.board !== spec.board) return '';
    if (ref.ats === 'recruitee') return board(spec.board) && /^[a-z0-9-]+$/i.test(spec.slug) ? `${apiRoot(ref)}/${spec.slug}/candidates` : '';
    return /^\d+$/.test(spec.id) ? `${apiRoot(ref)}/${spec.id}/application-form/` : '';
  }
  const messages = value => {
    const out = [];
    const walk = (entry,depth) => {
      if (typeof entry === 'string') out.push(entry);
      else if (entry && typeof entry === 'object' && depth < 4) Object.values(entry).forEach(child => walk(child,depth + 1));
    };
    walk(value,0);
    return clean(out.join(' ')).slice(0,160);
  };
  async function send(item, body, signal) {
    const url = destination(item);
    if (!url || item.state !== 'sending' || !item.approval || item.approval !== JSON.stringify(item.spec)) throw new Error('Approval missing.');
    signal.throwIfAborted();
    const response = await fetch(url,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
      headers:{Accept:'application/json',...(typeof body === 'string' ? {'Content-Type':'application/json'} : {})},body,
      signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
    const data = await response.json().catch(() => null);
    const done = receipt => ({state:'submitted',submittedAt:Date.now(),stage:'applied',receipt:String(receipt).slice(0,180),needs:[],
      note:`Sent through ${names[item.spec.ats]}. The employer’s confirmation goes to ${item.spec.email}.`});
    if (item.spec.ats === 'recruitee' && response.status === 201 && data?.candidate?.id) return done(`Recruitee ${data.candidate.id}`);
    if (item.spec.ats === 'manatal' && response.ok && data?.detail === 'success') return done('Accepted by Manatal');
    if (response.status === 404 || response.status === 410) return closed('No longer accepting applications.');
    if (/already|duplicate/i.test(messages(data)) && response.status >= 400 && response.status < 500) {
      return {state:'check',note:'The employer reports an earlier application with these details.'};
    }
    // The service read the form and refused it, so nothing was filed. Never retried by itself.
    if ([400,401,403,415,422].includes(response.status)) {
      return byHand(`The employer’s system didn’t accept it from here${messages(data) ? ` (“${messages(data)}”)` : ''}. Finish it on their page.`);
    }
    if (response.status === 429) return {state:'review',note:'The employer’s system is busy. Try again in a few minutes.'};
    throw new Error('No reliable receipt. Check with the employer before trying again.');
  }
  return {reference,prepare,describe,payload,send,destination,draft,convert,names,motivation};
})();
