// Résumés and cover letters: the applicant's own files, and what was made from them for each job.
VIEWS.documents = view => {
  view.className = 'page';
  let tab = 'resumes';
  view.innerHTML = `<div class="page-head"><h1>Documents</h1></div><p class="sub">Your browser reads and stores each file here. Nothing is uploaded until you apply with it.</p><div id="docPrompt"></div>
    <div class="tabs" role="tablist" id="docTabs"></div><div id="docBody"></div>`;
  const ownFile = (person, file) => `<article class="card file-card"><span class="sheet">${ICON.resumes}</span><div><b>${esc(file.name)}</b> ${file.isDefault ? '<span class="chip accent">Default</span>' : ''}<br><small class="muted">${esc(file.targetTitles.join(' · ') || 'All job titles')}</small></div>
    <div class="row"><button type="button" class="btn sm" data-do="file" data-job="${esc(file.id)}">${ICON.download} Download</button><button type="button" class="icon-btn line" data-file-menu="${esc(file.id)}" aria-label="More for ${esc(file.name)}" aria-haspopup="menu">${ICON.more}</button></div></article>`;
  function resumes(person) {
    const history = person.profile.history;
    const made = person.jobs.filter(job => job.cv && !job.cv.off || job.sent?.tailored).sort((a,b) => (b.cv?.at || b.submittedAt || 0) - (a.cv?.at || a.submittedAt || 0));
    return `<div class="two"><div class="stack"><div class="stack" style="gap:10px">${person.resumes.map(file => ownFile(person,file)).join('')}</div>
        <form class="card" id="resumeForm"><h2>${person.resumes.length ? 'Add another résumé' : 'Add your résumé'}</h2><label class="drop" style="margin-top:14px" id="resumeDrop"><span class="big">${ICON.upload}</span><b>Choose a file</b><span class="muted">or drop it here. PDF or Word, up to 20 MB</span><input type="file" id="resumeFile" accept=".pdf,.docx" class="sr"></label>
          <p role="status" id="parseResult" class="muted" style="margin-top:12px"></p><div id="resumeMore" hidden class="stack"><div id="suggestions" class="form"></div><label class="f" style="margin:0"><span>Use it for these job titles</span><input maxlength="300" id="resumeTargets" placeholder="Business Analyst, Data Analyst"></label>
          <label class="check"><input type="checkbox" id="primaryFile" ${person.resumes.length ? '' : 'checked disabled'}><span>Use as my default résumé</span></label><div class="row"><button type="submit" class="btn primary" id="saveResume">Save résumé</button></div></div></form></div>
      <aside class="stack"><section class="card"><h2>A résumé for each job</h2><p class="muted">${history?.at ? `Made from ${esc(WorkHistory.sum(history) || 'your work history')}, checked ${esc(displayDate(history.at))}.` : 'Needs your work history once. It is read from your résumé.'}</p><p style="margin:10px 0 4px">${tabButton('history',history?.at ? 'Work history' : 'Check my work history',history?.at ? '' : 'primary')}</p>${switches(person,['tailor','checkResume'])}</section>
        <section class="card"><h2>Made for jobs</h2>${made.length ? `<div class="task-list">${made.slice(0,12).map(job => `<div class="task">${logoOf(job,'sm')}<div class="what"><button type="button" data-do="open" data-job="${esc(job.id)}">${esc(job.title)}</button><small>${esc(job.company)}${job.cv?.total ? ` · ${job.cv.covered} of ${job.cv.total} keywords` : ''}</small></div>${button(job.cv && !job.cv.off ? 'openCv' : 'openSent','Open','',job.id)}</div>`).join('')}</div>` : '<p class="muted">They appear here when you apply, or when you press New résumé on a job.</p>'}</section></aside></div>`;
  }
  function letters(person) {
    const list = person.jobs.filter(job => job.letterOverride || ['submitted','ready','review','tailored','details','opened'].includes(job.state)).sort((a,b) => Number(!!b.letterOverride) - Number(!!a.letterOverride) || b.updated - a.updated);
    return list.length ? `<div class="stack" style="gap:10px">${list.slice(0,60).map(job => `<article class="card file-card letter"><span class="sheet">${ICON.letter}</span><div><b>${esc(job.title)}</b><br><small class="muted">${esc(job.company)} · ${job.letterOverride ? 'Edited by you' : 'Written from the posting'}</small></div>
      <div class="row"><button type="button" class="btn sm" data-letter-open="${esc(job.id)}">Open</button><button type="button" class="icon-btn line" data-letter-file="${esc(job.id)}" title="Download as Word" aria-label="Download the letter for ${esc(job.title)}">${ICON.download}</button></div></article>`).join('')}</div>` :
      `<div class="card empty"><div class="big">${ICON.letter}</div><h2>No letters yet</h2><p>AutoApply writes one for each job from its posting and your profile. Press New cover letter on a job to start.</p>${tabButton('jobs','Browse jobs','primary')}</div>`;
  }
  let busy = false;
  const draw = () => {
    if (!view.isConnected || S.tab !== 'documents') return;
    const person = S.user, count = person.jobs.filter(job => job.letterOverride).length;
    paintMarkup($('#docPrompt'),historyPrompt(person));
    paintMarkup($('#docTabs'),[['resumes',`Résumés (${person.resumes.length})`],['letters',`Cover letters${count ? ` (${count})` : ''}`]].map(([id,name]) => `<button type="button" role="tab" data-doc-tab="${id}" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}">${name}</button>`).join(''));
    // A file that was just read stays on the page until it is saved.
    if (busy && tab === 'resumes') return;
    const box = $('#docBody'), before = box.lastMarkup;
    paintMarkup(box,tab === 'resumes' ? resumes(person) : letters(person));
    if (tab === 'resumes' && box.lastMarkup !== before) wireFile();
  };
  function wireFile() {
    const person = S.user;
    const field = $('#resumeFile'), report = $('#parseResult'), more = $('#resumeMore'), drop = $('#resumeDrop');
    let file = null, read = null, turn = 0;
    async function take(chosen) {
      const mine = ++turn;
      file = chosen;
      more.hidden = true;
      report.textContent = '';
      if (!file) return;
      busy = true;
      report.textContent = `Reading ${file.name} in this browser…`;
      try {
        const result = await ProfileReader.suggest(file);
        if (!field.isConnected || mine !== turn) return;
        read = result;
        const gaps = profileKeys.filter(([path]) => !getPath(person.profile,path) && getPath(result.profile,path));
        const history = WorkHistory.sum(result.history);
        report.textContent = `${file.name} is ready. ${gaps.length ? 'Check the details it found and clear any you don’t want to save.' : ''}${history ? ` It also holds ${history}. You check them after saving.` : ''}`;
        $('#suggestions').innerHTML = gaps.map(def => inputFor(def,result.profile)).join('');
        $('#resumeTargets').value = result.targetTitles.join(', ');
        more.hidden = false;
        $('#saveResume').focus({preventScroll:true});
      } catch (error) {
        busy = false;
        field.value = '';
        report.textContent = error.message;
      }
    }
    field.onchange = () => take(field.files[0]);
    drop.ondragover = event => {
      event.preventDefault();
      drop.classList.add('over');
    };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = event => {
      event.preventDefault();
      drop.classList.remove('over');
      if (event.dataTransfer.files[0]) take(event.dataTransfer.files[0]);
    };
    $('#resumeForm').onsubmit = async event => {
      event.preventDefault();
      if (!file || !read) return;
      const send = $('#saveResume');
      send.disabled = true;
      const item = {id:Desk.key(),name:file.name,size:file.size,targetTitles:csvWords($('#resumeTargets').value),isDefault:$('#primaryFile').checked,
        skills:Array.isArray(read.profile.skills) ? read.profile.skills.slice(0,60) : [],text:read.text || ''};
      const suggested = $('#suggestions'), upload = file, jobs = read.history;
      try {
        busy = false;
        await editSettings((current,storage) => {
          if (!current.resumes.length) item.isDefault = true;
          if (item.isDefault) current.resumes.forEach(other => { other.isDefault = false; });
          current.resumes.push(item);
          current.profile = collect(suggested,current.profile);
          if (item.isDefault) WorkHistory.note(current,item.id,jobs);
          storage.put(item.id,upload);
        },true);
        toast('Résumé saved on this device.');
        // The first résumé leads straight to the one check that tailoring needs.
        if (WorkHistory.pending(S.user) && S.user.tailor !== false) {
          S.historyFrom = item.id;
          visit('history');
        }
      } catch (error) {
        fail(error);
        send.disabled = false;
      }
    };
  }
  view.addEventListener('click',event => {
    const to = event.target.closest('[data-doc-tab]')?.dataset.docTab;
    if (to) {
      tab = to;
      busy = false;
      return draw();
    }
    const menu = event.target.closest('[data-file-menu]');
    if (menu) {
      const id = menu.dataset.fileMenu, file = S.user.resumes.find(item => item.id === id);
      return Pop.open(menu,`${file.isDefault ? '' : `<button type="button" class="mi" data-do="makeDefault" data-job="${esc(id)}">${ICON.check}<span>Make it the default</span></button>`}<button type="button" class="mi" data-do="editTargets" data-job="${esc(id)}">${ICON.pencil}<span>Rename or change titles</span></button>
        ${S.user.profile.history?.at ? `<button type="button" class="mi" data-do="readInto" data-job="${esc(id)}">${ICON.plus}<span>Add to work history</span></button>` : ''}${navigator.canShare ? `<button type="button" class="mi" data-do="share" data-job="${esc(id)}">${ICON.share}<span>Share</span></button>` : ''}
        <div class="pop-line"></div><button type="button" class="mi bad" data-do="deleteFile" data-job="${esc(id)}">${ICON.trash}<span>Delete</span></button>`,{role:'menu'});
    }
    const open = event.target.closest('[data-letter-open]')?.dataset.letterOpen, file = event.target.closest('[data-letter-file]')?.dataset.letterFile;
    if (open) {
      openJob(open);
      const panel = $('.letter-panel');
      if (panel) panel.open = true;
      panel?.scrollIntoView({block:'start'});
    }
    if (file) LetterFile.docx(ApplicationKit.letter(S.user,byId(file))).then(blob => download(blob,LetterFile.name(S.user,byId(file)))).catch(fail);
  });
  S.onChange = draw;
  draw();
};
actions.file = async id => {
  const owner = S.userId;
  const file = await Desk.file(owner,id);
  if (file && owner === S.userId) download(file,file.name);
  else toast('This file is no longer here. Please add it again.',true);
};
actions.share = async id => {
  const owner = S.userId;
  const file = await Desk.file(owner,id);
  if (!file || owner !== S.userId || !navigator.canShare?.({files:[file]})) return toast('Use Download to save this file instead.');
  await navigator.share({files:[file]}).catch(error=>{ if (error.name !== 'AbortError') fail(error); });
};
actions.makeDefault = async id => {
  await editSettings(p=>{ p.resumes.forEach(r=>{ r.isDefault = r.id === id; }); });
  toast('Default résumé changed.');
};
actions.editTargets = async id => {
  const resume = S.user.resumes.find(item=>item.id === id);
  if (!resume) return;
  const [,stem,ending] = /^(.*?)(\.\w+)?$/.exec(resume.name);
  const box = dialog(`<h2 id="modalTitle">Edit résumé</h2><form><label class="f"><span>File name employers see</span><input maxlength="120" id="newName" value="${esc(stem)}"></label>
    <label class="f"><span>Use it for these job titles</span><input maxlength="300" id="newTargets" value="${esc(resume.targetTitles.join(', '))}"><small>Separate titles with commas.</small></label>
    <div class="row foot"><button type="button" class="btn ghost" data-close-modal>Cancel</button><button class="btn primary">Save</button></div></form>`);
  $('form',box).onsubmit = async event => {
    event.preventDefault();
    const next = csvWords($('#newTargets',box).value);
    const name = `${$('#newName',box).value.replace(/[^\p{L}\p{N} .,&'()_-]+/gu,' ').replace(/\s+/g,' ').trim() || stem}${ending || ''}`;
    const blob = name !== resume.name && await Desk.file(S.userId,id);
    try {
      await editSettings((p,storage)=>{
        const item = p.resumes.find(entry=>entry.id === id);
        item.targetTitles = next;
        // The name travels with the file, so the file is stored again under the new one.
        if (blob) {
          item.name = name;
          storage.put(id,new File([blob],name,{type:blob.type}));
        }
      },!!blob);
      box.shut();
    } catch (error) { fail(error); }
  };
};
actions.deleteFile = async id => {
  const owner = S.userId;
  if (!await modal({title:'Delete this résumé?',body:'This removes the file from this browser, not from applications already received by employers.',ok:'Delete',danger:true}) || owner !== S.userId) return;
  await editSettings((p,storage)=>{
    if (p.jobs.some(j=>j.state === 'sending' && j.resumeId === id)) throw new Error('Wait until the application finishes.');
    p.resumes = p.resumes.filter(r=>r.id !== id);
    // Employers already have this file. The copy stays with those applications.
    const received = p.jobs.some(j=>j.sent?.key === id);
    for (const j of p.jobs) if (j.resumeId === id && j.state !== 'submitted') j.resumeId = '';
    if (p.resumes.length && !p.resumes.some(r=>r.isDefault)) p.resumes[0].isDefault = true;
    if (!received) storage.remove(id);
  },true);
  toast('Deleted.');
};
