// Every job the applicant saved, prepared or applied to, as a board or a list.
const STAGES = [["applied", "Applied"], ["viewed", "Viewed"], ["replied", "Replied"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["rejected", "Rejected"], ["ghosted", "No reply"]];
const stageSelect = (j) => `<select data-stage-for="${esc(j.id)}" aria-label="Stage of ${esc(j.title)}">${STAGES.map(([k, l]) => `<option value="${k}" ${(j.stage ?? "applied") === k ? "selected" : ""}>${l}</option>`).join("")}</select>`;
const STATE = {
  saved:'Saved', queued:'In line', preparing:'Preparing', ready:'Ready to apply', details:'Needs an answer', tailored:'Check résumé',
  review:'Review & send', approved:'Approved', sending:'Sending', opened:'In progress', signin:'Employer sign-in',
  verify:'Verification', check:'Check receipt', submitted:'Applied', closed:'Posting closed', skipped:'Skipped'
};
const statusChip = state => `<span class="chip ${state === 'submitted' ? 'good' : ['verify','check','details','signin'].includes(state) ? 'warn' : ['review','tailored','ready','opened'].includes(state) ? 'accent' : ''}">${esc(STATE[state])}</span>`;
/** The step that waits for the applicant, as a button says it. */
function nextStep(job) {
  if (job.state === 'details' && job.needs?.length) return job.needs.some(need => need.id === '$history') ? 'Check work history' : job.needs.length === 1 ? 'Answer 1 question' : `Answer ${job.needs.length} questions`;
  if (job.capped) return 'Waiting for tomorrow';
  return {tailored:'Check résumé',ready:'Apply',signin:'Sign in',opened:'Did you submit?',review:'Review and send',verify:'Verify now',check:'Check status',details:'Add details'}[job.state] || 'Details';
}
/** Prepared jobs that one press would send. */
const canApplyNow = item => item.state === 'ready' && !item.refused && ApplicationKit.oneClick(item);
const quietDays = item => item.state === 'submitted' && (item.stage || 'applied') === 'applied' && item.submittedAt
  ? Math.floor((Date.now() - item.submittedAt) / 86400000) : 0;

const Tracker = (() => {
  const LANES = [['saved','Saved'],['doing','In progress'],['applied','Applied'],['interviewing','Interviewing'],['offer','Offer'],['rejected','Rejected']];
  const EMPTY = {saved:'Press the bookmark on a job to keep it here.',doing:'Jobs being prepared or waiting for you.',applied:'Applications you sent.',interviewing:'Drag an application here when they call.',offer:'Good luck!',rejected:'It happens. Keep going.'};
  const away = job => !!job.archived || ['closed','skipped'].includes(job.state);
  const laneOf = job => job.state === 'saved' ? 'saved' : job.state === 'submitted' ? ['interviewing','offer','rejected'].includes(job.stage) ? job.stage : 'applied' : 'doing';
  const when = job => job.submittedAt || job.savedAt || job.preparedAt || job.updated;
  const options = () => {
    try { return {view:'board',hidden:[],sort:'new',...JSON.parse(store.get(Desk.pref('board')) || '{}')}; } catch { return {view:'board',hidden:[],sort:'new'}; }
  };
  const keep = next => store.set(Desk.pref('board'),JSON.stringify({...options(),...next}));
  function rows() {
    const {tab,text} = S.track;
    const words = JobSearch.clean(text).split(' ').filter(Boolean);
    const {sort} = options();
    return S.user.jobs.filter(job => away(job) === (tab === 'archived') && words.every(word => JobSearch.clean(`${job.title} ${job.company} ${job.location} ${job.notes || ''}`).includes(word)))
      .sort((a,b) => Number(!!b.liked) - Number(!!a.liked) || (sort === 'company' ? a.company.localeCompare(b.company) : when(b) - when(a)));
  }
  function note(job) {
    if (job.state === 'submitted') {
      const quiet = quietDays(job);
      return quiet >= 14 ? `<span class="chip warn">No reply for ${quiet} days</span>` : ['viewed','replied','ghosted'].includes(job.stage) ? `<span class="chip accent">${Object.fromEntries(STAGES)[job.stage]}</span>` : '';
    }
    if (job.state === 'saved') return job.cv && !job.cv.off ? `<span class="chip accent">${job.cv.ok ? 'Résumé ready' : 'Résumé to check'}</span>` : '';
    return `<span class="chip ${DeviceQueue.waiting.has(job.state) ? 'warn' : ''}">${esc(Extension.status(job.id) || (DeviceQueue.waiting.has(job.state) ? nextStep(job) : STATE[job.state]))}</span>`;
  }
  const card = job => `<article class="tcard" data-card="${esc(job.id)}" draggable="true"><div class="top">${logoOf(job,'sm')}<span>${esc(job.company)}</span>
      <button type="button" class="icon-btn" data-card-menu aria-label="More" aria-haspopup="menu">${ICON.more}</button></div>
    <button type="button" class="name" data-open>${esc(job.title)}</button><small>${esc(whereText({...job,location:job.location.split(/[;·]/)[0].trim()},50))}</small>
    <small>${job.state === 'submitted' ? `Applied ${esc(displayDate(job.submittedAt))}` : `Added ${esc(displayDate(when(job)))}`}</small>${note(job)}
    <button type="button" class="icon-btn like ${job.liked ? 'on' : ''}" data-like aria-pressed="${!!job.liked}" aria-label="Favourite">${job.liked ? ICON.hearted : ICON.heart}</button></article>`;
  function board(list) {
    const {hidden} = options();
    const lanes = LANES.filter(([id]) => !hidden.includes(id));
    return `<div class="board" role="list">${lanes.map(([id,name]) => {
      const own = list.filter(job => laneOf(job) === id);
      return `<section class="lane" data-lane="${id}" role="listitem" aria-label="${name}"><div class="lane-head">${name}<span>${own.length}</span><button type="button" class="icon-btn" data-hide-lane="${id}" title="Hide this column" aria-label="Hide ${name}">${ICON.eyeOff}</button></div>
        <div class="lane-in">${own.slice(0,S.track.shown).map(card).join('') || `<div class="lane-none">${EMPTY[id]}</div>`}${own.length > S.track.shown ? `<button type="button" class="btn sm" data-more-cards>Show ${Math.min(40,own.length - S.track.shown)} more</button>` : ''}</div></section>`;
    }).join('')}</div>`;
  }
  const table = list => `<div class="card table-card"><table class="table"><thead><tr><th>Role</th><th>Status</th><th class="hide-sm">Location</th><th class="hide-sm">Date</th><th><span class="sr">More</span></th></tr></thead><tbody>
    ${list.slice(0,S.track.shown * 2).map(job => `<tr data-card="${esc(job.id)}"><td><div class="co">${logoOf(job,'sm')}<div><button type="button" class="link" style="color:var(--ink)" data-open>${esc(job.title)}</button><br><small class="muted">${esc(job.company)}</small></div></div></td>
      <td>${job.state === 'submitted' ? stageSelect(job) : `${statusChip(job.state)}`}</td><td class="hide-sm muted">${esc(job.location.slice(0,40))}</td><td class="hide-sm muted">${esc(displayDate(when(job)))}</td>
      <td><button type="button" class="icon-btn" data-card-menu aria-label="More" aria-haspopup="menu">${ICON.more}</button></td></tr>`).join('')}</tbody></table></div>${list.length > S.track.shown * 2 ? '<div class="list-foot"><button type="button" class="btn sm" data-more-cards>Show more</button></div>' : ''}`;
  /** Puts a card in another column. Moving it past Saved never sends anything. */
  async function move(id, lane) {
    const job = byId(id);
    if (!job || laneOf(job) === lane && !away(job)) return;
    if (['approved','sending'].includes(job.state)) return toast('This one is being sent right now.',true);
    if (lane === 'saved') {
      if (job.state === 'submitted') {
        if (job.receipt) return toast('AutoApply sent this one, so it stays under Applied.',true);
        return DeviceQueue.edit(id,item => { Object.assign(item,{state:'saved',submittedAt:null,stage:null,archived:false,note:''}); });
      }
      await Extension.stop(job);
      return DeviceQueue.edit(id,(item,person) => {
        Object.assign(item,{state:'saved',archived:false,approval:null,spec:null,parked:null,note:''});
        person.batch = person.batch.filter(key => key !== id);
      });
    }
    if (lane === 'doing') return job.state === 'saved' ? pickJob(job,'queue',S.userId) : toast('Applications you sent can’t go back to In progress.',true);
    if (job.state !== 'submitted') {
      if (!await modal({title:'Did you apply?',body:`<p><b>${esc(job.title)}</b> at ${esc(job.company)} is recorded as applied. Nothing is sent.</p>`,ok:'Yes, I applied'})) return;
      await DeviceQueue.edit(id,item => { Object.assign(item,{state:'submitted',submittedAt:Date.now(),approval:null,spec:null,parked:null,archived:false,note:'Confirmed by you.'}); });
    }
    await DeviceQueue.edit(id,item => { if (item.state === 'submitted') Object.assign(item,{stage:lane,archived:false}); });
    if (lane === 'offer') toast('Congratulations!');
  }
  function menu(anchor, id) {
    const job = byId(id);
    if (!job) return;
    const now = laneOf(job);
    Pop.open(anchor,`<button type="button" class="mi" data-what="open">${ICON.eye}<span>Open</span></button><div class="pop-head">Move to</div>
      ${LANES.filter(([lane]) => lane !== now || away(job)).map(([lane,name]) => `<button type="button" class="mi" data-lane-to="${lane}">${ICON.right}<span>${name}</span></button>`).join('')}<div class="pop-line"></div>
      <button type="button" class="mi" data-what="archive">${ICON.archive}<span>${job.archived ? 'Take out of archive' : 'Archive'}</span></button><button type="button" class="mi bad" data-what="remove">${ICON.trash}<span>Remove</span></button>`,{role:'menu',click:event => {
      const what = event.target.closest('[data-what]')?.dataset.what, lane = event.target.closest('[data-lane-to]')?.dataset.laneTo;
      if (!what && !lane) return;
      Pop.close();
      if (lane) return move(id,lane).catch(fail);
      if (what === 'open') return openJob(id);
      Promise.resolve(actions[what](id)).catch(fail);
    }});
  }
  function insights() {
    const sent = S.user.jobs.filter(job => job.state === 'submitted');
    const by = stage => sent.filter(job => (job.stage || 'applied') === stage).length;
    const heard = sent.filter(job => ['viewed','replied','interviewing','offer','rejected'].includes(job.stage)).length;
    const week = 7 * 86400000, start = Date.now() - 8 * week;
    const weeks = Array.from({length:8},(_,i) => sent.filter(job => job.submittedAt >= start + i * week && job.submittedAt < start + (i + 1) * week).length);
    const most = Math.max(1,...weeks), share = value => sent.length ? `${Math.round(value / sent.length * 100)}%` : '–';
    dialog(`<h2 id="modalTitle">Insights</h2><div class="stats" style="margin-top:16px">${[[sent.length,'Applications sent'],[share(heard),'Heard back'],[share(by('interviewing') + by('offer')),'Reached an interview'],[by('offer'),'Offers']].map(([value,label]) => `<div class="stat"><b>${value}</b><small>${label}</small></div>`).join('')}</div>
      <h3 style="margin:22px 0 10px">Sent per week</h3><div role="img" aria-label="Applications sent in each of the last 8 weeks: ${weeks.join(', ')}" style="display:grid;grid-template-columns:repeat(8,1fr);gap:8px;align-items:end;height:130px">${weeks.map(value => `<div style="display:grid;align-content:end;height:100%;text-align:center"><small>${value || ''}</small><i style="display:block;height:${Math.max(3,value / most * 96)}px;border-radius:6px 6px 0 0;background:var(--${value ? 'bright' : 'line'})"></i></div>`).join('')}</div>
      <p class="fine" style="margin-top:10px">Oldest week on the left. Move cards on the board to keep this right.</p>`,{cls:'wide'});
  }
  /** An application made somewhere else. */
  function addApplication() {
    const owner = S.userId, today = new Date().toISOString().slice(0,10);
    const box = dialog(`<h2 id="modalTitle">Add an application</h2><form><div class="form" style="margin-top:14px"><label class="f"><span>Job title</span><input name="title" required maxlength="210" autofocus></label><label class="f"><span>Company</span><input name="company" required maxlength="140"></label>
        <label class="f"><span>Location (optional)</span><input name="location" maxlength="160"></label><label class="f"><span>Status</span><select name="lane"><option value="saved">Saved</option>${STAGES.map(([id,name]) => `<option value="${id}" ${id === 'applied' ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
        <label class="f"><span>Applied on</span><input type="date" name="day" value="${today}" max="${today}"></label></div>
        <label class="f"><span>Link to the posting (optional)</span><input type="url" name="url" maxlength="2048" placeholder="https://"></label>
      <div class="row foot"><button type="button" class="btn ghost" data-close-modal>Cancel</button><button class="btn primary">Add</button></div></form>`,{cls:'wide'});
    $('form',box).onsubmit = async event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.target));
      // Without a link, the address leads to a search for that job.
      const url = values.url.trim() || `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(`${values.title} ${values.company}`)}`;
      if (!ApplicationKit.safeLink(url)) return toast('Use a public HTTPS link, or leave it empty.',true);
      try {
        const id = await DeviceQueue.save({url,title:values.title,company:values.company,location:values.location});
        if (owner !== S.userId) return;
        if (values.lane !== 'saved') await DeviceQueue.edit(id,job => {
          if (job.receipt) return;
          Object.assign(job,{state:'submitted',submittedAt:new Date(`${values.day || today}T12:00`).getTime(),stage:values.lane,note:'Added by you.'});
        });
        box.shut();
        toast('Added.');
      } catch (error) { fail(error); }
    };
  }
  VIEWS.tracker = view => {
    S.track = {tab:'active',text:'',shown:40,...(S.track?.uid === S.userId ? {tab:S.track.tab} : {}),uid:S.userId};
    view.className = 'page board-page';
    view.innerHTML = `<div class="page-head"><h1>Job tracker</h1><button type="button" class="btn primary" id="addApplication">${ICON.plus} Add application</button></div>
      <div class="tabs" role="tablist" id="trackTabs"></div>
      <div class="track-bar"><div class="search">${ICON.search}<input type="search" id="trackText" placeholder="Role or company" aria-label="Search your applications"></div><span class="spacer"></span>
        <button type="button" class="btn sm" id="trackInsights">${ICON.chart} Insights</button><div class="seg" role="group" aria-label="View"><button type="button" data-view="board">${ICON.board} Board</button><button type="button" data-view="list">${ICON.list} List</button></div>
        <button type="button" class="btn sm" id="trackOptions" aria-haspopup="menu" aria-expanded="false">${ICON.sliders} Options</button></div><div id="trackRows"></div>`;
    const draw = () => {
      if (S.tab !== 'tracker' || !view.isConnected) return;
      const all = S.user.jobs, archived = all.filter(away).length;
      paintMarkup($('#trackTabs'),[['active','Active',all.length - archived],['archived','Archived',archived]].map(([id,name,n]) => `<button type="button" role="tab" data-track-tab="${id}" aria-selected="${S.track.tab === id}" class="${S.track.tab === id ? 'on' : ''}">${name} (${n})</button>`).join(''));
      const list = rows(), mode = options().view;
      view.querySelectorAll('[data-view]').forEach(item => item.classList.toggle('on',item.dataset.view === mode));
      const none = `<div class="card empty"><div class="big">${ICON.bookmark}</div><h2>${S.track.text ? 'Nothing matches' : S.track.tab === 'archived' ? 'Nothing is archived' : 'No jobs here yet'}</h2><p>${S.track.text ? 'Try another word.' : S.track.tab === 'archived' ? 'Closed postings and jobs you archive are kept here.' : 'Save a job, or apply to one. It shows up here by itself.'}</p>${S.track.text || S.track.tab === 'archived' ? '' : tabButton('jobs','Browse jobs','primary')}</div>`;
      // A select that is open must not be taken away from under the finger.
      if ($('#trackRows').contains(document.activeElement?.closest('select'))) return;
      paintMarkup($('#trackRows'),!list.length && (mode === 'list' || S.track.tab === 'archived' || !all.length || S.track.text) ? none : mode === 'list' || S.track.tab === 'archived' ? table(list) : board(list));
    };
    view.addEventListener('input',event => {
      if (event.target.id !== 'trackText') return;
      S.track.text = event.target.value;
      draw();
    });
    view.addEventListener('click',event => {
      const at = event.target.closest('[data-card]'), id = at?.dataset.card;
      const tab = event.target.closest('[data-track-tab]')?.dataset.trackTab, mode = event.target.closest('[data-view]')?.dataset.view, lane = event.target.closest('[data-hide-lane]')?.dataset.hideLane;
      if (tab) S.track.tab = tab;
      if (mode) keep({view:mode});
      if (lane) {
        keep({hidden:[...options().hidden,lane]});
        toast('Column hidden. Bring it back under Options.');
      }
      if (event.target.closest('[data-more-cards]')) S.track.shown += 40;
      if (tab || mode || lane || event.target.closest('[data-more-cards]')) return draw();
      if (event.target.closest('#addApplication')) return addApplication();
      if (event.target.closest('#trackInsights')) return insights();
      if (event.target.closest('#trackOptions')) return trackOptions(event.target.closest('#trackOptions'),draw);
      if (!id) return;
      if (event.target.closest('[data-like]')) return DeviceQueue.edit(id,job => { job.liked = !job.liked; }).catch(fail);
      if (event.target.closest('[data-card-menu]')) return menu(event.target.closest('[data-card-menu]'),id);
      if (event.target.closest('select')) return;
      if (event.target.closest('[data-open]') || at.classList.contains('tcard')) openJob(id);
    });
    drag(view);
    S.onChange = S.onPaint = draw;
    draw();
  };
  function trackOptions(anchor, draw) {
    const now = options();
    Pop.open(anchor,`<div class="pop-head">Columns</div>${LANES.map(([id,name]) => `<label class="mi"><input type="checkbox" value="${id}" ${now.hidden.includes(id) ? '' : 'checked'}><span>${name}</span></label>`).join('')}
      <div class="pop-head">Order</div>${[['new','Newest first'],['company','By company']].map(([id,name]) => `<button type="button" class="mi" data-order="${id}"><span>${name}</span>${now.sort === id ? `<small>${ICON.check}</small>` : ''}</button>`).join('')}
      <div class="pop-line"></div><button type="button" class="mi" data-do="csv">${ICON.download}<span>Export as a spreadsheet</span></button>`,{still:true,label:'Options',
      change:(event,box) => {
        keep({hidden:[...box.querySelectorAll('input:not(:checked)')].map(item => item.value)});
        draw();
      },
      click:event => {
        const order = event.target.closest('[data-order]')?.dataset.order;
        if (!order) return;
        Pop.close();
        keep({sort:order});
        draw();
      }});
  }
  function drag(view) {
    let held = '';
    const lane = event => event.target.closest?.('[data-lane]');
    view.addEventListener('dragstart',event => {
      const at = event.target.closest('.tcard');
      if (!at) return;
      held = at.dataset.card;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain',held);
      requestAnimationFrame(() => at.classList.add('drag'));
    });
    view.addEventListener('dragover',event => {
      if (!held || !lane(event)) return;
      event.preventDefault();
      view.querySelectorAll('.lane.over').forEach(item => { if (item !== lane(event)) item.classList.remove('over'); });
      lane(event).classList.add('over');
    });
    const end = () => {
      held = '';
      view.querySelectorAll('.over,.drag').forEach(item => item.classList.remove('over','drag'));
    };
    view.addEventListener('dragend',end);
    view.addEventListener('drop',event => {
      const to = lane(event)?.dataset.lane, id = held;
      event.preventDefault();
      end();
      if (to && id) move(id,to).catch(fail);
    });
  }
  return {move,laneOf,away,addApplication};
})();
document.addEventListener('change',event=>{
  const stage = event.target.closest('[data-stage-for]');
  if (!stage) return;
  stage.blur();
  DeviceQueue.edit(stage.dataset.stageFor,item => {
    if (item.state === 'submitted') item.stage = stage.value;
  }).then(()=>toast('Saved.')).catch(fail);
});
// Opens in any spreadsheet. Text that looks like a formula is quoted.
actions.csv = () => {
  const cell = value => {
    const text = String(value ?? '').replace(/\r?\n/g,' ');
    return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g,'""')}"`;
  };
  const day = at => at ? new Date(at).toISOString().slice(0,10) : '';
  const names = Object.fromEntries(STAGES);
  const rows = S.user.jobs.slice().sort((a,b)=>b.updated - a.updated).map(job=>[job.title,job.company,job.location,STATE[job.state],
    job.state === 'submitted' ? names[job.stage || 'applied'] : '',day(job.submittedAt),job.notes,job.url]);
  const text = [['Title','Employer','Location','Status','Stage','Submitted','Notes','Link'],...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  download(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}),'AutoApply-applications.csv');
};
