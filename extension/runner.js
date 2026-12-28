// Works through one application on the employer's own page. It asks the AutoApply website
// for each answer, stops for anything only the applicant can do, and presses the final
// button only after AutoApply has agreed. It never solves or hides from a security check.
(() => {
  if (globalThis.autoApplyRunner || window.top !== window) return;
  globalThis.autoApplyRunner = true;
  const call = message => chrome.runtime.sendMessage({...message,from:'runner'});
  const slow = ms => new Promise(done => setTimeout(done,ms));
  // Timers in a background tab run once a minute at worst. The extension keeps time instead.
  const wait = ms => call({type:'wait',ms}).then(ok => ok || slow(ms),() => slow(ms));
  const kit = AutoApplyEngine('',{wait});
  const {tidy,plain,caption,node,row,button} = kit;
  const {SEND,NEXT,JOIN,ENTER} = kit.buttons;
  const straight = value => tidy(value).replace(/[’‘]/g,"'");

  const SENT = /\b(?:thank(?:s| you)(?: so much| very much)? for (?:applying|(?:submitting |sending )?(?:us )?your (?:job )?application)|application (?:has been |was |is |has )?(?:now )?(?:been )?(?:successfully )?(?:submitted|received|sent|complete)(?: successfully)?|(?:successfully|we(?:'ve| have)(?: successfully)?) (?:received|submitted) your (?:job )?application|you(?:'ve| have) successfully (?:applied|submitted))\b/i;
  const ALREADY = /\b(?:you(?:'ve| have)? already (?:applied|submitted (?:an|your) application)|already applied (?:to|for) this|duplicate application)\b/i;
  const CLOSED = /\b(?:no longer (?:accepting|available|open|active|posted|exists)|(?:job|position|role|posting|vacancy|requisition)(?: you are looking for)? (?:has been |is |was |has )?(?:been )?(?:filled|closed|expired|removed|not found)|(?:page|job) (?:you(?:'re| are) looking for )?(?:doesn't|does not|can't|cannot) (?:exist|be found))\b/i;
  const MAIL = /\b(?:(?:verify|confirm|activate|validate) your (?:e-?mail|account)|(?:sent|emailed) (?:you )?(?:an? |the )?(?:e-?mail|link|verification|activation|confirmation)|check your (?:e-?mail|inbox))\b/i;
  const TAKEN = /already (?:exists?|in use|registered|taken|associated|been (?:used|registered)|ha(?:s|ve) an account)/i;
  const VERIFY = /^(?:verify|confirm|submit|continue|next|verify (?:code|email|account|my account)|submit code)$/;
  const APPLY = /^(?:apply(?: now| here| online| today| manually)?(?: (?:for|to) (?:this|the) (?:job|position|role|opening)(?: online| now)?)?|(?:start|begin|continue|open) (?:your |my |the |an )?application(?: form)?|i'm interested|apply on (?:the )?(?:company|employer) (?:web)?site|apply for (?:job|position))$/;
  const AWAY = /linked ?in|indeed|facebook|google|xing|seek|glassdoor|last application|autofill|r[eé]sum[eé]|refer|share|save|alert/i;
  const HELD = {
    stopped:'AutoApply is stopped. Press Resume in AutoApply, then Continue here. Or send it yourself.',
    submit:'Everything is filled in. Look it over and press the employer’s Submit button.'
  };

  let memory = {steps:0,openers:0,frames:0,logins:0,switches:0,silent:0,reloads:0,stalls:0,rounds:0,pressed:0,byHand:0,openedAt:0,account:'',signing:'',parked:'',codes:0,said:''};
  let job = {};
  let over = false;
  let again = false;
  let idleSince = Date.now();
  let changedAt = Date.now();
  const keep = () => call({type:'keep',memory});

  new MutationObserver(list => {
    if (list.some(item => item.target !== document.documentElement)) changedAt = Date.now();
  }).observe(document,{subtree:true,childList:true,characterData:true});
  let resume = null;
  chrome.runtime.onMessage.addListener((message,sender,respond) => {
    if (message.type === 'again') again = true;
    if (message.type === 'resume' && resume) {
      resume();
      respond({ok:true});
    }
  });

  // ---- reading the page ----
  const pageText = () => straight(document.body?.innerText.slice(0,30000));
  const elsewhere = 'header,footer,nav,[role=search],[role=navigation],[role=banner],[role=contentinfo]';
  const entriesNow = () => kit.scan().filter(entry => !entry.el.closest(elsewhere) && !entry.el.form?.matches('[role=search]') &&
    entry.type !== 'search' && !/^(?:search|keywords?\b|find (?:a )?jobs?|job alert)/i.test(entry.label));
  const asEntry = el => ({el});
  const contact = entry => /\b(?:first|last|given|family|full|legal|your) ?name\b|^name\b|e-?mail|phone|mobile|\btel\b/i.test(`${entry.label} ${entry.hint || ''} ${entry.autocomplete || ''}`);
  const isFile = entry => entry.kind === 'file';
  const settledFile = entry => isFile(entry) && kit.notes.get(entry.label) === 'done';
  const missing = entries => entries.filter(entry => entry.required && !entry.done && !settledFile(entry));
  const bad = entries => entries.filter(entry => !missing([entry]).length && !settledFile(entry) &&
    ((entry.items || [entry.el]).some(el => el.getAttribute('aria-invalid') === 'true') || entry.el.form && !entry.el.form.noValidate && entry.el.willValidate && !entry.el.validity.valid));
  function alerts() {
    const found = kit.finder()('[role=alert],[aria-live=assertive],[data-automation-id=errorMessage],[class*="error" i],[class*="invalid-feedback" i]')
      .filter(el => kit.visible(el) && !el.matches('input,select,textarea,form,label,button'));
    const texts = found.filter(el => !found.some(other => other !== el && el.contains(other))).map(el => straight(el.innerText)).filter(text => text.length > 3);
    return [...new Set(texts)].join(' · ').slice(0,300);
  }
  /** Many sign-in pages write their refusal as plain text. */
  const REFUSED = /\b(?:incorrect|invalid|wrong|not recogni[sz]ed|(?:doesn't|does not|didn't|did not|do not|don't) match|locked|(?:can't|cannot|could not|couldn't) (?:find|sign)|already (?:exists?|in use|registered|taken))\b/i;
  const trouble = () => alerts() || [...new Set((document.body?.innerText || '').split('\n').map(straight).filter(line => line.length < 200 && REFUSED.test(line)))].join(' · ').slice(0,300);
  const shape = () => [location.href.split('#')[0],kit.passwords().length,kit.codeBoxes().length,kit.challenge(),
    ...entriesNow().map(entry => entry.kind + entry.label)].join('|');
  /** Buttons and links whose text says exactly this. */
  function named(test, skip) {
    return kit.finder()('button,a,input[type=submit],input[type=button],[role=button],[role=link],[data-automation-id=click_filter]').filter(el => {
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || !kit.visible(el)) return false;
      const texts = [caption(el),el.textContent].map(text => plain(text).slice(0,90));
      return texts.some(text => test.test(text)) && !(skip && texts.some(text => skip.test(text)));
    });
  }
  function isForm(entries) {
    if (!entries.length) return false;
    if (memory.steps || entries.some(isFile)) return true;
    const send = kit.control(SEND,entries) || kit.control(NEXT,entries);
    const people = entries.filter(contact).length;
    return people > 1 && (!!send || !opener()) || memory.openers > 0 && !!send;
  }
  function opener() {
    const hits = named(APPLY,AWAY).filter(el => !el.closest('footer'));
    const tabs = [...document.querySelectorAll('[role=tab]')].filter(el => kit.visible(el) && el.getAttribute('aria-selected') !== 'true' && /^(?:application(?: form)?|apply(?: now)?)$/.test(plain(caption(el))));
    return hits.find(el => /manually/i.test(caption(el))) || tabs[0] || hits[0] || null;
  }
  async function settle(quiet = 450, limit = 6000) {
    const end = Date.now() + limit;
    while (Date.now() < end && !kit.halted() && (document.readyState === 'loading' || Date.now() - changedAt < quiet)) await wait(120);
  }
  function click(el) {
    changedAt = Date.now();
    if (/^(?:BUTTON|A|INPUT)$/.test(el.nodeName)) el.click();
    else kit.press(el);
  }

  // ---- talking to AutoApply ----
  let statusText = '';
  function status(text) {
    if (text === statusText) return;
    statusText = text;
    kit.show(node('p',{},node('strong',{},text)),node('p',{},node('small',{},`${job.title || 'This job'}. You can leave this tab in the background.`)),
      row(button('Stop',() => kit.halt(true))));
    call({type:'status',text}).catch(() => {});
  }
  /** Repeats a request while AutoApply is closed or offline, so nothing is lost. */
  async function insist(message) {
    let shown = '';
    for (let tries = 0; !over; tries++) {
      const reply = await call(message).catch(() => ({away:true}));
      if (!reply || reply.stale) {
        over = true;
        kit.close();
        return {stale:true};
      }
      if (!reply.away) return reply;
      const why = reply.stopped ? 'stopped' : 'away';
      if (why !== shown) kit.show(node('p',{},node('strong',{},reply.stopped ? 'AutoApply is stopped.' : 'Waiting for AutoApply.')),
        node('p',{},`${reply.stopped ? 'Press Resume in AutoApply.' : 'Open AutoApply in this browser and sign in.'} This form carries on by itself.`));
      shown = why;
      statusText = '';
      await wait(Math.min(15000,2000 + tries * 1000));
    }
    return {stale:true};
  }
  const site = body => insist({type:'ask',body});
  async function finish(result) {
    const reply = await insist({type:'finish',result:{host:location.hostname,...result}});
    if (reply.stale) return;
    if (reply.hold) return hold();
    if (['unsure','halted'].includes(result.state)) return watch(result.state);
    over = true;
    kit.close();
  }
  /** Leaves the form as it is until the missing answers are saved in AutoApply. */
  async function hold() {
    statusText = '';
    kit.show(node('p',{},node('strong',{},'An answer is missing.')),node('p',{},'Give it in AutoApply. This form then carries on by itself.'));
    await new Promise(done => { resume = done; });
    resume = null;
    memory.rounds = 0;
    idleSince = Date.now();
    status('Continuing…');
  }
  /** After an unclear send or Stop: only looks for the employer's own confirmation. */
  async function watch(state) {
    kit.halt(true);
    kit.show(node('p',{},node('strong',{},state === 'unsure' ? 'Check whether this was sent.' : 'Stopped.')),
      node('p',{},state === 'unsure' ? 'The page did not confirm it. AutoApply will not send it again.' : 'Nothing else will be filled in. You can finish this form yourself.'));
    while (!over) {
      await slow(1500);
      if ((memory.pressed || memory.byHand) && !entriesNow().length && SENT.test(pageText())) {
        kit.halt(false);
        return finish({state:'sent'});
      }
    }
  }
  /** What the applicant has to press or fill in now. */
  const spot = () => kit.finder()('iframe,.cf-turnstile').find(el => kit.visible(el) && /captcha|turnstile|challenges|arkose/i.test(`${el.src || ''} ${el.className}`) && el.getBoundingClientRect().width > 100) ||
    kit.codeBoxes()[0] || kit.passwords()[0] || kit.onward(entriesNow());
  /** Brings that part of the page into view and moves the panel off it. */
  function clear(el) {
    const panel = kit.shown();
    if (!el || !panel) return;
    el.scrollIntoView({block:'center'});
    const {style} = panel.host;
    const put = (side,edge) => {
      for (const name of ['left','right','top','bottom']) style[name] = [side,edge].includes(name) ? '12px' : 'auto';
      const a = panel.host.getBoundingClientRect(), b = el.getBoundingClientRect();
      return a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom;
    };
    if ([['right','top'],['right','bottom'],['left','top'],['left','bottom']].some(place => put(...place))) return;
    panel.size(true);
    put('right','top') || put('right','bottom');
  }
  /** Hands over to the applicant and carries on as soon as the page moves. */
  async function park(why, text, ready) {
    memory.parked = why;
    await keep();
    const reply = await insist({type:'park',why,text});
    if (reply.stale) return;
    let go = false;
    again = false;
    statusText = '';
    kit.show(node('p',{},node('strong',{},text)),node('p',{},node('small',{},'AutoApply carries on by itself after that.')),
      row(button('Continue',() => { go = true; },true),button('Stop',() => kit.halt(true))));
    clear(spot());
    const before = shape();
    while (!go && !again && !over && !kit.halted()) {
      await slow(800);
      if (memory.byHand && SENT.test(pageText()) && !entriesNow().length) break;
      if (ready ? ready() : shape() !== before) break;
    }
    const pushed = go || again;
    memory.parked = '';
    idleSince = Date.now();
    await keep();
    if (!kit.halted()) status('Continuing…');
    return pushed ? 'pushed' : 'moved';
  }

  // ---- filling ----
  const describe = entry => ({kind:entry.kind === 'pick' ? 'combo' : entry.kind,type:entry.type || '',label:entry.label,hint:entry.hint || '',
    placeholder:entry.placeholder || '',autocomplete:entry.autocomplete || '',max:entry.max || 0,accept:entry.accept || '',required:!!entry.required,
    part:entry.part || '',row:entry.row || 0,
    options:(entry.options || []).slice(0,60).map(text => text.slice(0,160))});
  const keyOf = entry => `${entry.kind}|${entry.label}`;
  const same = old => entriesNow().find(item => item.el === old.el || !old.el.isConnected && keyOf(item) === keyOf(old));
  // What AutoApply put in, so a site's later guess from the résumé can be put right.
  const placed = new Map();
  const spoiled = () => entriesNow().filter(entry => entry.done && kit.differs(entry,placed.get(keyOf(entry))));
  let past = null;
  /** The applicant's jobs and schools, for a form that takes them one by one. Asked for only then. */
  async function pastJobs() {
    if (!kit.ledgers().length) return null;
    if (!past) {
      const reply = await site({what:'history'});
      if (reply.stale) return null;
      past = {work:reply.history?.work || [],schools:reply.history?.schools || []};
      kit.expectPast(past);
    }
    return past.work.length || past.schools.length ? past : null;
  }
  /** An answer the applicant gave earlier for exactly this job or school. */
  async function known(entries) {
    const reply = await site({what:'answers',fields:entries.map(describe)});
    for (const answer of reply.fills || []) {
      const now = entries[answer.i] && same(entries[answer.i]);
      if (now && !now.done) await kit.fill(now,answer).catch(() => {});
    }
    if (reply.fills?.length) await settle(200,1500);
  }
  /** Fills what AutoApply can answer. Returns the questions it could not. */
  async function fillAll(only = () => true) {
    const tried = new Set();
    const options = new Map();
    for (let round = 0; round < 5 && !kit.halted(); round++) {
      const open = entriesNow().filter(only).filter(entry => !tried.has(keyOf(entry)) && (entry.done ? entry.kind === 'text' && contact(entry) : !settledFile(entry)));
      if (!open.length) break;
      open.forEach(entry => tried.add(keyOf(entry)));
      const reply = await site({what:'answers',fields:open.map(describe)});
      if (reply.stale) return null;
      for (const file of reply.files || []) {
        const entry = open[file.i];
        if (kit.halted() || !entry) break;
        const bytes = Uint8Array.from(atob(file.data),letter => letter.charCodeAt(0));
        try {
          if (kit.attach(entry,{name:file.name,type:file.type,bytes})) {
            kit.notes.set(entry.label,'done');
            if (file.kind === 'resume') memory.attachedAt = Date.now();
          }
        } catch { /* Asked for below when it is required. */ }
        // Many forms read the résumé and redraw. Wait before typing over them.
        await wait(file.kind === 'resume' ? 1500 : 200);
        await settle();
      }
      for (const answer of reply.fills || []) {
        if (kit.halted()) break;
        const entry = open[answer.i] && same(open[answer.i]);
        if (!entry) continue;
        if (answer.value) placed.set(keyOf(entry),answer);
        if (entry.done && !kit.differs(entry,answer)) continue;
        try { await kit.fill(entry,answer); }
        catch { /* Asked for below when it is required. */ }
        await wait(30);
      }
      await settle(250,2500);
    }
    // A closed list gives no hint of its answers. Open it once and try again with them.
    for (const entry of missing(entriesNow().filter(only)).filter(entry => ['combo','pick'].includes(entry.kind))) {
      if (kit.halted()) break;
      const list = await kit.choices(entry).catch(() => []);
      if (!list.length) continue;
      options.set(keyOf(entry),list);
      const reply = await site({what:'answers',fields:[{...describe(entry),options:list}]});
      if (reply.stale) return null;
      const now = same(entry);
      if (reply.fills?.length && now && !now.done) await kit.fill(now,reply.fills[0]).catch(() => {});
      await settle(250,2000);
    }
    return missing(entriesNow().filter(only)).map(entry => ({...entry,options:options.get(keyOf(entry)) || entry.options || []}));
  }
  const need = (entry, wrong = false) => ({label:entry.label,kind:entry.kind,type:entry.type || '',options:(entry.options || []).slice(0,60).map(text => text.slice(0,160)),
    max:entry.max || 0,wrong,accept:entry.accept || '',hint:entry.hint || ''});
  const askFor = (list, wrong = []) => finish({state:'missing',needs:[...list.map(entry => need(entry)),...wrong.map(entry => need(entry,true))]});
  /** A check that often clears by itself. Hands over when it does not. */
  async function guarded() {
    if (!kit.challenge()) return false;
    status('Waiting for the page’s security check…');
    if (await kit.until(() => !kit.challenge(),9000)) return false;
    await park('challenge','Complete the security check on this page.',() => !kit.challenge());
    return true;
  }

  // ---- the steps ----
  async function formStep() {
    status('Filling in the form…');
    const history = await pastJobs();
    if (over || kit.halted()) return;
    // The fields of past jobs wait until the site has read the résumé.
    let open = await fillAll(history ? entry => !entry.base : undefined);
    if (!open || kit.halted()) return;
    if (memory.attachedAt) {
      // Reading the résumé can take the site a few seconds, and it may change the form again.
      const reading = () => Date.now() - memory.attachedAt < 3500 || /\b(?:pars|analy[sz]|read|process|upload)ing (?:your )?(?:r[eé]sum[eé]|cv|file)\b/i.test(pageText());
      await kit.until(() => !reading(),20000);
      memory.attachedAt = 0;
      await settle();
      if (!history && missing(entriesNow()).length !== open.length) open = await fillAll();
      if (!open || kit.halted()) return;
    }
    if (history) {
      status('Filling in your past jobs and schools…');
      await kit.fillPast(history,known);
      await settle();
      if (kit.halted()) return;
      open = await fillAll();
      if (!open || kit.halted()) return;
    }
    for (const entry of spoiled()) await kit.fill(entry,placed.get(keyOf(entry))).catch(() => {});
    await settle(200,1500);
    const guess = spoiled()[0];
    if (guess) return park('stuck',`“${guess.label.slice(0,60)}” on this form is not what you saved. Correct it here.`,() => !spoiled().length);
    if (open.length) return askFor(open);
    const wrong = await kit.until(() => !bad(entriesNow()).length,1500) ? [] : bad(entriesNow());
    if (wrong.length) return askFor([],wrong);
    if (await guarded()) return;
    const target = await kit.until(() => kit.onward(entriesNow()),4000);
    if (!target) return park('stuck','This form needs a look. Finish it here, or press its button yourself.',() => !!kit.onward(entriesNow()));
    memory.steps++;
    memory.stalls ||= 0;
    if (SEND.test(plain(caption(target)))) return sendStep(target);
    await keep();
    return pressStep(target);
  }
  async function pressStep(target) {
    const before = shape();
    const said = alerts();
    status('Going to the next step…');
    click(target);
    const moved = await kit.until(() => shape() !== before || alerts() && alerts() !== said || SENT.test(pageText()),15000);
    if (kit.halted()) return;
    await settle();
    const now = entriesNow();
    if (moved && alerts() && alerts() !== said) {
      const open = missing(now), wrong = bad(now);
      if (open.length || wrong.length) return askFor(open,wrong);
      if (shape() === before) return park('stuck',`The form says: ${alerts().slice(0,180)}`);
    }
    if (!moved && ++memory.stalls > 1) {
      memory.stalls = 0;
      return park('press',`Press “${tidy(caption(target)).slice(0,30)}” on this page. The site did not accept AutoApply’s press.`);
    }
  }
  /** The last button. AutoApply marks the job as sending before anything is pressed. */
  async function sendStep(target) {
    const gate = await site({what:'gate'});
    if (gate.stale || kit.halted()) return;
    if (gate.hold === 'cap') return finish({state:'cap'});
    if (!gate.ok) return park(gate.hold === 'stopped' ? 'stopped' : 'submit',HELD[gate.hold] || HELD.submit);
    if (!target.isConnected) return;
    status('Sending your application…');
    memory.said = alerts();
    memory.pressed = Date.now();
    await keep();
    const before = shape();
    click(target);
    await kit.until(() => shape() !== before || SENT.test(pageText()) && !entriesNow().length || alerts() !== memory.said,20000);
    await settle();
  }
  /** Something was sent, or may have been. Never fills or presses again unless the form came back. */
  async function afterSend(entries, text) {
    const since = Date.now() - (memory.pressed || memory.byHand);
    if (ALREADY.test(text) && !entries.length) return finish({state:'duplicate'});
    if (kit.challenge()) {
      await park('challenge','Complete the security check on this page.',() => !kit.challenge());
      const done = await kit.until(() => SENT.test(pageText()) && !entriesNow().length,12000);
      // The check came up instead of sending, and the full form is still here.
      if (!done && !kit.halted() && entriesNow().length && !missing(entriesNow()).length && !alerts() && kit.control(SEND,entriesNow()) && !memory.repressed) {
        memory.repressed = true;
        memory.pressed = 0;
        await keep();
        return sendStep(kit.control(SEND,entriesNow()));
      }
      return;
    }
    if (entries.length && memory.pressed) {
      const open = missing(entries), wrong = bad(entries);
      const said = alerts();
      if (open.length || wrong.length) {
        memory.pressed = 0;
        await keep();
        return askFor(open,wrong);
      }
      if (said && said !== memory.said && kit.control(SEND,entries)) {
        memory.pressed = 0;
        await keep();
        return park('stuck',`The form says: ${said.slice(0,180)}`);
      }
    }
    if (since < 20000) return wait(700);
    return finish({state:'unsure'});
  }
  async function accountStep(secret, entries) {
    const info = await site({what:'password'});
    if (info.stale) return;
    if (info.need) return finish({state:'missing',needs:[info.need]});
    const known = memory.account || info.known;
    const creating = secret.length > 1 || !!kit.control(JOIN,entries) && !kit.control(ENTER,entries);
    if (creating === !!known && memory.switches < 3) {
      const pick = known ? /^(?:sign in|log ?in|sign in (?:here|instead)|already have an account.*)$/ : /^(?:create (?:an? )?(?:new )?account|sign up|register(?: now)?|don't have an account.*|new user.*|create profile)$/;
      const link = named(pick).find(el => !el.closest(elsewhere)) || (known ? null : named(pick)[0]);
      if (link) {
        memory.switches++;
        await keep();
        const before = shape();
        click(link);
        await kit.until(() => shape() !== before,6000);
        return;
      }
    }
    if (memory.logins > 1) return park('login','Sign in to this employer’s site yourself. AutoApply could not.');
    status(creating ? 'Creating your account with this employer…' : 'Signing in to your account with this employer…');
    const open = await fillAll();
    if (!open || kit.halted()) return;
    // An unticked box beside a new account is a consent only the applicant can give.
    const consents = creating ? entriesNow().filter(entry => entry.kind === 'agree' && !entry.done && /agree|accept|consent|acknowledge|terms|privacy|read/i.test(entry.label)) : [];
    const list = [...open,...consents.filter(entry => !open.some(item => item.label === entry.label))];
    if (list.length) return askFor(list);
    for (const el of kit.passwords()) {
      kit.enter(el);
      kit.write(el,info.password);
      kit.leave(el);
    }
    await settle(250,2000);
    if (await guarded()) return;
    const target = await kit.until(() => kit.onward(entriesNow()),4000);
    if (!target) return park('login',creating ? 'Finish creating your account on this page.' : 'Sign in on this page.');
    memory.signing = creating ? 'create' : 'enter';
    await keep();
    const said = trouble();
    const before = shape();
    click(target);
    const moved = await kit.until(() => shape() !== before || trouble() && trouble() !== said,18000);
    if (kit.halted()) return;
    await settle();
    const now = trouble();
    if (now && now !== said && kit.passwords().length) {
      memory.signing = '';
      if (creating && TAKEN.test(now)) memory.account = 'exists';
      else if (MAIL.test(now)) return mailStep();
      else {
        memory.logins++;
        // The site may not know this address yet. Make the account instead, if the page offers that.
        // Never try the same password twice: sites lock accounts for it.
        const fresh = !creating && memory.account !== 'exists' && memory.logins < 2 && named(NEWCOMER).length > 0;
        if (!fresh) memory.logins = 2;
        if (fresh) {
          memory.account = '';
          memory.switches = 0;
          if (info.known) await site({what:'account',forget:true});
        } else return park('login',`${creating ? 'The site did not create the account' : 'The site did not accept the sign-in'}: ${now.slice(0,140)}`);
      }
      return keep();
    }
    if (creating && kit.passwords().length === 1) {
      memory.account = 'made';
      memory.signing = '';
      await site({what:'account'});
      return keep();
    }
    if (!moved) {
      memory.signing = '';
      if (++memory.silent > 1) {
        memory.silent = 0;
        memory.signing = creating ? 'create' : 'enter';
        await park('press',`Press “${tidy(caption(target)).slice(0,30)}” on this page. This site only accepts that from you.`,() => !kit.passwords().length || shape() !== before);
      }
    }
  }
  async function codeStep(boxes, entries) {
    if (memory.pressed) memory.pressed = 0;
    await keep();
    const full = () => {
      const now = kit.codeBoxes();
      return !now.length || now.every(el => el.value.trim().length >= (now.length > 1 ? 1 : Math.max(4,Math.min(el.maxLength > 0 ? el.maxLength : 4,8))));
    };
    if (!full()) {
      status('Looking for the code the employer emailed…');
      const asked = memory.askedAt ||= Date.now();
      await keep();
      let code = '';
      while (!memory.codes && Date.now() - asked < 90000 && !kit.halted() && !full()) {
        const reply = await call({type:'code',length:boxes.length > 1 ? boxes.length : 0,since:asked}).catch(() => ({off:true}));
        if (reply?.off || reply?.code) {
          code = reply.code || '';
          break;
        }
        await wait(5000);
      }
      if (code) {
        memory.codes++;
        const now = kit.codeBoxes();
        now.forEach((el,i) => {
          kit.enter(el);
          kit.write(el,now.length > 1 ? code[i] : code);
          kit.leave(el);
        });
        await wait(400);
      } else if (!full()) await park('code','Enter the code from the employer’s email on this page.',full);
    }
    if (kit.halted() || over || !kit.codeBoxes().length) return;
    await settle();
    const now = kit.codeBoxes();
    if (!now.length) return;
    const fields = [...entriesNow(),...now.map(asEntry)];
    const target = await kit.until(() => kit.control(SEND,fields) || kit.control(VERIFY,fields),4000);
    if (!target) return park('code','Confirm the code on this page.',() => !kit.codeBoxes().length);
    if (entries.length && memory.steps) await sendStep(target);
    else {
      const before = shape();
      const said = alerts();
      click(target);
      await kit.until(() => shape() !== before || alerts() !== said,15000);
      await settle();
    }
    if (kit.codeBoxes().length && !SENT.test(pageText()) && !kit.halted() && !over && alerts()) {
      memory.pressed = 0;
      await keep();
      await park('code','That code was not accepted. Use the newest one from your email.',() => !kit.codeBoxes().length);
    }
  }
  async function mailStep() {
    const result = await park('mail','Open the employer’s email and press its link. Then come back here.');
    if (result !== 'pushed' || over) return;
    // The link opened its own tab. Start this job's form again, now with a working account.
    memory.account = 'made';
    memory.openers = memory.switches = 0;
    await site({what:'account'});
    await keep();
    location.assign(job.url);
    await slow(8000);
  }
  const GUEST = /^(?:(?:continue|apply|proceed)(?: as)?(?: an?)? guest|(?:apply|continue) without (?:an account|registering|signing (?:in|up)|creating an account)|skip (?:sign in|registration))$/;
  const NEWCOMER = /^(?:create (?:an? |my |your )?(?:new )?(?:account|profile)|sign up|register(?: now)?|i'm (?:a )?new(?: here| user)?|new (?:user|applicant|candidate))$/;
  const RETURNING = /^(?:sign in|log ?in|i have an account|returning (?:user|applicant|candidate))$/;
  /** A page between the job and its form that asks who the applicant is. */
  async function forkStep() {
    const inside = el => !el.closest(elsewhere);
    const guest = named(GUEST).find(inside);
    const make = named(NEWCOMER).find(inside);
    const enter = named(RETURNING).find(inside);
    if (!guest && !make && !enter || (memory.forks || 0) > 2) return false;
    let target = guest;
    if (!target) {
      const info = await site({what:'password'});
      if (info.stale) return true;
      if (info.need) {
        await finish({state:'missing',needs:[info.need]});
        return true;
      }
      target = memory.account || info.known ? enter || make : make || enter;
    }
    memory.forks = (memory.forks || 0) + 1;
    memory.openedAt = Date.now();
    await keep();
    const before = shape();
    click(target);
    await kit.until(() => shape() !== before,6000);
    return true;
  }
  function hostedFrame() {
    return [...document.querySelectorAll('iframe')].find(frame => {
      try {
        const url = new URL(frame.src);
        const box = frame.getBoundingClientRect();
        return url.protocol === 'https:' && box.width > 250 && box.height > 150 && url.href !== location.href &&
          (kit.formHosts.test(url.hostname) || url.hostname === location.hostname) && !/captcha/i.test(url.href);
      } catch { return false; }
    });
  }
  async function openStep(target) {
    status('Opening the application form…');
    memory.openers++;
    memory.openedAt = Date.now();
    await keep();
    const before = shape();
    const href = target.nodeName === 'A' && target.href;
    if (href && /^https:/.test(href) && target.target && target.target !== '_self') location.assign(href);
    else click(target);
    await kit.until(() => shape() !== before || opener() !== target,9000);
  }

  async function round() {
    await settle();
    const text = pageText();
    const entries = entriesNow();
    const secret = kit.passwords();
    const boxes = kit.codeBoxes();
    const sent = memory.pressed || memory.byHand;
    const form = isForm(entries);
    if (memory.signing && !secret.length) {
      memory.signing = '';
      memory.account = 'made';
      await site({what:'account'});
      await keep();
    }
    if (SENT.test(text) && !secret.length && (sent || memory.steps) && !(entries.length && (missing(entries).length || kit.control(SEND,entries)))) return finish({state:'sent'});
    if (boxes.length) return codeStep(boxes,entries);
    if (sent) return afterSend(entries,text);
    if (ALREADY.test(text) && !form && !secret.length) return finish({state:'duplicate'});
    if (/something went wrong[\s\S]{0,160}refresh/i.test(text) && !form && memory.reloads < 2) {
      memory.reloads++;
      await keep();
      location.reload();
      return slow(6000);
    }
    if (secret.length) return accountStep(secret,entries);
    if (kit.challenge() && !entries.length) return guarded();
    if (form || memory.steps && (kit.control(SEND,entries) || kit.control(NEXT,entries))) {
      idleSince = Date.now();
      return formStep();
    }
    const frame = hostedFrame();
    if (frame && memory.frames < 3) {
      memory.frames++;
      await keep();
      location.assign(frame.src);
      return slow(6000);
    }
    const target = memory.openers < 5 && opener();
    if (target) {
      idleSince = Date.now();
      return openStep(target);
    }
    if ((memory.openers || memory.steps) && await forkStep()) return;
    const idle = Date.now() - idleSince;
    if (MAIL.test(text) && idle > 2500) return mailStep();
    if (CLOSED.test(text) && idle > 4000 && !memory.steps) return finish({state:'closed'});
    if (idle > 25000) return park('stuck','AutoApply could not find the form here. Open it on this page.');
    await wait(700);
  }
  async function main() {
    const run = await call({type:'hello'}).catch(() => null);
    if (!run || run.stale) return;
    job = run;
    memory = {...memory,...run.memory};
    document.addEventListener('click',event => {
      if (!event.isTrusted) return;
      const el = event.composedPath().find(item => item.matches?.('button,a,input[type=submit],input[type=button],[role=button]'));
      // The applicant pressed the last button. Never press it a second time.
      if (el && SEND.test(plain(caption(el))) && (memory.steps || isForm(entriesNow()))) {
        memory.byHand = Date.now();
        keep().catch(() => {});
      }
    },true);
    // Handed over on an earlier page of this site and the applicant has moved on from it.
    memory.parked = '';
    if (run.waiting) await hold();
    else status('Opening the employer’s form…');
    while (!over) {
      if (kit.halted()) return finish({state:'halted'});
      if (++memory.rounds > 160) {
        memory.rounds = 0;
        await park('stuck','This form is taking too long. Finish it here.');
        continue;
      }
      await round();
    }
  }
  main().catch(() => { if (!over) finish({state:memory.pressed || memory.byHand ? 'unsure' : 'failed'}).catch(() => {}); });
})();
