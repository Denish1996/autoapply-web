// The applicant's look at the résumé made for one job: what it will look like, which words of
// the posting it covers, and what was left out. Nothing goes to an employer from here.
const ResumeReview = (() => {
  const title = word => /^[a-z][a-z /&’'-]+$/.test(word) ? word[0].toUpperCase() + word.slice(1) : word;
  /** Covered and missing words. Missing ones can be added to the profile with one press. */
  function words(list, {job = '', note = ''} = {}) {
    if (!list?.length) return '';
    const have = list.filter(word => word.have), missing = list.filter(word => !word.have).sort((a,b) => Number(!!b.near) - Number(!!a.near));
    const share = Math.round(have.length / list.length * 100);
    return `<section class="kw"><div class="kw-head"><strong>${have.length} of ${list.length} keywords</strong><span class="kw-bar" role="img" aria-label="${share}%"><i style="width:${share}%"></i></span></div>
      ${note ? `<p class="fine">${note}</p>` : ''}
      ${have.length ? `<div class="kw-row">${have.map(word => `<span class="kw-chip have">${ICON.check}${esc(title(word.name))}</span>`).join('')}</div>` : ''}
      ${missing.length ? `<p class="kw-ask">Not on your résumé. Press what you do have:</p><div class="kw-row">${missing.map(word =>
        `<button type="button" class="kw-chip" data-do="haveSkill" data-job="${esc(job)}" data-word="${esc(word.name)}" data-kind="${esc(word.kind)}" title="${word.near ? `I have this too. Your résumé says ${esc(word.near)}.` : 'I have this'}">＋ ${esc(title(word.name))}</button>`).join('')}</div>
        <p class="fine">Added words are saved to your profile and used for every job. Add only what you can back up in an interview.</p>` : ''}</section>`;
  }
  /** One press: the word goes where it belongs in the profile. */
  async function add(word, kind) {
    const name = title(word);
    let where = 'skills';
    await editSettings(person => {
      const history = person.profile.history;
      if (history?.at && ['cert','language'].includes(kind)) {
        const list = kind === 'cert' ? history.certificates : history.languages;
        if (!list.some(known => WorkHistory.alike(known,name))) list.push(name);
        where = kind === 'cert' ? 'certificates' : 'languages';
      } else {
        const skills = person.profile.skills || [];
        if (!skills.some(known => WorkHistory.alike(known,name))) person.profile.skills = [name,...skills].slice(0,60);
      }
    });
    toast(`${name} added to your ${where}. You can remove it under Work history.`);
  }
  const box = (point, words = '') => `<label class="check cv-point"><input type="checkbox" data-cv="${esc(point.id)}" ${point.on ? 'checked' : ''}><span>${esc(point.text)}${words}</span></label>`;
  /** Every line that could be on it, ticked or not. */
  function contents(version) {
    const count = points => points.filter(point => point.on).length;
    const part = (name, points, side = '') => points.length ? `<details class="cv-part"><summary><span class="h-main">${esc(name)}</span>${side ? `<span class="muted">${esc(side)}</span>` : ''}<span class="h-dates">${count(points)} of ${points.length}</span></summary>${points.map(point => box(point)).join('')}</details>` : '';
    return version.sections.map(section => section.entries ? section.entries.map(entry => section.id === 'projects' && entry.on === false ?
      `<details class="cv-part"><summary><span class="h-main">${esc(entry.title)}</span><span class="h-dates">left out</span></summary>${box({id:entry.id,text:'Include this project',on:false})}</details>` :
      part(entry.title,entry.points,entry.place)).join('') : section.kind === 'words' && section.id !== 'skills' ? '' : part(section.title,section.points)).join('');
  }
  /** Built from the profile as it is now, with the choices made for this job. */
  function preview(job) {
    try { return ResumeTailor.ready(S.user) ? ResumeTailor.plan(S.user,job) : null; }
    catch { return null; }
  }
  const files = job => `${button('openCv',`${ICON.eye} Open PDF`,'ghost',job.id)}${button('wordCv','Download Word','ghost',job.id)}`;
  /** Waiting for a yes: the résumé first, everything else about the job below it. */
  function panel(job) {
    const made = preview(job);
    if (!made) return `<section class="handoff"><h2>Check your résumé</h2><p>The work history this was made from is gone.</p><div class="row steps">${button('ownCv','Send my own file','primary',job.id)}${tabButton('history','Work history')}</div></section>`;
    const asks = job.state === 'details';
    const sends = job.auto && S.user.oneClick;
    return `<section class="handoff"><h2>${asks ? 'The résumé for this job' : 'Check the résumé for this job'}</h2>
      <p>${made.hidden ? `The points that fit best come first. ${made.hidden} less relevant ${made.hidden === 1 ? 'line is' : 'lines are'} left out.` : 'The points that fit best come first.'} Every word is yours.</p>
      <div class="cv-pages">${ResumeFile.svg(made.pages)}</div>
      <div class="row">${files(job)}</div>
      ${words(made.words,{job:job.id})}
      <details class="cv-edit"><summary>Change what is on it</summary>${contents(made.version)}<p class="muted">Wording and dates are changed under ${tabButton('history','Work history','ghost')}</p></details>
      ${asks ? '' : `<div class="row steps cv-go">${button('approveCv',job.state === 'saved' ? 'Use this résumé' : sends ? 'Approve and apply' : 'Approve',job.state === 'saved' ? 'primary' : 'primary online-only',job.id)}${ApplicationKit.savedResume(S.user,job) ? button('ownCv','Send my own file instead','',job.id) : ''}</div>`}</section>`;
  }
  /** One line in the job panel once it is approved. */
  function line(job) {
    const cv = job.cv;
    if (!cv || S.user.tailor === false) return '';
    const saved = ApplicationKit.savedResume(S.user,job);
    return `<div class="cv-line">${ICON.resumes}<div><strong>${cv.off ? 'Your own file will be sent' : 'Résumé made for this job'}</strong><small class="muted">${cv.off ? esc(saved?.name || '') : `${cv.total ? `${cv.covered} of ${cv.total} keywords` : 'Approved'}${cv.hidden ? ` · ${cv.hidden} lines left out` : ''}`}</small></div>
      <span class="spacer"></span>${cv.off ? button('useCv','Use the tailored one','',job.id) : `${button('openCv','Open','',job.id)}${saved ? button('ownCv','Use my file','ghost',job.id) : ''}`}</div>`;
  }
  /** What the employer received, kept even if the résumé or profile changes later. */
  const received = job => job.sent ? `<div class="cv-line">${ICON.resumes}<div><strong>Résumé they received</strong><small class="muted">${esc(job.sent.name || 'Résumé')}${job.sent.tailored ? ' · made for this job' : ''}</small></div><span class="spacer"></span>${button('openSent','Open','',job.id)}</div>` : '';
  async function show(key, fallback) {
    const owner = S.userId;
    const file = await Desk.file(owner,key);
    if (owner !== S.userId) return;
    if (!file) return toast(fallback,true);
    if (file.type !== 'application/pdf') return download(file,file.name);
    const url = URL.createObjectURL(file);
    // Phones and strict browsers may refuse a new tab. Then it is a download.
    if (!window.open(url,'_blank')) download(file,file.name);
    setTimeout(() => URL.revokeObjectURL(url),120000);
  }
  return {words,add,panel,line,received,show,preview};
})();

actions.haveSkill = async (id, element) => {
  const {word,kind} = element.dataset;
  const job = byId(id);
  const waits = job && ['tailored','details'].includes(job.state) && job.cv;
  element.disabled = true;
  if (waits) S.keepOpen = id;
  await ResumeReview.add(word,kind);
};
/** Reads the ticks of one job's résumé and makes it again. */
document.addEventListener('change',event => {
  const box = event.target.closest('[data-cv]');
  const id = S.drawer;
  if (!box || !id) return;
  const mark = box.dataset.cv, on = box.checked;
  DeviceQueue.retailor(id,cv => {
    cv.show = cv.show.filter(own => own !== mark);
    cv.hide = cv.hide.filter(own => own !== mark);
    (on ? cv.show : cv.hide).push(mark);
  }).then(() => {
    if (S.drawer !== id) return;
    openJob(id,false);
    $(`[data-cv="${mark}"]`)?.focus({preventScroll:true});
  }).catch(error => {
    fail(error);
    if (S.drawer === id) openJob(id,false);
  });
});
/** After one is approved, the next one that waits. */
function nextResume(id) {
  const next = S.user.jobs.find(job => job.id !== id && job.state === 'tailored');
  if (next) openJob(next.id);
  else closeDrawer();
}
actions.approveCv = async id => {
  const auto = byId(id)?.auto;
  await DeviceQueue.approveResume([id]);
  // Someone who applies by hand carries on with this job, not with the next résumé.
  if (auto) nextResume(id);
};
actions.approveAllCv = async () => {
  const waiting = S.user.jobs.filter(job => job.state === 'tailored');
  const sends = waiting.filter(job => job.auto && S.user.oneClick).length;
  if (!waiting.length || !await modal({title:`Approve ${waiting.length} ${waiting.length === 1 ? 'résumé' : 'résumés'}?`,
    body:sends ? `${sends === waiting.length ? 'These applications go' : `${sends} of these applications go`} out next, with the résumés as they are now.` : 'You can still open each one before you apply.',ok:'Approve all'})) return;
  await DeviceQueue.approveResume(waiting.map(job => job.id));
};
actions.ownCv = async id => {
  if (byId(id)?.state === 'tailored') return DeviceQueue.approveResume([id],{own:true}).then(() => { if (byId(id)?.auto) nextResume(id); });
  await DeviceQueue.edit(id,job => { if (job.cv) job.cv.off = true; });
};
actions.useCv = id => DeviceQueue.edit(id,job => { if (job.cv) Object.assign(job.cv,{off:false,ok:true}); });
actions.openCv = id => {
  const {cv} = byId(id) || {};
  return cv && ResumeReview.show(cv.key,'This résumé is no longer on this device. Change something on it to make it again.');
};
actions.openSent = id => {
  const {sent} = byId(id) || {};
  return sent && ResumeReview.show(sent.key,'This file is no longer on this device.');
};
actions.wordCv = async id => {
  const job = byId(id);
  const made = job && ResumeReview.preview(job);
  if (!made) return;
  download(await ResumeFile.docx(ResumeTailor.shown(made.version),{paper:made.paper}),`${ResumeFile.name(S.user,job)}.docx`);
};
