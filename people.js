// Referrals. Contacts come from the applicant's own LinkedIn export and are kept in this browser.
// LinkedIn itself is only ever opened as a link: nothing is read from it or sent to it.
const People = (() => {
  const key = 'contacts';
  let owner = '', list = [], companies = new Map();
  const bare = name => JobSearch.clean(name).replace(/\b(?:inc|ltd|limited|llc|corp|corporation|co|company|the|canada|usa|group|plc)\b/g,'').replace(/\s+/g,' ').trim();
  function use(id, rows) {
    owner = id;
    list = rows;
    companies = new Map();
    for (const person of rows) {
      const name = bare(person.company);
      if (name) companies.set(name,[...(companies.get(name) || []),person]);
    }
  }
  async function load() {
    const id = S.userId;
    if (owner === id) return list;
    const file = await Desk.file(id,key).catch(() => null);
    let rows = [];
    try { rows = file ? JSON.parse(await file.text()) : []; } catch { /* A damaged file counts as none. */ }
    if (id === S.userId) use(id,Array.isArray(rows) ? rows : []);
    return list;
  }
  /** Contacts who work at this employer, by its name without Inc., Ltd. and the like. */
  function at(company) {
    if (owner !== S.userId || !list.length) return [];
    const name = bare(company);
    if (!name) return [];
    return companies.get(name) || [...companies].filter(([other]) => other.length > 3 && name.length > 3 && (` ${other} `.includes(` ${name} `) || ` ${name} `.includes(` ${other} `))).flatMap(([,people]) => people);
  }
  function cells(text) {
    const rows = [[]];
    let cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
      else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/,'')); cell = ''; rows.push([]); }
      else cell += c;
    }
    rows.at(-1).push(cell);
    return rows;
  }
  /** Reads LinkedIn's Connections.csv. A few lines of notes come before the headings. */
  function parse(text) {
    const rows = cells(String(text).replace(/^\ufeff/,''));
    const top = rows.findIndex(row => row.some(cell => /^first name$/i.test(cell.trim())) && row.some(cell => /^company$/i.test(cell.trim())));
    if (top < 0) throw new Error('This is not LinkedIn’s Connections file.');
    const names = rows[top].map(cell => cell.trim().toLowerCase());
    const of = (row, name) => String(row[names.indexOf(name)] || '').replace(/\s+/g,' ').trim();
    return rows.slice(top + 1).map(row => ({name:`${of(row,'first name')} ${of(row,'last name')}`.trim().slice(0,120),company:of(row,'company').slice(0,140),role:of(row,'position').slice(0,160),
      url:/^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\//i.test(of(row,'url')) ? of(row,'url').slice(0,300) : ''})).filter(person => person.name).slice(0,30000);
  }
  async function read(file) {
    if (!file) return;
    if (file.size > 60 * 1024 * 1024) throw new Error('This file is too large.');
    let text;
    if (/\.zip$/i.test(file.name)) {
      const zip = await JSZip.loadAsync(file);
      const entry = Object.values(zip.files).find(item => /(?:^|\/)connections\.csv$/i.test(item.name));
      if (!entry) throw new Error('No Connections.csv in this download. Ask LinkedIn for Connections.');
      text = await entry.async('string');
    } else text = await file.text();
    const rows = parse(text), id = S.userId;
    if (!rows.length) throw new Error('No contacts found in this file.');
    await Desk.change(id,(person,storage) => {
      person.contacts = rows.length;
      storage.put(key,new Blob([JSON.stringify(rows)],{type:'application/json'}));
    },{blobs:true});
    use(id,rows);
    toast(`${rows.length.toLocaleString()} contacts saved in this browser.`);
  }
  async function forget() {
    await Desk.change(S.userId,(person,storage) => {
      delete person.contacts;
      storage.remove(key);
    },{blobs:true});
    use(S.userId,[]);
  }

  // ---- asking for a referral ----
  const search = words => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(words)}`;
  const short = text => text.replace(/\s+/g,' ').trim();
  /** A few sentences from facts in the profile. LinkedIn notes hold about 300 characters. */
  function message(job, kind, contact) {
    const data = ApplicationKit.fields(S.user), years = Number(data.years);
    const me = data.title ? `I’m ${/^[aeiou]/i.test(data.title) ? 'an' : 'a'} ${data.title}${years > 0 ? ` with ${years} years of experience` : ''}` : years > 0 ? `I have ${years} years of experience` : '';
    const hello = `Hi${contact ? ` ${contact.name.split(' ')[0]}` : ''},`;
    const school = S.user.profile.history?.schools?.[0]?.school || S.user.profile.education?.school;
    if (kind === 'direct') return short(`${hello} I’m applying for the ${job.title} role at ${job.company} and saw that you work there. ${me ? `${me}. ` : ''}Would you be open to referring me, or telling me who to talk to? Thank you! ${data.first_name}`);
    if (kind === 'alumni') return short(`${hello} I also studied at ${school || 'your school'}. I’m applying for the ${job.title} role at ${job.company}. ${me ? `${me}. ` : ''}Could you tell me a little about working there? Thank you! ${data.first_name}`);
    return short(`${hello} I’m applying for the ${job.title} role at ${job.company}. ${me ? `${me}. ` : ''}I’d love to hear what matters most to you in this role. Thank you! ${data.first_name}`);
  }
  function ask(job) {
    const known = at(job.company);
    const field = JobFacts.categories(job.title).map(JobFacts.categoryName)[0]?.replace(/ &.*|, .*| and .*/,'') || '';
    const schools = [...new Set([...(S.user.profile.history?.schools || []).map(study => study.school),S.user.profile.education?.school].filter(Boolean))].slice(0,3);
    const lists = {
      direct:known.length ? known.slice(0,40).map((person,i) => `<div class="person"><span class="face">${esc(person.name.split(' ').map(word => word[0]).slice(0,2).join(''))}</span><div><b>${esc(person.name)}</b><small>${esc(person.role || person.company)}</small></div><button type="button" class="btn sm" data-write="${i}">Write</button></div>`).join('') :
        `<div class="empty" style="grid-column:1/-1;padding:20px"><p>${list.length ? `None of your ${list.length.toLocaleString()} contacts work at ${esc(job.company)}.` : 'Add your LinkedIn contacts once to see who you know at each employer.'}</p>${tabButton('referrals',list.length ? 'My contacts' : 'Add my contacts',list.length ? '' : 'primary')}</div>`,
      managers:[['Recruiters',`${job.company} recruiter`],['Talent acquisition',`${job.company} talent acquisition`],...(field ? [[`${field} managers`,`${job.company} ${field} manager`],[`Heads of ${field.toLowerCase()}`,`${job.company} head of ${field}`]] : [])].map(([name,words]) => found(name,words)).join(''),
      alumni:schools.length ? schools.map(school => found(school,`${job.company} ${school}`)).join('') : `<div class="empty" style="grid-column:1/-1;padding:20px"><p>Add your school to find people who studied there too.</p>${tabButton('history','Work history')}</div>`
    };
    function found(name, words) {
      return `<a class="person" target="_blank" rel="noopener noreferrer" href="${esc(search(words))}"><span class="face">${ICON.search}</span><div><b>${esc(name)}</b><small>at ${esc(job.company)}, on LinkedIn</small></div>${ICON.ext}</a>`;
    }
    let tab = known.length ? 'direct' : 'managers', to = null;
    const inside = () => `<h2 id="modalTitle">Get referred at ${esc(job.company)}</h2><p class="muted" style="margin-top:4px">${esc(job.title)}</p>
      <div class="tabs" role="tablist" style="margin:16px 0">${[['managers','Hiring managers'],['alumni','University alumni'],['direct',`Direct contacts (${known.length})`]].map(([id,name]) => `<button type="button" role="tab" data-people="${id}" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}">${name}</button>`).join('')}</div>
      <div class="people">${lists[tab]}</div>
      <label class="f" style="margin-top:18px"><span>${to ? `Message to ${esc(to.name)}` : 'Your message'}</span><textarea id="askText" rows="5" maxlength="1200">${esc(message(job,tab,to))}</textarea><small id="askCount"></small></label>
      <div class="row foot">${to?.url ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(to.url)}">Open their profile ${ICON.ext}</a>` : ''}<button type="button" class="btn primary" id="askCopy">Copy message</button></div>`;
    const box = dialog(inside(),{cls:'wide'});
    const count = () => { $('#askCount',box).textContent = `${$('#askText',box).value.length} characters. A LinkedIn invitation holds 300, without Premium often 200.`; };
    const draw = () => {
      box.innerHTML = `<button type="button" class="icon-btn x" data-close-modal aria-label="Close">${ICON.x}</button>${inside()}`;
      count();
    };
    count();
    box.addEventListener('input',count);
    box.addEventListener('click',event => {
      const next = event.target.closest('[data-people]')?.dataset.people, write = event.target.closest('[data-write]')?.dataset.write;
      if (next) {
        tab = next;
        to = null;
        draw();
      }
      if (write !== undefined) {
        to = known[Number(write)];
        draw();
        $('#askText',box).focus();
      }
      if (event.target.closest('#askCopy')) copyText($('#askText',box).value,'Message copied.');
    });
  }

  // ---- the page ----
  VIEWS.referrals = async view => {
    view.className = 'page';
    await load();
    if (!view.isConnected || S.tab !== 'referrals') return;
    let text = '';
    const link = new URL('./',location.href).href;
    const rows = () => {
      const words = JobSearch.clean(text).split(' ').filter(Boolean);
      return list.filter(person => words.every(word => JobSearch.clean(`${person.name} ${person.company} ${person.role}`).includes(word)));
    };
    const people = () => {
      const found = rows();
      return found.slice(0,30).map(person => `<${person.url ? `a href="${esc(person.url)}" target="_blank" rel="noopener noreferrer"` : 'div'} class="person"><span class="face">${esc(person.name.split(' ').map(word => word[0]).slice(0,2).join(''))}</span><div><b>${esc(person.name)}</b><small>${esc([person.role,person.company].filter(Boolean).join(' at '))}</small></div></${person.url ? 'a' : 'div'}>`).join('') || '<p class="muted">Nobody matches.</p>';
    };
    const draw = () => {
      if (!view.isConnected || S.tab !== 'referrals') return;
      const open = [...S.user.jobs.filter(job => job.state !== 'submitted' && !Tracker.away(job)),...(S.match?.rows || []).slice(0,300)];
      const seen = new Set();
      const warm = open.filter(job => at(job.company).length && !seen.has(JobSearch.identity(job)) && seen.add(JobSearch.identity(job))).slice(0,8);
      S.warm = warm;
      paintMarkup(view,`<div class="page-head"><h1>Referrals</h1></div><p class="sub">See who you know at an employer before you apply.</p><div class="two"><div class="stack">
        ${warm.length ? `<section class="card"><h2>Jobs where you know someone</h2><div class="task-list">${warm.map((job,i) => `<div class="task">${logoOf(job)}<div class="what"><b>${esc(job.title)}</b><small>${esc(job.company)} · ${plural(at(job.company).length,'contact')}</small></div><button type="button" class="btn sm primary" data-warm="${i}">Get referred</button></div>`).join('')}</div></section>` : ''}
        ${list.length ? `<section class="card"><div class="row"><h2>${list.length.toLocaleString()} contacts</h2><span class="spacer"></span><button type="button" class="btn sm ghost" id="dropContacts">Remove</button></div><div class="track-bar" style="margin:14px 0"><div class="search" style="max-width:none">${ICON.search}<input type="search" id="peopleText" placeholder="Name, company or role" aria-label="Search your contacts"></div></div><div class="people" id="peopleRows">${people()}</div></section>` : ''}
        <section class="card"><h2>${list.length ? 'Update your contacts' : 'Add your LinkedIn contacts'}</h2><ol class="plain-list"><li>Open <a href="https://www.linkedin.com/mypreferences/d/download-my-data" target="_blank" rel="noopener noreferrer">Get a copy of your data</a> on LinkedIn.</li><li>Choose Connections and ask for the archive. LinkedIn emails you a link.</li><li>Drop that file here. A ZIP or the Connections.csv inside it both work.</li></ol>
          <label class="drop" id="peopleDrop" style="min-height:130px"><b>Choose the file</b><span class="muted">It stays in this browser</span><input type="file" id="peopleFile" accept=".csv,.zip" class="sr"></label></section></div>
        <aside class="stack"><section class="card"><h2>Invite a friend</h2><p class="muted">They get their own account. Nobody sees anyone else’s profile.</p><p class="copy-row" style="padding:12px 0 0;border:0"><span class="copy-value" style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(link)}</span></p><div class="row" style="margin-top:12px"><button type="button" class="btn sm primary" id="inviteCopy">Copy link</button>${navigator.share ? '<button type="button" class="btn sm" id="inviteShare">Share</button>' : ''}</div></section></aside></div>`);
    };
    view.addEventListener('input',event => {
      if (event.target.id !== 'peopleText') return;
      text = event.target.value;
      $('#peopleRows').innerHTML = people();
    });
    const take = file => read(file).then(draw).catch(fail);
    view.addEventListener('change',event => { if (event.target.id === 'peopleFile') take(event.target.files[0]); });
    view.addEventListener('dragover',event => { if (event.target.closest('#peopleDrop')) event.preventDefault(); });
    view.addEventListener('drop',event => {
      if (!event.target.closest('#peopleDrop')) return;
      event.preventDefault();
      take(event.dataTransfer.files[0]);
    });
    view.addEventListener('click',async event => {
      const warm = event.target.closest('[data-warm]');
      if (warm) return ask(S.warm[Number(warm.dataset.warm)]);
      if (event.target.closest('#inviteCopy')) return copyText(link,'Link copied.');
      if (event.target.closest('#inviteShare')) return navigator.share({title:'AutoApply',url:link}).catch(() => {});
      if (event.target.closest('#dropContacts') && await modal({title:'Remove your contacts?',body:'They are deleted from this browser. LinkedIn is not affected.',ok:'Remove',danger:true})) forget().then(draw).catch(fail);
    });
    S.onChange = () => { if (!view.contains(document.activeElement?.closest('input'))) draw(); };
    draw();
  };
  return {load,at,ask,parse,read,message,total:() => owner === S.userId ? list.length : 0};
})();

