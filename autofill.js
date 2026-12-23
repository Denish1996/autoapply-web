// Setup page for the AutoApply button: a bookmark that fills employer forms.
const Autofill = (() => {
  const address = () => new URL('./bridge.html',location.href).href;
  // The whole engine travels inside the bookmark, so employer pages load nothing from here.
  function code() {
    const source = AutoApplyEngine.toString().replace(/^\s*\/\/.*$/gm,'').replace(/^\s+/gm,'').replace(/\n+/g,'\n');
    return `javascript:${encodeURIComponent(`void (${source})(${JSON.stringify(address())})`)}`;
  }
  const ready = () => store.get(Desk.pref('autofill')) === 'ready';
  const tip = () => ready()
    ? `<p class="autofill-tip">${ICON.check}<span>On the form, press <b>AutoApply</b> in your bookmarks. ${S.user.autoSubmit ? 'It fills everything in and submits.' : 'It fills everything in.'}</span></p>`
    : `<p class="autofill-tip">${ICON.info}<span>Fill the whole form in one press with the free AutoApply button.</span>${tabButton('autofill','Set it up')}</p>`;
  return {code,ready,tip};
})();
VIEWS.autofill = v => {
  const phone = matchMedia('(pointer:coarse)').matches;
  v.innerHTML = `<div class="page-head"><h1>Autofill button</h1>${Autofill.ready() ? '<span class="chip submitted">Working in this browser</span>' : ''}</div>
    <p class="sub">For employers that only accept applications on their own page. One press on this bookmark fills in the form and attaches your résumé and cover letter. It can submit too. Nothing to install and no server.</p>
    <section class="card setup-card"><div class="setup-step">1 · Add it once</div>
      <div id="dragSteps"><h2>Drag this button to your bookmarks bar</h2>
        <p class="muted">Bookmarks bar hidden? Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>, or <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> on a Mac.</p>
        <a class="btn primary mark" id="autofillMark" title="Drag me to your bookmarks bar">AutoApply</a></div>
      <details id="copySteps" ${phone ? 'open' : ''}><summary>On a phone, or can’t drag?</summary>
        <ol><li>Copy the button code.</li><li>Bookmark any page and name it <b>AutoApply</b>.</li><li>Edit that bookmark and replace its address with the code.</li></ol>
        <button type="button" class="btn" id="copyMark">Copy button code</button>
        <p class="muted">On iPhone, open the form and choose AutoApply from Bookmarks. In Chrome on Android, open the form, type “AutoApply” in the address bar and tap the bookmark.</p></details>
    </section>
    <section class="card setup-card"><div class="setup-step">2 · Try it</div><h2>Practise on a pretend form</h2>
      <p class="muted">See how your saved details land before using it on a real application. Nothing is sent.</p>
      <a class="btn" href="./practice.html" target="_blank" id="openPractice">Open practice form ${ICON.ext}</a></section>
    <section class="card setup-card"><div class="setup-step">3 · Use it on a job</div><h2>Open application, press AutoApply</h2>
      <div class="checks" id="submitChoice">${automationChecks(S.user,['autoSubmit'])}</div>
      <ul class="plain-list"><li>After sending, “Save and open next job” records the application and takes you to the next one.</li>
        <li>New employer questions are collected under For you. Answer once and they fill next time.</li>
        <li>On sign-up pages it fills in your application email and the employer password from Application setup.</li>
        <li>Security checks and emailed codes stay with you.</li></ul>
      <div class="row">${tabButton('preferences','Job preferences')}${tabButton('setup','Application setup')}</div>
      <p class="muted">A few employer sites block this kind of button. The job panel always has your details ready to copy.</p></section>`;
  const mark = $('#autofillMark',v);
  mark.href = Autofill.code();
  mark.onclick = event => {
    event.preventDefault();
    toast('Drag this button to your bookmarks bar, then press it on an employer’s form.');
  };
  $('#submitChoice',v).onchange = event => {
    const on = event.target.checked;
    Desk.change(S.userId,person => { person.autoSubmit = on; }).then(() => toast(on ? 'AutoApply will press Submit for you.' : 'AutoApply will leave Submit to you.')).catch(fail);
  };
  $('#copyMark',v).onclick = async () => {
    try {
      await navigator.clipboard.writeText(Autofill.code());
      toast('Button code copied. Paste it as the bookmark’s address.');
    } catch { toast('This browser blocked copying. Allow clipboard access and try again.',true); }
  };
};
// Questions met on employer forms. Each is asked once and reused after that.
function askedView() {
  const asked = (S.user.asked || []).slice().reverse();
  if (!asked.length) return '';
  const shown = asked.slice(0,8);
  return `<section class="card asked"><h2>Answer once, reuse everywhere</h2>
    <p class="muted">Employers asked these and AutoApply had no answer. Your reply fills the same question next time.</p>
    ${shown.map(item=>`<form class="asked-row" data-asked="${esc(item.id)}"><label class="f"><span>${esc(item.question)}</span>
      ${item.options?.length ? `<select name="answer" required><option value="">Choose an answer</option>${item.options.map(text=>`<option>${esc(text)}</option>`).join('')}</select>` :
        '<input name="answer" required maxlength="2200" autocomplete="off">'}
      ${item.company ? `<small>Asked by ${esc(item.company)}</small>` : ''}</label>
      <div class="row"><button class="btn sm primary">Save</button><button class="btn sm ghost" type="button" data-forget>Don’t ask</button></div></form>`).join('')}
    ${asked.length > shown.length ? `<p class="muted">${asked.length - shown.length} more after these.</p>` : ''}</section>`;
}
async function settleAsked(id, answer) {
  await editSettings(person=>{
    const item = (person.asked || []).find(entry=>entry.id === id);
    if (!item) return;
    person.asked = person.asked.filter(entry=>entry.id !== id);
    if (answer) person.answers.push({question:item.question,answer});
    else person.askedSkip = [...(person.askedSkip || []),FormAnswers.key(item.question)].slice(-200);
  });
  const box = $('#askedList');
  if (box) {
    // Other rows may hold half-typed answers, so remove just this one.
    box.querySelector(`[data-asked="${id}"]`)?.remove();
    if (!box.querySelector('[data-asked]')) box.innerHTML = askedView();
    box.lastMarkup = askedView();
  }
  renderNav();
}
document.addEventListener('submit',event=>{
  const form = event.target.closest('[data-asked]');
  if (!form) return;
  event.preventDefault();
  const answer = form.elements.answer.value.trim();
  if (answer) settleAsked(form.dataset.asked,answer).then(()=>toast('Saved. It fills automatically next time.')).catch(fail);
});
document.addEventListener('click',event=>{
  const forget = event.target.closest('[data-forget]');
  if (forget) settleAsked(forget.closest('[data-asked]').dataset.asked,'').catch(fail);
});
