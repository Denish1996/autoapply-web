// What the applicant answered on employers' forms. The latest answer to a question is the first one
// AutoApply tries next time, and the ones given before stay as other wordings for forms that word
// their lists differently. Every application also keeps its own answers. All of it stays in this browser.
const AnswerBook = (() => {
  const {key,tidy} = FormAnswers;
  const MOST = 600, OTHERS = 6;
  const same = (a, b) => key(a) === key(b);
  const fileOf = job => `given-${job}`;
  /** The parts of the profile a form can fill in when they are still empty there. */
  const SLOTS = {first:['firstName'],last:['lastName'],preferred:['preferredName'],email:['email'],phone:['phone'],postal:['location','postalCode'],address:['location','address'],city:['location','city'],state:['location','state'],
    country:['location','country'],linkedin:['links','linkedin'],github:['links','github'],site:['links','portfolio'],company:['currentCompany'],title:['currentTitle'],salary:['salaryExpectation'],heard:['howDidYouHear'],
    start:['availability'],school:['education','school'],degree:['education','degree'],field:['education','field'],graduated:['education','graduationYear'],pronouns:['pronouns']};
  /** Puts a new answer first. The one before it is kept as another way to say it. True when something changed. */
  function put(person, {question, answer, own = false, country = '', instead = ''}) {
    const id = key(question), value = String(answer || '').trim().slice(0,2200);
    if (!id || !value) return false;
    person.answers ||= [];
    person.asked = (person.asked || []).filter(entry => key(entry.question) !== id);
    const known = person.answers.find(entry => key(entry.question) === id && (entry.country || '') === country);
    if (!known) {
      person.answers.push({question:tidy(question).slice(0,400),answer:value,...(own ? {own:true} : {}),...(country ? {country} : {})});
      person.answers = person.answers.slice(-MOST);
      return true;
    }
    if (known.answer === value) return false;
    // Another wording only helps where a form offers a list, so long texts are simply replaced. A change of mind is no other wording.
    const others = [known.answer,...(known.also || [])].filter(text => text.length <= 200 && !text.includes('\n') && !same(text,value) && !(instead && same(text,instead)) && !FormAnswers.opposite(text,value));
    known.answer = value;
    known.also = others.slice(0,OTHERS);
    if (!known.also.length) delete known.also;
    return true;
  }
  /** Does this question ask for something in the profile that is still empty? Then it is filled in there. */
  function fact(person, item) {
    const type = !item.part && FormAnswers.fact({label:item.q,kind:item.kind,type:''}), path = SLOTS[type];
    // "Canada (+1)" is no country to live in.
    if (!path || type === 'country' && /\bphone\b/i.test(item.q)) return false;
    let place = person.profile;
    for (const name of path.slice(0,-1)) place = place[name] ||= {};
    const name = path.at(-1);
    if (place[name] != null && String(place[name]).trim() || item.a.length > 300 || item.a.includes('\n')) return false;
    place[name] = item.a;
    return true;
  }
  /** What of a page is worth using again. by: "you" typed or chose it, "form" had it before AutoApply came. */
  function learn(person, job, items, before = [], always = false) {
    if (person.learn === false && !always) return 0;
    let count = 0;
    for (const item of items) {
      const field = {label:item.q,kind:item.kind};
      if (!FormAnswers.lasting(field) || /\((?:job|school) \d+\)$/.test(item.q) || item.part && item.q.includes(item.a)) continue;
      // A start date or the day of a signature is over soon.
      if (!item.part && /^(?:\d{4}-\d{2}(?:-\d{2})?|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/.test(item.a)) continue;
      if (item.by !== 'you') {
        // A draft may hold answers from an earlier visit. Those count only for real questions nobody has answered yet.
        if (item.by !== 'form' || item.part || key(item.q).split(' ').length < 5 || FormAnswers.saved(person,item.q,job)) continue;
      }
      if (fact(person,item)) {
        count++;
        continue;
      }
      const own = FormAnswers.intimate(item.q);
      let country = '';
      if (ApplicationMaterials.scoped.test(item.q) && !FormAnswers.countriesIn(item.q).length) {
        // "Are you allowed to work here?" is another question in every country.
        country = ApplicationMaterials.countryFor(job);
        if (!country) continue;
      }
      // Nothing new when the profile already says it.
      if (!FormAnswers.saved(person,item.q,job,false) && same(FormAnswers.answer(person,{kind:'text',type:'text',label:item.q,options:[]},job).value || '',item.a)) continue;
      const earlier = before.find(old => key(old.q) === key(item.q) && !same(old.a,item.a))?.a || '';
      if (put(person,{question:item.q,answer:item.a,own,country,instead:earlier})) count++;
    }
    return count;
  }
  const line = (value, max) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  // The name of a job or school behind a question is not part of it.
  const hidden = item => FormAnswers.secret.test(item.part ? item.q.replace(/\s\(.*\)$/,'') : item.q);
  /** Keeps only what belongs here. Used for pages, imports and what was sent directly. */
  const clean = items => (Array.isArray(items) ? items : []).slice(0,400).map(item => ({q:tidy(line(item?.q,600)),a:line(item?.a,4000),kind:line(item?.kind,12),part:['work','school'].includes(item?.part) ? item.part : '',
    by:['you','form'].includes(item?.by) ? item.by : 'auto',...(line(item?.step,80) ? {step:line(item.step,80)} : {})})).filter(item => item.q && item.a && !hidden(item));
  const pack = items => new Blob([JSON.stringify({v:1,items})],{type:'application/json'});
  async function read(personId, jobId) {
    try {
      const blob = await Desk.file(personId,fileOf(jobId));
      return blob ? clean(JSON.parse(await blob.text()).items) : [];
    } catch { return []; }
  }
  /** Adds one page to what is known of an application. The same question on a later visit takes the new answer. */
  function merge(old, items) {
    const id = item => `${item.part}|${key(item.q)}`, next = new Map(old.map(item => [id(item),item]));
    for (const item of items) next.set(id(item),item);
    return [...next.values()].slice(-400);
  }
  let chain = Promise.resolve();
  /** One page of a form, as it was when the applicant or Autopilot went on from it. */
  function keep(personId, jobId, {step = '', items = [], learn:wanted = true, except = false} = {}) {
    const next = chain.then(async () => {
      const page = clean(items).map(item => ({...item,...(step ? {step:line(step,80)} : {})}));
      if (!page.length) return {count:0};
      const old = await read(personId,jobId);
      const all = merge(old,page);
      let count = 0;
      await Desk.change(personId,(person,storage) => {
        const job = person.jobs.find(entry => entry.id === jobId);
        if (!job) return false;
        storage.put(fileOf(jobId),pack(all));
        job.given = {at:Date.now(),count:all.length};
        count = wanted ? learn(person,job,page,old) : 0;
        if (count) DeviceQueue.invalidate(person,except ? jobId : '');
      },{blobs:true});
      return {count};
    });
    chain = next.catch(() => {});
    return next;
  }
  /** What a form that is sent from here directly contains. */
  function fromSpec(spec, resume = '', data = {}) {
    const named = (spec.send || []).filter(name => name !== 'resume_file').map(name => [name.replace(/_/g,' ').replace(/^./,letter => letter.toUpperCase()),data[name]]);
    return clean([['Name',spec.name],['Email',spec.email],['Phone',spec.phone],...named,['Résumé',resume],...(spec.answers || []).map(({question,answer}) => [question,answer]),['Cover letter',spec.letter]].map(([q,a]) => ({q,a:a == null ? '' : String(a),kind:'text',by:'auto'})));
  }
  return {put,learn,clean,pack,read,keep,merge,fromSpec,fileOf};
})();

if (typeof VIEWS !== 'undefined') (() => {
  // ---- in one application ----
  const row = (item, label = item.q) => `<div><dt>${esc(label)}${item.by === 'you' ? ' <span class="chip">by you</span>' : ''}</dt><dd>${esc(item.a)}</dd></div>`;
  /** One page of the form. The fields of a past job or school stand together below its name. */
  function rows(items) {
    let owner = '';
    const lines = items.map(item => {
      const [,label,name] = item.part && /^(.*?)\s\(((?:[^()]|\([^()]*\))*)\)$/.exec(item.q) || [];
      const head = name && name !== owner ? `<div class="of">${esc(name)}</div>` : '';
      owner = name || '';
      return head + row(item,label);
    });
    return `<dl>${lines.join('')}</dl>`;
  }
  /** The answers of one application, page by page. They are read when someone opens them. */
  AnswerBook.view = job => job.given?.count ? `<details class="given" data-given="${esc(job.id)}"><summary>${job.state === 'submitted' ? 'What you answered' : 'Answers so far'} <span class="muted">${job.given.count}</span></summary><div class="given-in"><p class="muted" role="status">Opening…</p></div></details>` : '';
  document.addEventListener('toggle',async event => {
    const box = event.target.closest?.('details[data-given]');
    if (!box?.open || box.dataset.ready) return;
    box.dataset.ready = '1';
    const owner = S.userId, items = await AnswerBook.read(owner,box.dataset.given);
    if (owner !== S.userId || !box.isConnected) return;
    const steps = [...new Set(items.map(item => item.step || ''))];
    $('.given-in',box).innerHTML = items.length ? `${steps.map(step => `${step ? `<h3>${esc(step)}</h3>` : ''}${rows(items.filter(item => (item.step || '') === step))}`).join('')}<div class="row"><button type="button" class="btn sm" data-copy-given="${esc(box.dataset.given)}">${ICON.clipboard} Copy all</button></div>` :
      '<p class="muted">These answers are no longer on this device.</p>';
  },true);
  document.addEventListener('click',async event => {
    const press = event.target.closest('[data-copy-given]');
    if (!press) return;
    const items = await AnswerBook.read(S.userId,press.dataset.copyGiven);
    try {
      await navigator.clipboard.writeText(items.map(item => `${item.q}\n${item.a}`).join('\n\n'));
      toast('Answers copied.');
    } catch { toast('This browser blocked copying.',true); }
  });

  // ---- all saved answers ----
  const chip = text => `<span class="alt" data-alt="${esc(text)}"><button type="button" data-alt-first title="Use this one first">${esc(text)}</button><button type="button" data-alt-drop aria-label="Remove ${esc(text)}">×</button></span>`;
  const lines = (text, width) => Math.min(6,Math.max(1,Math.ceil(String(text || '').length / width)));
  const entry = (item = {}, i = '') => `<article class="answer" data-answer-row="${i}">
      <label class="f"><span>Question</span><textarea maxlength="400" data-question rows="${lines(item.question,38)}" placeholder="For example: Preferred work location">${esc(item.question || '')}</textarea></label>
      <label class="f"><span>Your answer</span><textarea data-answer maxlength="2200" rows="${lines(item.answer,46)}">${esc(item.answer || '')}</textarea></label>
      <div class="alts"><span class="label" data-alt-label ${item.also?.length ? '' : 'hidden'}>Where a form doesn’t offer that:</span><span data-alts>${(item.also || []).map(chip).join('')}</span><input maxlength="200" data-alt-new placeholder="Another answer" aria-label="Another answer to this question" hidden><button type="button" class="link" data-alt-add>${ICON.plus} Another answer</button></div>
      <button type="button" class="icon-btn" data-remove-answer aria-label="Remove this question" title="Remove">${ICON.trash}</button></article>`;
  const readRow = (row, old) => {
    // A wording that was typed but not added yet counts too.
    const also = [...[...row.querySelectorAll('[data-alt]')].map(item => item.dataset.alt),$('[data-alt-new]',row).value.trim()].filter(Boolean);
    return {...(old?.own ? {own:true} : {}),...(old?.country ? {country:old.country} : {}),question:$('[data-question]',row).value.trim(),answer:$('[data-answer]',row).value.trim(),...(also.length ? {also} : {})};
  };
  VIEWS.answers = view => {
    const person = S.user, owner = person.id;
    const list = person.answers || [];
    ProfilePage.show(view,'answers',() => `<form id="answersForm" class="stack"><section class="card"><div class="row"><h2>Saved answers</h2><span class="spacer"></span><button class="btn sm" id="addAnswer" type="button">${ICON.plus} Add</button></div>
        <p class="muted">What AutoApply fills in when an employer asks. An answer you give on a form, or change there, goes first the next time. The others are tried when a form does not offer it.</p>
        <label class="check" style="margin:12px 0 0"><input type="checkbox" name="learn" ${person.learn === false ? '' : 'checked'}><span>Keep the answers I give on employers’ forms<small>Never passwords, codes, identity numbers or dates of birth.</small></span></label>
        ${list.length > 6 ? `<div class="search" style="margin-top:14px">${ICON.search}<input type="search" id="findAnswer" placeholder="Search ${list.length} questions" aria-label="Search your saved answers"></div>` : ''}
        <div id="answerList">${list.map((item,i) => ({item,i})).reverse().map(({item,i}) => entry(item,i)).join('')}</div>
        <p class="muted" id="noAnswers" ${list.length ? 'hidden' : ''}>Nothing yet. Answers you give while applying are added here.</p></section>
      <div class="row save-actions sticky-save"><button class="btn primary" id="saveAnswers">Save answers</button><span class="fine">Stored in this browser only.</span></div></form>`,{still:true});
    const form = $('#answersForm',view), box = $('#answerList',form);
    Unsaved.watch(form);
    form.onclick = event => {
      const row = event.target.closest('.answer');
      if (event.target.closest('#addAnswer')) {
        box.insertAdjacentHTML('afterbegin',entry());
        $('#noAnswers',form).hidden = true;
        $('[data-question]',box).focus();
        Unsaved.mark(form);
      }
      if (!row) return;
      const add = () => {
        const field = $('[data-alt-new]',row), text = field.value.trim(), asks = field.hidden || !!text;
        $('[data-alt-label]',row).hidden = false;
        if (text) $('[data-alts]',row).insertAdjacentHTML('beforeend',chip(text));
        field.value = '';
        field.hidden = !asks;
        if (asks) field.focus();
      };
      const alt = event.target.closest('[data-alt]');
      if (event.target.closest('[data-alt-add]')) add();
      else if (event.target.closest('[data-alt-drop]')) alt.remove();
      else if (event.target.closest('[data-alt-first]')) {
        const answer = $('[data-answer]',row), old = answer.value.trim();
        answer.value = alt.dataset.alt;
        alt.remove();
        if (old && old.length <= 200) $('[data-alts]',row).insertAdjacentHTML('afterbegin',chip(old));
      } else if (event.target.closest('[data-remove-answer]')) row.remove();
      else return;
      Unsaved.mark(form);
    };
    form.onkeydown = event => {
      if (event.key !== 'Enter' || !event.target.matches('[data-alt-new]')) return;
      event.preventDefault();
      event.target.closest('.alts').querySelector('[data-alt-add]').click();
    };
    if ($('#findAnswer',form)) $('#findAnswer',form).oninput = event => {
      event.stopPropagation();
      const words = JobSearch.clean(event.target.value).split(' ').filter(Boolean);
      for (const row of box.children) {
        const text = JobSearch.clean(`${$('[data-question]',row).value} ${$('[data-answer]',row).value}`);
        row.hidden = !words.every(word => text.includes(word));
      }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (owner !== S.userId) return;
      const rows = [...box.children].reverse().map(row => ({old:list[row.dataset.answerRow],now:readRow(row,list[row.dataset.answerRow])})).filter(({now}) => now.question || now.answer);
      if (rows.some(({now}) => !now.question || !now.answer)) return toast('Every question needs an answer. Fill it in or remove the row.',true);
      if (rows.some(({now}) => FormAnswers.secret.test(now.question))) return toast('Leave out passwords, codes and identity numbers.',true);
      const send = $('#saveAnswers',form);
      send.disabled = true;
      try {
        await editSettings(current => {
          // A form in another tab may have added or changed some since this page was opened. Those stay.
          const id = item => `${FormAnswers.key(item.question)}|${item.country || ''}`, latest = new Map(current.answers.map(item => [id(item),item])), shown = new Set(list.map(id));
          const text = item => JSON.stringify([item.question,item.answer,item.also || []]);
          current.answers = [...rows.map(({old,now}) => old && text(old) === text(now) && latest.get(id(old)) || now),...current.answers.filter(item => !shown.has(id(item)))];
          current.learn = form.elements.learn.checked;
        });
        Unsaved.clear();
        toast('Answers saved.');
        if (view.isConnected && S.tab === 'answers') render();
      } catch (error) {
        fail(error);
        send.disabled = false;
      }
    };
  };
})();
