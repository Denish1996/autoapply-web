// The Jobs page: search and filters on top, the list on the left, one posting on the right.
// Searches made here belong to this page. Only Save this search changes the applicant's preferences.
const FEED_DEFAULT = {query:'',places:[],placeMode:'',days:0,verified:false,titleOnly:false,workplace:[],companies:[],emp:[],levels:[],cats:[],
  pay:0,payPer:'YEAR',min:0,noclear:false,oneClick:false,hideApplied:true,sort:'',everything:false};
const DAYS = [[0,'Any time'],[1,'Past 24 hours'],[3,'Past 3 days'],[7,'Past week'],[30,'Past month']];
const SORTS = [['relevance','Most relevant'],['newest','Newest first'],['title','Best title match'],['pay','Highest pay']];

/** Title overlap with the applicant's own roles. It is kept apart from keyword evidence. */
function roleMatcher(person) {
  const roles = [...(person.search.keywords || []),person.profile.currentTitle,...person.resumes.flatMap(r=>r.targetTitles)].filter(Boolean);
  const plan = JobSearch.compile([...new Set(roles)].join(', '));
  return job => {
    if (!plan.clauses.length) return null;
    const rank = JobSearch.evidence(job,plan,{titleOnly:true})?.rank || 0;
    return [0,0,45,65,80,90,100][rank];
  };
}
function ownRoles(person) {
  const titles = [person.profile.currentTitle,...person.resumes.flatMap(resume=>resume.targetTitles)].filter(Boolean);
  const seen = new Map(titles.map(title=>[JobSearch.clean(title),title.replace(/[,"|]+/g,' ').trim()]));
  return [...seen.values()].filter(Boolean).slice(0,4);
}
/** Roles to browse before anything is typed: saved searches, then the applicant's own titles. */
function browseTerms(person, f) {
  // A chosen field of work says what to look for. The applicant's own titles would only narrow it.
  if (f.everything || f.cats?.length) return [];
  return person.search.keywords.length ? person.search.keywords : ownRoles(person);
}
/** Where to look at first: the chosen places, else the city in the profile. */
const startPlaces = person => person.search.places?.length ? Places.clean(person.search.places) : Places.home(person.profile);

/** Checkbox rows inside a menu. */
const tickRows = (name, options, chosen, attribute = 'data-tick') => options.map(([id,label,hint]) => `<label class="mi"><input type="checkbox" ${attribute}="${name}" value="${esc(id)}" ${chosen.includes(id) ? 'checked' : ''}><span>${esc(label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`).join('');

/** The menu for choosing places. Used by the Jobs page, the preferences and Autopilot. */
const PlacePicker = (() => {
  function results(text, chosen, home) {
    const found = text ? Places.search(text) : [];
    if (!text) {
      for (const group of Places.groups(home).slice(0,home ? 1 : 3)) {
        found.push({id:group.code,label:group.name,hint:'Country'},...group.places.slice(0,home ? 7 : 2).map(place => ({id:place.id,label:place.label,hint:place.remote ? 'Remote' : ''})));
      }
    }
    const rows = found.filter(item => !chosen.includes(item.id));
    return rows.length ? rows.map(item => `<button type="button" class="mi" data-add-place="${esc(item.id)}">${item.hint === 'Remote' ? ICON.laptop : ICON.pin}<span>${esc(item.label)}</span><small>${esc(item.hint || '')}</small></button>`).join('') :
      `<p class="fine" style="padding:8px 10px">${text ? 'Already chosen, or no such place.' : ''}</p>`;
  }
  const tags = chosen => chosen.length ? `<div class="picked">${chosen.map(id => `<span class="tag">${esc(Places.label(id))}<button type="button" data-drop-place="${esc(id)}" aria-label="Remove ${esc(Places.label(id))}">${ICON.x}</button></span>`).join('')}</div>` : '';
  /** Opens beside the button. changed(places, byHand) runs after each choice. */
  function open(anchor, {places, home = '', changed, closed}) {
    let chosen = [...places], text = '';
    const inside = () => `<div id="placeTags">${tags(chosen)}</div>
      <button type="button" class="mi" data-locate>${ICON.target}<span>Use my location</span></button>
      <div class="pop-line"></div><div id="placeResults">${results(text,chosen,home)}</div>
      ${chosen.length ? '<div class="foot"><button type="button" class="link" data-clear-places>Clear location</button><button type="button" class="btn sm primary" data-close-pop>Done</button></div>' : ''}`;
    const paint = box => {
      $('#placeRest',box).innerHTML = inside();
      Pop.place();
    };
    const set = (next, box) => {
      chosen = Places.clean(next);
      text = $('#placeText',box).value = '';
      paint(box);
      $('#placeText',box).focus({preventScroll:true});
      changed(chosen,true);
    };
    Pop.open(anchor,`<div class="combo">${ICON.search}<input type="search" id="placeText" autocomplete="off" spellcheck="false" placeholder="Search a city or country" aria-label="Search a city or country" autofocus></div><div id="placeRest">${inside()}</div>`,{cls:'pill-pop',align:'left',label:'Location',closed,
      input:(event,box) => {
        if (event.target.id !== 'placeText') return;
        text = event.target.value.trim();
        $('#placeResults',box).innerHTML = results(text,chosen,home);
        Pop.place();
      },
      click:async (event,box) => {
        const add = event.target.closest('[data-add-place]'), drop = event.target.closest('[data-drop-place]');
        if (add) set([...chosen,add.dataset.addPlace],box);
        else if (drop) set(chosen.filter(id => id !== drop.dataset.dropPlace),box);
        else if (event.target.closest('[data-clear-places]')) set([],box);
        else if (event.target.closest('[data-close-pop]')) Pop.close(true);
        const locate = event.target.closest('[data-locate]');
        if (!locate) return;
        locate.disabled = true;
        locate.querySelector('span').textContent = 'Finding your country…';
        try {
          const code = await JobCountries.detect();
          if (box.isConnected) set([...chosen.filter(id => id !== code),code],box);
        } catch {
          if (box.isConnected) locate.querySelector('span').textContent = 'Not available. Search for it above.';
        }
      }});
    $('.pop #placeText')?.addEventListener('keydown',event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      $('.pop [data-add-place]')?.click();
    });
  }
  return {open};
})();

const Jobs = (() => {
  const phone = () => matchMedia('(max-width:820px)').matches;
  let ui = null;
  function load(person) {
    let saved = {};
    try { saved = JSON.parse(store.get(Desk.pref(`feed.${person.id}`)) || '{}'); } catch { /* Start fresh. */ }
    const feed = {...FEED_DEFAULT,...Object.fromEntries(Object.entries(saved).filter(([key]) => key in FEED_DEFAULT)),uid:person.id};
    // Searches saved before places could be combined held one country and one city.
    if (!Array.isArray(saved.places) && saved.countryMode) {
      const code = JobCountries.resolve(saved.country || '');
      feed.places = Places.clean(saved.where ? [code ? `${code}:~${saved.where}` : `~${saved.where}`] : code ? [code] : []);
      feed.placeMode = saved.countryMode === 'manual' ? 'own' : '';
    }
    for (const key of ['places','workplace','companies','emp','levels','cats']) if (!Array.isArray(feed[key])) feed[key] = feed[key] ? [feed[key]] : [];
    feed.places = Places.clean(feed.places);
    if (!feed.placeMode || feed.placeMode === 'device' && person.search.places?.length) feed.places = startPlaces(person);
    return feed;
  }
  const keep = () => store.set(Desk.pref(`feed.${S.userId}`),JSON.stringify(S.feed));
  const order = f => f.sort || (f.query ? 'relevance' : 'newest');
  const count = f => [f.workplace,f.companies].filter(list => list.length).length + [f.days,f.pay,f.min,f.verified,f.noclear,f.titleOnly,f.oneClick,!f.hideApplied].filter(Boolean).length;

  function pills(f) {
    const pill = (id, label, chosen) => `<button type="button" class="pill ${chosen ? 'on' : ''}" data-pill="${id}" aria-haspopup="dialog" aria-expanded="false">${label}${chosen ? ` (${chosen})` : ''}${ICON.down}</button>`;
    const more = count(f);
    const any = more || f.places.length || f.emp.length || f.levels.length || f.cats.length;
    return `${pill('places','Location',f.places.length)}${pill('emp','Job type',f.emp.length)}${pill('levels','Experience level',f.levels.length)}${pill('cats','Category',f.cats.length)}
      <button type="button" class="pill icon ${more ? 'on' : ''}" data-pill="more" title="More filters" aria-label="More filters" aria-haspopup="dialog" aria-expanded="false">${ICON.filter}${more ? `<span class="n">${more}</span>` : ''}</button>
      <button type="button" class="pill icon" data-pill="saved" title="Saved searches" aria-label="Saved searches" aria-haspopup="menu" aria-expanded="false">${ICON.bookmark}</button>
      <button type="button" class="pill icon" data-pill="add" title="Add a job by link" aria-label="Add a job by link">${ICON.plus}</button>
      ${any ? `<button type="button" class="pill icon" data-pill="clear" title="Clear all filters" aria-label="Clear all filters">${ICON.x}</button>` : ''}`;
  }
  const foot = (id, chosen) => `<div class="foot"><button type="button" class="link" data-clear="${id}" ${chosen ? '' : 'disabled'}>Clear</button><button type="button" class="btn sm primary" data-close-pop>Done</button></div>`;
  function morePanel(f) {
    const chips = (name, options, isOn) => `<div class="chips" style="padding:0 10px 6px">${options.map(([id,label]) => `<button type="button" class="kw-chip ${isOn(id) ? 'have' : ''}" data-set="${name}" data-value="${esc(id)}" aria-pressed="${isOn(id)}">${esc(label)}</button>`).join('')}</div>`;
    const toggle = (name, label) => `<label class="mi"><input type="checkbox" data-toggle="${name}" ${f[name] ? 'checked' : ''}><span>${label}</span></label>`;
    const active = count(f);
    return `<div class="pop-head">Posted</div>${chips('days',DAYS,id => f.days === id)}
      <div class="pop-head">Work arrangement</div>${chips('workplace',STYLES,id => f.workplace.includes(id))}
      <div class="pop-head">Minimum pay</div><div class="row" style="flex-wrap:nowrap;padding:0 10px 4px"><input type="number" id="payLeast" min="0" step="1" inputmode="numeric" aria-label="Minimum pay" placeholder="Any" value="${f.pay || ''}">
        <select id="payPer" aria-label="Pay period"><option value="YEAR" ${f.payPer !== 'HOUR' ? 'selected' : ''}>per year</option><option value="HOUR" ${f.payPer === 'HOUR' ? 'selected' : ''}>per hour</option></select></div>
      <p class="fine" style="padding:0 10px 6px">Shows only jobs that state their pay.</p>
      <div class="pop-head">Company</div><div style="padding:0 6px"><input type="search" id="companyText" placeholder="Search companies in these results" aria-label="Search companies"></div><div id="companyRows">${companyRows(f,'')}</div>
      <div class="pop-head">Title match</div>${chips('min',[[0,'Any'],[60,'60%+'],[70,'70%+'],[80,'80%+'],[90,'90%+']],id => f.min === id)}
      <div class="pop-line"></div>${toggle('oneClick','1-click jobs only')}${toggle('verified','Confirmed open only')}${toggle('titleOnly','Match words in titles only')}${toggle('noclear','Hide security-clearance jobs')}${toggle('hideApplied','Hide jobs I applied to')}
      <div class="foot"><button type="button" class="link" data-clear="more" ${active ? '' : 'disabled'}>Clear ${active ? plural(active,'filter') : 'filters'}</button><button type="button" class="btn sm primary" data-close-pop>Done</button></div>`;
  }
  function companyRows(f, text) {
    const key = JobSearch.clean(text);
    const all = S.feedData?.companies || [];
    const rows = all.filter(item => f.companies.includes(item.key) || !key || JobSearch.clean(item.name).includes(key)).sort((a,b) => Number(f.companies.includes(b.key)) - Number(f.companies.includes(a.key)) || b.n - a.n).slice(0,text ? 12 : 6);
    return tickRows('companies',rows.map(item => [item.key,item.name,String(item.n)]),f.companies) || '<p class="fine" style="padding:6px 10px">No companies yet.</p>';
  }
  const change = (next, {redraw = true} = {}) => {
    Object.assign(S.feed,next);
    // Other results start at the top again, with their first posting beside them.
    Object.assign(ui,{shown:60,pick:null,auto:0});
    if (phone()) window.scrollTo(0,0);
    else $('.jobs-list')?.scrollTo(0,0);
    keep();
    if (redraw) {
      drawPills();
      run();
    }
  };
  const drawPills = () => {
    // The open menu hangs on its pill, so that one stays in place and only its label moves on.
    const box = $('#pills');
    if (!Pop.opened()) box.innerHTML = pills(S.feed);
    else ui.stale = true;
  };
  function openPill(target) {
    const f = S.feed, id = target.dataset.pill;
    const closed = () => { if (ui.stale && $('#pills')) { ui.stale = false; $('#pills').innerHTML = pills(S.feed); } };
    const lists = {emp:EMP,levels:JobFacts.LEVELS,cats:JobFacts.CATEGORIES};
    if (id === 'clear') return change({places:[],placeMode:'own',emp:[],levels:[],cats:[],workplace:[],companies:[],days:0,pay:0,min:0,verified:false,noclear:false,titleOnly:false,oneClick:false,hideApplied:true});
    if (id === 'add') return addJobDialog();
    if (id === 'places') {
      const home = Places.read(startPlaces(S.user)[0] || '')?.code || Places.read(f.places[0] || '')?.code || '';
      return PlacePicker.open(target,{places:f.places,home,closed,changed:places => change({places,placeMode:'own'})});
    }
    if (id === 'saved') {
      const terms = S.user.search.keywords, now = f.query && !terms.some(term => JobSearch.clean(term) === JobSearch.clean(f.query));
      return Pop.open(target,`<div class="pop-head">Saved searches</div>${terms.map(term => `<button type="button" class="mi" data-term="${esc(term)}">${ICON.search}<span>${esc(term)}</span></button>`).join('') || '<p class="fine" style="padding:6px 10px">None yet. Search for a role, then save it here.</p>'}
        <div class="pop-line"></div>${now ? `<button type="button" class="mi" data-save-term>${ICON.plus}<span>Save “${esc(f.query)}”</span></button>` : ''}<button type="button" class="mi" data-tab="preferences">${ICON.preferences}<span>Job preferences</span></button>`,{role:'menu',click:event => {
        const term = event.target.closest('[data-term]')?.dataset.term;
        if (event.target.closest('[data-tab]')) Pop.close();
        if (term) {
          Pop.close();
          search(term);
        }
        if (event.target.closest('[data-save-term]')) {
          Pop.close();
          Desk.change(S.userId,person => { person.search.keywords = [...person.search.keywords,f.query].slice(-12); }).then(() => toast('Saved. Matches and Autopilot use it too.')).catch(fail);
        }
      }});
    }
    if (id === 'more') {
      let timer;
      return Pop.open(target,morePanel(f),{cls:'pill-pop more-pop',label:'More filters',still:true,closed,
        click:event => {
          const set = event.target.closest('[data-set]');
          if (set) {
            const {set:name,value} = set.dataset;
            change(name === 'workplace' ? {workplace:f.workplace.includes(value) ? f.workplace.filter(item => item !== value) : [...f.workplace,value]} : {[name]:Number(value)});
            Pop.redraw(morePanel(S.feed));
          }
          if (event.target.closest('[data-clear]')) {
            change({days:0,workplace:[],pay:0,companies:[],min:0,verified:false,noclear:false,titleOnly:false,oneClick:false,hideApplied:true});
            Pop.redraw(morePanel(S.feed));
          }
          if (event.target.closest('[data-close-pop]')) Pop.close(true);
        },
        change:event => {
          const {toggle,tick} = event.target.dataset;
          if (toggle) change({[toggle]:event.target.checked});
          if (tick === 'companies') change({companies:event.target.checked ? [...f.companies,event.target.value] : f.companies.filter(key => key !== event.target.value)});
          if (event.target.id === 'payPer') change({payPer:event.target.value});
        },
        input:event => {
          if (event.target.id === 'companyText') $('#companyRows').innerHTML = companyRows(S.feed,event.target.value);
          if (event.target.id === 'payLeast') {
            clearTimeout(timer);
            timer = setTimeout(() => change({pay:Math.max(0,Math.min(9999999,event.target.valueAsNumber || 0))}),500);
          }
        }});
    }
    const options = lists[id].map(([key,label]) => [key,label]);
    Pop.open(target,`${tickRows(id,options,f[id])}${foot(id,f[id].length)}`,{cls:'pill-pop',align:'left',closed,still:true,label:target.textContent.trim(),
      click:event => {
        if (event.target.closest('[data-close-pop]')) return Pop.close(true);
        if (!event.target.closest('[data-clear]')) return;
        change({[id]:[]});
        Pop.redraw(`${tickRows(id,options,[])}${foot(id,0)}`);
      },
      change:(event,box) => {
        change({[id]:[...box.querySelectorAll('input:checked')].map(item => item.value)});
        $('[data-clear]',box).disabled = !S.feed[id].length;
      }});
  }

  function row(job, i, saved) {
    const fit = Fits.of(job);
    const on = ui.pick === JobSearch.identity(job);
    const paid = job.pay ? `<b>${esc(JobFacts.payText(job.pay))}</b> · ` : '';
    const state = saved && !['saved'].includes(saved.state) ? `<span class="chip ${saved.state === 'submitted' ? 'good' : 'warn'}">${esc(saved.state === 'submitted' ? 'Applied' : DeviceQueue.work.has(saved.state) ? 'In progress' : 'Needs you')}</span>` : '';
    const match = fit ? `<span class="chip ${fit.percent >= 45 ? 'good' : ''}" title="Keywords of the posting that are on your résumé">${fit.have.length} of ${fit.list.length} keywords</span>` : job.score >= 65 ? `<span class="chip good" title="How close the title is to your own">${job.score}% title match</span>` : '';
    return `<article class="job-row ${on ? 'on' : ''}" data-row="${i}">${logoOf(job)}
      <div class="jr-main"><a class="jr-title" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" ${on ? 'aria-current="true"' : ''}>${esc(job.title)}</a><span>${esc(job.company)}</span>
        <span class="jr-sub">${esc(whereText(job))}</span>
        <span class="jr-sub">${paid}${esc(postedText(job))}${job.freshness.live ? ' · <span class="good">open</span>' : ''}</span>
        <div class="jr-tags">${state}${ApplicationKit.oneClick(job) ? '<span class="chip accent" title="AutoApply can fill in and send this application">1-click</span>' : ''}${match}</div></div>
      <button type="button" class="icon-btn ${saved ? 'on' : ''}" data-save aria-pressed="${!!saved}" title="${saved ? 'In your tracker' : 'Save for later'}" aria-label="${saved ? 'In your tracker' : `Save ${esc(job.title)}`}">${saved ? ICON.bookmarked : ICON.bookmark}</button></article>`;
  }
  /** Reads the search again and draws what it has so far. */
  function run() {
    if (S.tab !== 'jobs' || !$('#feedList')) return;
    const f = S.feed;
    const draw = S.redraw = () => {
      if (S.feed !== f || f.uid !== S.userId || S.tab !== 'jobs' || !$('#feedList')) return;
      const person = S.user;
      const query = f.query || browseTerms(person,f).join(', ');
      const by = order(f);
      const current = CareerIndex.results({...f,query,sort:by === 'newest' ? 'newest' : 'relevance',direct:f.oneClick && !Extension.connected()},person.search,draw);
      const plan = JobSearch.compile(query);
      const saved = new Map(person.jobs.map(job => [JobSearch.identity(job),job]));
      const skip = new Set(person.hidden);
      if (f.hideApplied) for (const job of person.jobs) if (job.state === 'submitted') {
        skip.add(JobSearch.identity(job));
        skip.add(JobSearch.jobShape(job));
      }
      const match = roleMatcher(person);
      const listed = current.rows.length ? CareerIndex.listed(current,plan).map(job => ({...job,score:match(job)})) : [];
      let rows = JobSearch.combine([],listed.filter(job => (!f.min || job.score >= f.min) && (!f.oneClick || ApplicationKit.oneClick(job))),by === 'title' ? '' : by === 'pay' ? 'relevance' : by,skip);
      if (by === 'pay') rows = rows.sort((a,b) => JobFacts.yearly(b.pay) - JobFacts.yearly(a.pay));
      const companies = new Map();
      for (const job of rows) {
        const key = JobSearch.clean(job.company);
        companies.set(key,{key,name:job.company,n:(companies.get(key)?.n || 0) + 1});
      }
      for (const key of f.companies) if (!companies.has(key)) companies.set(key,{key,name:key,n:0});
      const top = rows.filter(job => !job.freshness.changed && !saved.has(JobSearch.identity(job)) && (job.evidence?.rank >= 3 || job.score >= person.search.minScore)).slice(0,5);
      S.feedData = {rows,top,saved,companies:[...companies.values()],busy:current.busy || current.checking,more:current.more,note:CareerIndex.status(current,rows.length),reason:current.reason,failed:current.failed};
      paint();
      if (!current.busy && !current.checking) Autopilot.pick(rows);
    };
    draw();
  }
  function empty(f, d) {
    if (!navigator.onLine) return ['You’re offline','Reconnect to search. Your saved applications are in Tracker.',''];
    if (d.reason) return ['Search paused',d.note,''];
    if (d.failed) return ['Couldn’t load jobs','The public job index did not answer. Your saved applications are still in Tracker.','<button type="button" class="btn sm" data-expand-jobs>Try again</button>'];
    if (f.oneClick) return ['No 1-click jobs here yet','Try a broader title, more places or an earlier date.',`<button type="button" class="btn sm" data-empty="oneClick">Show all jobs</button>`];
    if (f.min || f.pay || f.levels.length || f.cats.length || f.workplace.length || f.emp.length) return ['Nothing matches all filters','Take one away, or search more employers.',`<button type="button" class="btn sm" data-empty="filters">Clear filters</button>`];
    return ['No jobs found','Try a different title or a wider location.',''];
  }
  function paint() {
    const d = S.feedData, f = S.feed;
    const shown = d.rows.slice(0,ui.shown);
    $('#found').innerHTML = `<b aria-live="polite">${d.rows.length ? `Found ${d.rows.length.toLocaleString()}${d.more ? '+' : ''} ${d.rows.length === 1 ? 'job' : 'jobs'}` : d.busy ? 'Searching…' : 'No jobs'}</b>`;
    $('#sortBy').innerHTML = `${SORTS.find(([id]) => id === order(f))?.[1] || 'Most relevant'}${ICON.down}`;
    const own = !f.query && !S.user.search.keywords.length ? ownRoles(S.user) : [];
    const from = f.query || f.cats.length ? '' : S.user.search.keywords.length && !f.everything ? `For your saved searches: <b>${esc(S.user.search.keywords.join(', '))}</b>.` : own.length && !f.everything ? `For <b>${esc(own.join(', '))}</b>.` : '';
    const wider = f.query || f.cats.length || !from && !f.everything ? '' : f.everything ? '<button type="button" class="link" data-wide="mine">Show jobs for me</button>' : '<button type="button" class="link" data-wide="all">Show all jobs</button>';
    const sends = d.top.length > 1 && d.top.every(job => ApplicationKit.oneClick(job)) && S.user.oneClick !== false;
    $('#listNote').innerHTML = [from || wider ? `<span>${from} ${wider}</span>` : '',d.note ? `<span role="status">${d.note}</span>` : '',
      d.top.length > 1 ? `<button type="button" class="btn sm soft" data-top>${sends ? `${ICON.pilot} Apply to top ${d.top.length}` : `Prepare top ${d.top.length}`}</button>` : ''].filter(Boolean).join('');
    $('#listNote').hidden = !$('#listNote').innerHTML;
    const [title,text,extra] = empty(f,d);
    const list = $('#feedList');
    const focused = document.activeElement?.closest?.('.job-row')?.dataset.row;
    paintMarkup(list,shown.length ? shown.map((job,i) => row(job,i,d.saved.get(JobSearch.identity(job)))).join('') :
      d.busy ? '<div class="sk-row"><div class="sk"></div><div><div class="sk w"></div><div class="sk s"></div><div class="sk"></div></div></div>'.repeat(7) :
      `<div class="empty"><div class="big">${ICON.search}</div><h2>${title}</h2><p>${text}</p>${extra}</div>`);
    if (focused && !list.contains(document.activeElement)) list.querySelector(`[data-row="${focused}"] a`)?.focus({preventScroll:true});
    const rest = d.rows.length - shown.length;
    $('#feedFoot').innerHTML = rest > 0 ? `<button type="button" class="btn sm" data-more-rows>Show ${Math.min(60,rest)} more</button>` : d.more && !d.busy && d.rows.length ? '<button type="button" class="btn sm" data-expand-jobs>Search more employers</button>' : '';
    if (!phone()) beside(d);
    if (d.rows.length) Fits.fill(d.rows,() => { clearTimeout(ui.soon); ui.soon = setTimeout(() => { if (S.tab === 'jobs' && $('#feedList') && !Pop.opened()) paint(); },400); });
  }
  /** The first row is shown on the right until the applicant picks one. */
  function beside(d) {
    const pane = $('#jobDetail'), first = d.rows[0];
    if (!ui.pick) {
      if (first) {
        choose(first);
        ui.auto = Date.now();
      } else if (!d.busy) JobView.clear(pane);
      return;
    }
    // More employers are read for a while, so another row can come out on top. The posting
    // follows until the applicant starts to read it.
    if (d.busy || !first || Date.now() - ui.auto > 40000) return;
    if (pane.scrollTop > 0 || pane.matches(':hover') || pane.contains(document.activeElement)) ui.auto = 0;
    else if (ui.pick !== JobSearch.identity(first)) choose(first);
  }
  /** Other rows of the same kind, the best title matches first. */
  const similar = (job, rows = () => S.feedData?.rows || []) => () => {
    const kinds = JobFacts.categories(job.title), id = JobSearch.identity(job), taken = new Set([JobSearch.clean(job.title) + job.company]);
    return rows().filter(other => {
      const key = JobSearch.clean(other.title) + other.company;
      if (JobSearch.identity(other) === id || taken.has(key) || !JobFacts.categories(other.title).some(kind => kinds.includes(kind))) return false;
      taken.add(key);
      return true;
    }).sort((a,b) => (b.score || 0) - (a.score || 0));
  };
  /** Shows one row on the right, or on top of the list on a phone. */
  function choose(job, {open = false} = {}) {
    const pane = $('#jobDetail');
    if (!pane) return;
    ui.pick = JobSearch.identity(job);
    if (open) ui.auto = 0;
    for (const item of document.querySelectorAll('.job-row')) item.classList.toggle('on',JobSearch.identity(S.feedData.rows[Number(item.dataset.row)] || {}) === ui.pick);
    if (open && phone()) {
      pane.classList.add('open');
      document.body.classList.add('locked');
    }
    JobView.show(pane,job,{similar:similar(job),back:true,host:'jobs',pick:other => choose(other,{open:true}),moved:what => {
      if (what === 'hide') {
        ui.pick = null;
        closeDetail();
      }
    }}).catch(fail);
  }
  function search(text) {
    const value = text.trim();
    if (/^https?:\/\//i.test(value)) {
      addJobDialog(value);
      $('#termIn').value = S.feed.query;
      return;
    }
    $('#termIn').value = value;
    change({query:value,everything:false,...(value ? {} : {sort:''})});
  }
  VIEWS.jobs = view => {
    if (S.feed?.uid !== S.userId) S.feed = load(S.user);
    const f = S.feed;
    ui = {shown:60,pick:null,auto:0,stale:false};
    S.feedData = null;
    view.className = 'page full';
    view.innerHTML = `<div class="jobs"><h1 class="sr">Jobs</h1><div class="jobs-bar">
        <form class="jobs-search" id="jobSearch" role="search" aria-label="Search jobs">${ICON.search}<input type="search" id="termIn" maxlength="300" autocomplete="off" enterkeyhint="search" placeholder="Search by title, skill or company" aria-label="Title, skill or company" value="${esc(f.query)}">
          <button type="button" class="icon-btn" id="termClear" aria-label="Clear the search">${ICON.x}</button></form>
        <div class="pills" id="pills">${pills(f)}</div></div>
      <div class="jobs-split"><section class="jobs-list" aria-label="Results"><div class="list-head"><span id="found"><b>Searching…</b></span><span class="spacer"></span>
          <button type="button" class="icon-btn" id="refreshJobs" title="Refresh" aria-label="Refresh jobs">${ICON.refresh}</button><button type="button" class="btn sm ghost" id="sortBy" aria-haspopup="menu" aria-expanded="false" aria-label="Sort"></button></div>
          <div class="list-note row" id="listNote" hidden></div><div id="feedList"></div><div class="list-foot" id="feedFoot"></div></section>
        <section class="jobs-detail" id="jobDetail" aria-label="Job details"></section></div></div>`;
    $('#jobSearch').onsubmit = event => {
      event.preventDefault();
      search($('#termIn').value);
      if (phone()) $('#termIn').blur();
    };
    $('#termClear').onclick = () => {
      search('');
      $('#termIn').focus();
    };
    $('#termIn').onchange = event => { if (event.target.value.trim() !== S.feed.query) search(event.target.value); };
    $('#pills').onclick = event => {
      const target = event.target.closest('[data-pill]');
      if (target) openPill(target);
    };
    $('#refreshJobs').onclick = () => {
      CareerIndex.refresh();
      run();
    };
    $('#sortBy').onclick = event => Pop.open(event.currentTarget,SORTS.map(([id,label]) => `<button type="button" class="mi" data-sort="${id}">${esc(label)}${order(f) === id ? `<small>${ICON.check}</small>` : ''}</button>`).join(''),{role:'menu',click:clicked => {
      const id = clicked.target.closest('[data-sort]')?.dataset.sort;
      if (!id) return;
      Pop.close();
      change({sort:id});
    }});
    view.addEventListener('click',event => {
      if (event.target.closest('[data-expand-jobs]')) CareerIndex.more();
      if (event.target.closest('[data-more-rows]')) {
        ui.shown += 60;
        paint();
      }
      const wide = event.target.closest('[data-wide]');
      if (wide) change({everything:wide.dataset.wide === 'all'});
      if (event.target.closest('[data-top]')) applyTop(S.feedData.top,S.userId).catch(fail);
      const clear = event.target.closest('[data-empty]')?.dataset.empty;
      if (clear === 'oneClick') change({oneClick:false});
      if (clear === 'filters') change({workplace:[],emp:[],levels:[],cats:[],companies:[],pay:0,min:0,days:0,verified:false,titleOnly:false,noclear:false});
    });
    $('#feedList').onclick = event => {
      const at = event.target.closest('[data-row]');
      const job = at && S.feedData.rows[Number(at.dataset.row)];
      if (!job) return;
      if (event.target.closest('[data-save]')) return toggleSaved(job).catch(fail);
      // Ctrl, Shift or middle click still opens the original posting in a tab.
      if (event.target.closest('a') && (event.ctrlKey || event.metaKey || event.shiftKey || event.button)) return;
      event.preventDefault();
      choose(job,{open:true});
    };
    S.onChange = () => {
      S.redraw?.();
      JobView.refresh($('#jobDetail'),true);
    };
    run();
    locate(f);
  };
  /** Nobody said where to look yet: the device's country is the start. Asked once. */
  async function locate(f) {
    if (f.places.length || f.placeMode || store.get(Desk.pref('located'))) return;
    store.set(Desk.pref('located'),'yes');
    try {
      const code = await JobCountries.detect();
      if (S.feed === f && !f.places.length && !f.placeMode && S.tab === 'jobs') change({places:[code],placeMode:'device'});
    } catch { /* Everywhere, until a place is chosen. */ }
  }
  return {similar,startWith:query => {
    S.feed = {...load(S.user),query,everything:false};
    keep();
    visit('jobs');
  },company:name => {
    const key = JobSearch.clean(name);
    if (S.tab !== 'jobs') {
      S.feed = {...load(S.user),query:`"${name.replace(/"/g,'')}"`,companies:[]};
      keep();
      return visit('jobs');
    }
    closeDetail();
    change({companies:[key]});
  }};
})();
/** On a phone a posting lies over the list. This puts it away. */
function closeDetail() {
  $('.jobs-detail.open')?.classList.remove('open');
  document.body.classList.remove('locked');
}
function addJobDialog(initial = '', saveOnly = false) {
  const owner = S.userId;
  const box = dialog(`<h2 id="modalTitle">Add a job by link</h2><div class="body"><p>Paste the public posting, not a private invitation or verification link.</p></div>
    <form id="linkForm"><label class="f"><span>Job posting address</span><input type="url" required maxlength="2048" id="postingLink" value="${esc(initial)}" placeholder="https://careers.example.com/jobs/…" autofocus></label>
      <div class="form" style="margin-top:14px"><label class="f" style="margin:0"><span>Job title (optional)</span><input id="postingTitle" maxlength="210"></label><label class="f" style="margin:0"><span>Company (optional)</span><input id="postingEmployer" maxlength="140"></label></div>
      <div class="row foot"><button type="button" class="btn ghost" data-close-modal>Cancel</button>${saveOnly ? '' : '<button type="submit" class="btn" value="save">Save for later</button>'}<button type="submit" class="btn primary" value="${saveOnly ? 'save' : 'go'}" id="addPosting">${saveOnly ? 'Add to tracker' : 'Prepare'}</button></div></form>`);
  const field = $('#postingLink',box);
  const relabel = () => { if (!saveOnly) $('#addPosting',box).textContent = ApplicationKit.oneClick({url:field.value}) ? 'Apply now' : 'Prepare'; };
  field.oninput = () => {
    field.setCustomValidity('');
    relabel();
  };
  relabel();
  $('#linkForm',box).onsubmit = async event => {
    event.preventDefault();
    if (!ApplicationKit.safeLink(field.value)) {
      field.setCustomValidity('Use a public HTTPS job posting link.');
      return field.reportValidity();
    }
    const later = event.submitter?.value === 'save';
    const job = {url:field.value,title:$('#postingTitle',box).value,company:$('#postingEmployer',box).value};
    box.shut();
    try {
      if (later) {
        await DeviceQueue.save(job);
        return toast('Saved. Find it in Tracker.');
      }
      const auto = ApplicationKit.oneClick(job) && await oneClickOn(owner,[job]);
      const id = await DeviceQueue.add([job],{auto});
      if (owner !== S.userId) return;
      if (auto) S.awaiting = id;
      else if (id) openJob(id);
    } catch (error) { fail(error); }
  };
}
actions.add = () => addJobDialog();