// ---- telling the administrator that something went wrong ----
actions.report = () => Report.open();
const Report = (() => {
  const topics = [['form','A form was filled in wrong'],['send','An application was not sent'],['jobs','A job or its details are wrong'],['look','Something looks broken'],['idea','An idea'],['other','Something else']];
  /** Only what is on the screen of the form. No profile, résumé or answers. */
  const context = () => ({page:S.tab,extension:Extension.info()?.version || '',browser:navigator.userAgent.slice(0,200),screen:`${innerWidth}×${innerHeight}`,job:S.drawer ? (byId(S.drawer)?.url || '').slice(0,400) : ''});
  async function send(topic, text, extra = context()) {
    const done = await Account.report({topic,message:text.slice(0,3000),context:extra});
    return done;
  }
  function open(topic = 'form', text = '') {
    const job = S.drawer && byId(S.drawer);
    const box = dialog(`<h2 id="modalTitle">What went wrong?</h2><form><label class="f"><span>About</span><select id="reportTopic">${topics.map(([id,name]) => `<option value="${id}" ${id === topic ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
        <label class="f"><span>What happened?</span><textarea id="reportText" rows="5" maxlength="3000" required placeholder="What did you do, and what did you expect?" autofocus>${esc(text)}</textarea></label>
        <p class="fine" style="margin-top:10px">Sent with it: the page you are on, your browser${job ? ' and the address of the open job' : ''}. Not your profile, résumé or answers.</p>
        <div class="row foot"><button type="button" class="btn ghost" data-close-modal>Cancel</button><button class="btn primary">Submit report</button></div></form>`);
    $('form',box).onsubmit = async event => {
      event.preventDefault();
      const about = $('#reportTopic',box).value, words = $('#reportText',box).value.trim();
      if (!words) return;
      const press = $('.btn.primary',box);
      press.disabled = true;
      try {
        if (await send(about,words)) {
          box.shut();
          return toast('Thank you. The report was sent.');
        }
        // No place for reports yet: hand over the text instead of losing it.
        const all = `AutoApply report: ${topics.find(([id]) => id === about)[1]}\n\n${words}\n\n${Object.entries(context()).filter(([,value]) => value).map(([name,value]) => `${name}: ${value}`).join('\n')}`;
        box.innerHTML = `<button type="button" class="icon-btn x" data-close-modal aria-label="Close">${ICON.x}</button><h2>Send it yourself</h2><div class="body"><p>Reports can’t be received here yet. Copy this and send it to the person who gave you AutoApply.</p></div><label class="f"><span class="sr">Report</span><textarea rows="8" readonly>${esc(all)}</textarea></label><div class="row foot">${navigator.share ? '<button type="button" class="btn" id="reportShare">Share</button>' : ''}<button type="button" class="btn primary" id="reportCopy">Copy</button></div>`;
        $('#reportCopy',box).onclick = () => copyText(all,'Report copied.');
        if ($('#reportShare',box)) $('#reportShare',box).onclick = () => navigator.share({title:'AutoApply report',text:all}).catch(() => {});
      } catch (error) {
        press.disabled = false;
        fail(error);
      }
    };
  }
  /** Reports written in the extension's side panel wait on this device until AutoApply is open. */
  async function flush(person) {
    const list = person.outbox || [], left = [];
    if (!list.length || !navigator.onLine || S.account?.offline) return;
    for (const entry of list) if (!await send(entry.topic,entry.message,entry.context).catch(() => false)) left.push(entry);
    if (left.length < list.length) await Desk.change(person.id,saved => { saved.outbox = left; });
  }
  return {open,send,topics,flush};
})();
