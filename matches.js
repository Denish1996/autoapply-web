// For you: one job at a time, picked and put in order from the applicant's own preferences,
// titles, places and earlier thumbs. Everything is worked out on this device.
const Matches = (() => {
  const LISTS = [['all','For you'],['click','1-click jobs'],['new','New in the last 3 days'],['remote','Remote jobs']];
  /** The search that stands for what the applicant wants. Autopilot uses the same one. */
  function feed(person) {
    const wants = person.search;
    const roles = wants.keywords.length ? wants.keywords : ownRoles(person);
    return {...FEED_DEFAULT,uid:person.id,query:roles.join(', '),places:startPlaces(person),emp:wants.types || [],levels:wants.levels || [],
      cats:roles.length ? [] : wants.categories || [],workplace:wants.workplace || [],pay:wants.minPay || 0,payPer:wants.payPer || 'YEAR',days:30,sort:'relevance'};
  }
  const words = text => new Set(JobSearch.normalized(text).split(' ').filter(word => word.length > 2));
  const close = (one, two) => {
    const a = words(one), b = words(two);
    const shared = [...a].filter(word => b.has(word)).length;
    return a.size && b.size ? shared / Math.min(a.size,b.size) : 0;
  };
  function seen() {
    try { return new Set(JSON.parse(store.get(Desk.pref('seen')) || '[]')); } catch { return new Set(); }
  }
  const saw = id => {
    const all = seen();
    if (all.has(id)) return;
    store.set(Desk.pref('seen'),JSON.stringify([...all,id].slice(-600)));
  };
  /** Puts postings in order. Each one gets a rank and the reasons that can be shown. */
  function rank(rows, person, {fresh = false} = {}) {
    const title = roleMatcher(person), levels = ownLevels(person), before = fresh ? seen() : new Set();
    const {up = [],down = []} = person.taste || {};
    const no = new Set(down.map(item => item.id)), taken = new Set(person.jobs.filter(job => job.state !== 'saved').map(job => JobSearch.identity(job)));
    const hidden = new Set(person.hidden);
    const out = [];
    for (const job of rows) {
      const id = JobSearch.identity(job);
      if (no.has(id) || taken.has(id) || hidden.has(id)) continue;
      const score = title(job), at = JobFacts.levels(job.title), days = (Date.now() - (job.freshness?.time || 0)) / 86400000;
      const known = Fits.text(job), fit = known ? Fits.of(job) : null;
      let points = score ?? 55;
      if (levels.length) points += at.some(key => levels.includes(key)) ? 8 : -14;
      points += days < 3 ? 7 : days < 8 ? 3 : 0;
      points += (ApplicationKit.oneClick(job) ? 4 : 0) + (job.freshness?.live ? 3 : 0) + (job.pay ? 2 : 0) - (before.has(id) ? 12 : 0);
      if (fit) points += (fit.percent - 40) / 5;
      if (known) points += JobFacts.values(known,person.values).length * 2;
      if (up.some(item => close(item.title,job.title) > .6)) points += 7;
      if (down.some(item => close(item.title,job.title) > .8)) points -= 16;
      if (down.filter(item => JobSearch.clean(item.company) === JobSearch.clean(job.company)).length > 1) points -= 12;
      out.push({...job,score,points});
    }
    out.sort((a,b) => b.points - a.points || (b.freshness?.time || 0) - (a.freshness?.time || 0));
    // One employer with fifty openings does not get the first fifty places.
    const count = new Map();
    for (const job of out) {
      const key = JobSearch.clean(job.company), n = count.get(key) || 0;
      count.set(key,n + 1);
      job.points -= n * 4;
    }
    return out.sort((a,b) => b.points - a.points);
  }
  /** Why a job is here, in a few words that can be checked against the profile. */
  function reasons(job, person) {
    const list = [];
    const hit = JobSearch.evidence(job,JobSearch.compile([...person.search.keywords,...ownRoles(person)].join(', ')),{titleOnly:true});
    if (hit) list.push(`Matches “${hit.term}”`);
    const mine = ownLevels(person), at = JobFacts.levels(job.title).find(key => mine.includes(key));
    if (at) list.push(JobFacts.levelName(at));
    const place = startPlaces(person).find(id => Places.match(job,Places.compile([id])));
    if (place) list.push(Places.label(place));
    const fit = Fits.of(job);
    if (fit && fit.percent >= 40) list.push(`${fit.have.length} of ${fit.list.length} keywords`);
    list.push(...JobFacts.values(Fits.text(job),person.values).slice(0,2).map(key => JobFacts.valueName(key)));
    return list.slice(0,5);
  }
  /** Whether a posting from any search is something the applicant asked for. */
  function wanted(job, person) {
    const f = feed(person);
    return Places.match(job,Places.compile(f.places)) && JobSearch.allowed(job,{emp:job.employment ? f.emp : [],workplace:f.workplace,skip:person.search.skipCompanies,exclude:person.search.titleExclude}) &&
      JobFacts.fits(job,{levels:f.levels,cats:f.cats,pay:job.pay ? f.pay : 0,payPer:f.payPer});
  }
  /** Reads the applicant's own search. draw runs again whenever more is known. */
  function read(draw, list = 'all') {
    const person = S.user, f = feed(person);
    if (list === 'new') f.days = 3;
    if (list === 'remote') f.workplace = ['remote'];
    if (LISTS.every(([id]) => id !== list)) f.query = list;
    const current = CareerIndex.results({...f,direct:list === 'click' && !Extension.connected()},person.search,draw);
    const listed = current.rows.length ? CareerIndex.listed(current,JobSearch.compile(f.query)) : [];
    const rows = rank(JobSearch.combine([],list === 'click' ? listed.filter(job => ApplicationKit.oneClick(job)) : listed,'relevance'),person,{fresh:true});
    return {rows,busy:current.busy || current.checking,more:current.more,note:CareerIndex.status(current,rows.length),reason:current.reason,feed:f};
  }
  VIEWS.matches = view => {
    // trail: the jobs shown so far. Next takes the best one that is not on it, so the order may still
    // improve while more postings are read.
    const state = S.match = {list:'all',id:'',trail:[],rows:[],...(S.match?.uid === S.userId ? {list:S.match.list} : {}),uid:S.userId};
    view.className = 'page';
    view.innerHTML = `<div class="match-bar"><div class="pill-box"><button type="button" class="btn ghost" id="matchList" aria-haspopup="menu" aria-expanded="false" style="padding-left:0;color:var(--ink)"><h1 id="matchName"></h1>${ICON.down}</button></div>
        <span class="fine" id="matchCount" role="status"></span><button type="button" class="btn" id="matchPrev">${ICON.prev}<span class="wide-only">Previous</span></button><button type="button" class="btn" id="matchNext"><span>Next</span>${ICON.next}</button></div>
      <div class="match-card" id="matchJob"></div>`;
    const root = $('#matchJob');
    const lists = () => [...LISTS,...S.user.search.keywords.map(term => [term,term])];
    const idOf = job => JobSearch.identity(job);
    const ahead = () => state.rows.filter(job => !state.trail.some(item => idOf(item) === idOf(job)));
    function go(job) {
      state.id = idOf(job);
      if (!state.trail.some(item => idOf(item) === state.id)) state.trail.push(job);
      saw(state.id);
      JobView.show(root,job,{why:reasons(job,S.user),similar:Jobs.similar(job,() => state.rows),host:'matches',pick:go,
        moved:what => {
          if (!what) return Fits.of(job) && JobView.refresh(root);
          if (['down','hide','apply','done'].includes(what)) setTimeout(() => { if (state.id === idOf(job) && !S.drawer) step(1); },500);
        }}).catch(fail);
      paint();
      window.scrollTo(0,0);
    }
    function step(by) {
      const now = state.trail.findIndex(job => idOf(job) === state.id);
      const next = state.trail[now + by] || (by > 0 ? ahead()[0] : null);
      if (next) return go(next);
      if (by > 0 && state.more) CareerIndex.more();
      else if (by > 0) toast('That was the last one for now. Change your job preferences to see more.');
    }
    function paint() {
      const now = state.trail.findIndex(job => idOf(job) === state.id), left = ahead().length;
      $('#matchName').textContent = lists().find(([id]) => id === state.list)?.[1] || state.list;
      $('#matchCount').textContent = state.id ? left ? `${left}${state.more ? '+' : ''} more` : state.busy ? 'Looking for more…' : 'No more for now' : '';
      $('#matchPrev').disabled = now <= 0;
      $('#matchNext').disabled = !state.id;
    }
    const draw = S.redraw = () => {
      if (S.tab !== 'matches' || S.match !== state || !view.isConnected) return;
      Object.assign(state,read(draw,state.list));
      if (state.rows.length && !state.id) {
        // Home can ask for one job to be shown first.
        const first = state.rows.find(job => idOf(job) === S.firstMatch);
        S.firstMatch = '';
        go(first || state.rows[0]);
      }
      else if (!state.rows.length && !state.id) {
        root.innerHTML = state.busy ? `<div class="jobview"><div class="skeleton" role="status" aria-label="Finding jobs for you"><div class="sk b" style="width:46px;height:46px"></div><div class="sk w" style="height:24px"></div><div class="sk s"></div><div class="sk b"></div>${'<div class="sk"></div>'.repeat(6)}</div></div>` : nothing(state);
      }
      paint();
      if (state.rows.length) Fits.fill(state.rows);
      if (!state.busy) Autopilot.pick(state.rows);
    };
    $('#matchPrev').onclick = () => step(-1);
    $('#matchNext').onclick = () => step(1);
    $('#matchList').onclick = event => Pop.open(event.currentTarget,lists().map(([id,label],i) => `${i === LISTS.length ? '<div class="pop-head">Saved searches</div>' : ''}<button type="button" class="mi" data-list="${esc(id)}">${esc(label)}${id === state.list ? `<small>${ICON.check}</small>` : ''}</button>`).join('') +
      `<div class="pop-line"></div><button type="button" class="mi" data-tab="preferences">${ICON.preferences}<span>Change what I’m looking for</span></button>`,{role:'menu',align:'left',click:clicked => {
      if (clicked.target.closest('[data-tab]')) Pop.close();
      const id = clicked.target.closest('[data-list]')?.dataset.list;
      if (!id) return;
      Pop.close();
      Object.assign(state,{list:id,id:'',trail:[],rows:[]});
      draw();
    }});
    view.addEventListener('click',event => { if (event.target.closest('[data-expand-jobs]')) CareerIndex.more(); });
    S.onChange = () => {
      draw();
      JobView.refresh(root,true);
    };
    draw();
  };
  document.addEventListener('keydown',event => {
    if (S.tab !== 'matches' || !['ArrowLeft','ArrowRight'].includes(event.key) || event.target.matches?.('input,textarea,select') || S.drawer || $('#modal').childElementCount || Pop.opened()) return;
    $(event.key === 'ArrowLeft' ? '#matchPrev' : '#matchNext')?.click();
  });
  const nothing = state => !navigator.onLine ? `<div class="empty"><div class="big">${ICON.matches}</div><h2>You’re offline</h2><p>Your matches come back when you reconnect.</p></div>` :
    state.reason ? `<div class="empty"><div class="big">${ICON.matches}</div><p>${state.note}</p></div>` :
    `<div class="empty"><div class="big">${ICON.matches}</div><h2>${state.feed.query || state.feed.cats.length ? 'No matches right now' : 'Tell us what you’re looking for'}</h2>
      <p>${state.feed.query || state.feed.cats.length ? 'Add more places, levels or roles to see more.' : 'Add your résumé or choose the roles you want. Then jobs appear here, best ones first.'}</p>
      <div class="row" style="justify-content:center">${tabButton('preferences','Job preferences','primary')}${tabButton('jobs','Browse all jobs')}</div>${state.note ? `<p class="fine">${state.note}</p>` : ''}</div>`;
  return {feed,rank,read,reasons,wanted};
})();
