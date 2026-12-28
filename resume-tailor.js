// Builds the résumé for one job from the checked work history. It only chooses and orders:
// the points closest to the posting go first and the weakest ones are left out. Every line
// is the applicant's own wording. Employers, titles, dates and numbers never change.
const ResumeTailor = (() => {
  const LETTER = new Set(['US','CA','MX','PH','CO','CL','VE','GT','CR','PA','DO','PR','SV','HN','NI']);
  const room = [6,5,4,3,3,2];
  const clean = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const common = new Set(('a an the and or of in on at to for with by from as is are be been being was were this that these those our your their its his her we you they it any all other etc not but also well plus using used use within across through while during into over per via including such new high level role team work working job position company will can must should may able ability experience years year skills skill strong excellent good required preferred requirements responsibilities duties support provide ensure help assist maintain develop create manage make based related various more than who what when how both each every').split(' '));
  /** A short name for a line, so a choice made for it survives other edits. */
  function mark(text) {
    let hash = 2166136261;
    for (const letter of clean(text).toLowerCase()) hash = Math.imul(hash ^ letter.codePointAt(0),16777619) >>> 0;
    return hash.toString(36);
  }
  const historyOf = person => person?.profile?.history || null;
  const has = history => !!(history?.work?.length || history?.projects?.length);
  /** Nothing is built from a work history the applicant has not looked at. */
  const ready = person => !!historyOf(person)?.at && has(historyOf(person));
  const on = person => person?.tailor !== false && ready(person);
  const reviewed = person => person?.checkResume !== false;
  const describes = item => JobKeywords.forPosting(item).length > 2 || String(item?.descriptionOverride || item?.description || '').length > 400;

  const time = job => (job.current ? '9999-12' : job.to || job.from || '0000');
  const newest = list => list.map((job,i) => ({job,i})).sort((a,b) => time(b.job).localeCompare(time(a.job)) || (b.job.from || '').localeCompare(a.job.from || '') || a.i - b.i).map(({job}) => job);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const day = value => {
    const [year,month] = String(value || '').split('-');
    return year ? `${month ? `${months[month - 1] || ''} ` : ''}${year}`.trim() : '';
  };
  const dates = ({from,to,current}) => {
    const first = day(from), last = current ? 'Present' : day(to);
    return first && last && first !== last ? `${first} – ${last}` : last === 'Present' ? '' : first || last;
  };

  /** How close a line of the résumé is to the posting. */
  function closeness(item, words) {
    const weights = new Map(words.map(word => [word.name,word.weight]));
    const heard = new Map();
    for (const line of JobKeywords.relevant(item.descriptionOverride || item.description || '')) for (const {key} of JobKeywords.tokens(line.text)) {
      if (key.length > 2 && !common.has(key)) heard.set(key,(heard.get(key) || 0) + 1);
    }
    return text => {
      let value = 0;
      for (const name of JobKeywords.find(text).keys()) value += weights.get(name) || 0;
      const own = new Set(JobKeywords.tokens(text).map(token => token.key));
      let shared = 0;
      for (const key of own) if (heard.has(key)) shared += .12 * Math.min(2,1 + Math.log(heard.get(key)));
      // A result with a number in it says more than a duty.
      return value + Math.min(1.2,shared) + (/\d/.test(text) ? .15 : 0);
    };
  }
  /** Closest first. Lines that are about equally close keep the applicant's order. */
  function pick(texts, value, {limit, floor, edits}) {
    const rows = texts.map(clean).filter(Boolean).map((text,i) => ({text,i,id:mark(text),value:value(text)}));
    const ranked = [...rows].sort((a,b) => Math.round(b.value * 3) - Math.round(a.value * 3) || a.i - b.i);
    ranked.forEach((row,rank) => {
      row.on = rank < limit && (rank < floor || row.value > .3);
      if (edits.show.has(row.id)) Object.assign(row,{on:true,kept:true});
      if (edits.hide.has(row.id)) row.on = false;
    });
    return ranked;
  }
  /** A title the applicant has held that fits this posting. Never the posting's own title. */
  function headline(person, item) {
    const held = [person.profile.currentTitle,...(historyOf(person)?.work || []).map(job => job.title)].map(clean).filter(Boolean);
    const plan = title => JobSearch.compile(title.replace(/[,"|;]+/g,' '));
    const best = held.map((title,i) => ({title,i,rank:JobSearch.evidence({title:item.title},plan(title),{titleOnly:true})?.rank || 0})).sort((a,b) => b.rank - a.rank || a.i - b.i)[0];
    return best?.rank >= 3 ? best.title.replace(/^(\p{Lu}[\p{Lu} /&-]+)$/u,text => text.toLowerCase().replace(/\b\p{Ll}/gu,letter => letter.toUpperCase())) : '';
  }
  function contact(person, item) {
    const data = ApplicationKit.fields(person);
    const {location = {}} = person.profile;
    const home = JobCountries.resolve(location.country || ''), there = JobCountries.resolve(item.countryCode || '');
    const place = clean(location.display) || [location.city,location.state,!home || home !== there ? location.country : ''].map(clean).filter(Boolean).join(', ');
    const link = value => {
      const url = clean(value);
      return url && {text:url.replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,''),url:/^https?:\/\//i.test(url) ? url : `https://${url}`};
    };
    return {name:data.name,headline:headline(person,item),
      line:[place && {text:place},data.phone && {text:data.phone},data.email && {text:data.email,url:`mailto:${data.email}`},link(data.linkedin_url),link(data.github_url),link(data.website_url)].filter(Boolean)};
  }
  /** The applicant's skills, the ones this posting names first. */
  function skills(person, found, edits) {
    const own = (person.profile.skills || []).map(clean).filter(Boolean);
    const asked = found?.have.filter(word => word.kind !== 'soft' && word.kind !== 'language') || [];
    const names = own.map(text => ({text,names:new Set(JobKeywords.find(text,{loose:true}).keys()),flat:JobKeywords.flat(text)}));
    const used = new Set();
    const first = [];
    const quotes = JobKeywords.quotes(person);
    for (const word of asked) {
      const at = names.findIndex((skill,i) => !used.has(i) && (skill.names.has(word.name) || skill.flat === JobKeywords.flat(word.name)));
      if (at >= 0) {
        used.add(at);
        first.push(own[at]);
      } else if (quotes.has(word.name) && !first.some(text => JobKeywords.find(text,{loose:true}).has(word.name))) {
        // In a job or certificate but not in the list. Printed the way the applicant wrote it there.
        // A single ordinary word ("inventory") says too little to stand among the skills.
        const own = quotes.get(word.name);
        if (word.kind !== 'skill' || own.includes(' ') || own.toLowerCase() === word.name.toLowerCase()) first.push(own[0].toUpperCase() + own.slice(1));
      }
    }
    const rest = own.filter((text,i) => !used.has(i));
    const limit = Math.max(60,first.length + 6);
    const groups = historyOf(person).groups || [];
    const groupOf = text => clean(groups.find(group => (group.items || []).some(item => clean(item).toLowerCase() === text.toLowerCase()))?.title);
    return [...first,...rest].map((text,i) => {
      const id = mark(`skill:${text}`);
      return {text,id,group:groupOf(text),asked:i < first.length,on:edits.hide.has(id) ? false : edits.show.has(id) || i < limit};
    });
  }
  /** Skills as printed: one line per group the applicant uses, or a single list. */
  function grouped(points) {
    const names = [...new Set(points.map(point => point.group || ''))];
    if (names.length < 2 && !names[0]) return [{title:'',text:points.map(point => point.text).join(', ')}];
    const loose = points.filter(point => !point.group);
    return [...(loose.length ? [{title:'Core skills',text:loose.map(point => point.text).join(', ')}] : []),
      ...names.filter(Boolean).map(title => ({title,text:points.filter(point => point.group === title).map(point => point.text).join(', ')}))];
  }

  /** The whole résumé for one job. Lines that are left out stay in it, switched off. */
  function build(person, item) {
    const history = historyOf(person);
    const edits = {show:new Set(item.cv?.show || []),hide:new Set(item.cv?.hide || [])};
    const found = JobKeywords.compare(person,item);
    const value = closeness(item,found?.list || JobKeywords.forPosting(item));
    const sections = [];
    const about = String(history.summary || '').split('\n').map(clean).filter(Boolean);
    // One or two sentences stay as written. A longer list is treated like any other list.
    if (about.length) sections.push({id:'summary',title:'Summary',kind:about.length > 2 ? 'points' : 'text',points:about.length > 2 ? pick(about,value,{limit:5,floor:3,edits}) :
      about.map(text => ({text,id:mark(text),value:9,on:!edits.hide.has(mark(text))}))});
    const list = skills(person,found,edits);
    if (list.length) sections.push({id:'skills',title:'Skills',kind:'words',points:list});
    const jobs = newest(history.work).map(job => {
      const best = (job.points || []).map(value).sort((a,b) => b - a).slice(0,3);
      return {job,close:best.reduce((sum,own) => sum + own,0) + 2 * value(job.title || '')};
    });
    const most = Math.max(0,...jobs.map(({close}) => close));
    const near = ({close}) => close >= Math.max(1,most * .4);
    // A part-time job elsewhere is the newest one. The work that fits this posting leads, each
    // part still newest first and under a name that says so.
    const apart = jobs.length > 1 && !near(jobs[0]) && jobs.some(near);
    const entries = (list, main) => list.map(({job},i) => ({title:clean(job.title),place:[job.company,job.location].map(clean).filter(Boolean).join(', '),dates:dates(job),
      points:pick(job.points || [],value,{limit:main ? room[i] || 2 : i ? 2 : 3,floor:main && i < 2 ? 3 : 2,edits})}));
    if (apart) sections.push({id:'work',title:'Relevant experience',kind:'entries',entries:entries(jobs.filter(near),true)},{id:'other-work',title:'Other experience',kind:'entries',entries:entries(jobs.filter(one => !near(one)),false)});
    else if (jobs.length) sections.push({id:'work',title:'Experience',kind:'entries',entries:entries(jobs,true)});
    const projects = (history.projects || []).map(project => {
      const points = pick(project.points || [],value,{limit:3,floor:2,edits});
      const id = mark(`project:${project.name}`);
      return {title:clean(project.name),place:clean(project.link).replace(/^https?:\/\/(?:www\.)?/i,''),url:project.link,dates:dates(project),points,id,value:value(project.name) + Math.max(0,...points.map(point => point.value))};
    }).sort((a,b) => Math.round(b.value * 3) - Math.round(a.value * 3));
    projects.forEach((project,i) => { project.on = edits.hide.has(project.id) ? false : edits.show.has(project.id) || i < 2 || i < 4 && project.value > .8; });
    if (projects.length) sections.push({id:'projects',title:'Projects',kind:'entries',entries:projects});
    const schools = newest(history.schools || []).map(study => {
      const field = clean(study.field), degree = clean(study.degree);
      return {title:[degree,field && !degree.toLowerCase().includes(field.toLowerCase()) ? field : ''].filter(Boolean).join(', ') || clean(study.school),
        place:[degree || field ? study.school : '',study.location].map(clean).filter(Boolean).join(', '),dates:dates({...study,current:!study.to && !!study.from}),
        points:pick(study.notes || [],value,{limit:3,floor:2,edits})};
    });
    if (schools.length) sections.push({id:'schools',title:'Education',kind:'entries',entries:schools});
    const flat = (id, title, texts) => {
      if (texts?.length) sections.push({id,title,kind:'points',points:texts.map(clean).filter(Boolean).map(text => ({text,id:mark(text),value:value(text) + 1,on:!edits.hide.has(mark(text))}))});
    };
    flat('certificates','Certifications',history.certificates);
    if (history.languages?.length) sections.push({id:'languages',title:'Languages',kind:'words',points:history.languages.map(clean).filter(Boolean).map(text => ({text,id:mark(`language:${text}`),on:!edits.hide.has(mark(`language:${text}`))}))});
    for (const extra of history.extras || []) {
      const title = clean(extra.title).toLowerCase().replace(/^\p{Ll}/u,letter => letter.toUpperCase());
      const points = pick(extra.points || [],value,{limit:3,floor:2,edits});
      if (points.length) sections.push({id:`extra:${mark(extra.title)}`,title,kind:'points',points,minor:/interest|hobb|activit|refer|additional/i.test(extra.title)});
    }
    // People fresh out of school lead with what they studied.
    const recent = schools[0] && (history.schools || []).some(study => !study.to && study.from || Number(String(study.to).slice(0,4)) >= new Date().getFullYear() - 1);
    if (recent && Number(person.profile.yearsExperience || 0) < 3) {
      const at = sections.findIndex(section => section.id === 'schools'), before = sections.findIndex(section => section.id === 'work');
      if (before >= 0 && at > before) sections.splice(before,0,sections.splice(at,1)[0]);
    }
    return {contact:contact(person,item),sections,found,title:item.title,company:item.company};
  }
  const pointsOf = version => version.sections.flatMap(section => section.points || section.entries.filter(entry => entry.on !== false).flatMap(entry => entry.points));
  /** Only what will be printed. */
  function shown({contact, sections}) {
    return {contact,sections:sections.map(section => ({...section,...(section.points ? {points:section.points.filter(point => point.on)} : {}),
      ...(section.id === 'skills' ? {lines:grouped(section.points.filter(point => point.on))} : {}),
      ...(section.entries ? {entries:section.entries.filter(entry => entry.on !== false).map(entry => ({...entry,points:entry.points.filter(point => point.on)}))} : {})}))
      .filter(section => (section.points || section.entries).length)};
  }
  const textOf = version => shown(version).sections.flatMap(section => [section.title,...(section.points || []).map(point => point.text),
    ...(section.entries || []).flatMap(entry => [entry.title,entry.place,entry.dates,...entry.points.map(point => point.text)])]).filter(Boolean).join('\n');
  const paper = (person, item) => LETTER.has(JobCountries.resolve(item.countryCode || '') || JobCountries.resolve(person.profile.location?.country || '') || 'CA') ? 'letter' : 'a4';

  /** Builds it and leaves out the weakest lines until it is two pages, or one when it nearly is. */
  function plan(person, item) {
    const version = build(person,item);
    const size = paper(person,item);
    const lay = scale => ResumeFile.layout(shown(version),{paper:size,scale});
    const weakest = () => {
      const least = new Map();
      for (const section of version.sections) for (const entry of section.entries || [{points:section.kind === 'points' ? section.points : []}]) {
        const list = entry.points.filter(point => point.on);
        const floor = ['work','other-work'].includes(section.id) ? 2 : section.minor ? 0 : 1;
        if (list.length > floor && entry.on !== false) for (const point of list) if (!point.kept) least.set(point,point.value - (section.minor ? 1 : 0));
      }
      return [...least].sort((a,b) => a[1] - b[1])[0]?.[0];
    };
    let scale = 1;
    let pages = lay(scale);
    const over = () => pages.length > 2 || pages.length === 2 && pages[1].bottom < .16;
    for (const step of [.965,.93]) if (over()) pages = lay(scale = step);
    for (let i = 0; i < 60 && over(); i++) {
      // A second page with real content is fine. Only a short overflow is pulled back.
      const point = weakest();
      if (!point) break;
      point.on = false;
      pages = lay(scale);
    }
    const all = pointsOf(version);
    const seen = JobKeywords.find(textOf(version));
    const words = (version.found?.list || []).map(word => ({...word,have:word.have && (seen.has(word.name) || textOf(version).toLowerCase().includes(word.name.toLowerCase()))}));
    return {version,pages,paper:size,scale,words,covered:words.filter(word => word.have).length,total:words.length,
      hidden:all.filter(point => !point.on && !version.sections.some(section => section.kind === 'words' && section.points.includes(point))).length};
  }
  /** The file for one job, ready to store and send. */
  async function make(person, item) {
    const result = plan(person,item);
    const name = ResumeFile.name(person,item);
    const file = ResumeFile.writable(result.version) ? new File([ResumeFile.pdf(result.pages,{paper:result.paper,title:`${result.version.contact.name} – Resume`,author:result.version.contact.name})],`${name}.pdf`,{type:'application/pdf'}) :
      new File([await ResumeFile.docx(shown(result.version),{paper:result.paper})],`${name}.docx`,{type:ResumeFile.word});
    return {...result,file};
  }
  return {on,ready,reviewed,describes,build,plan,make,shown,textOf,dates,mark,newest,paper};
})();
