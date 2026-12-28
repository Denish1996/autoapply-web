// The AutoApply button. This function is copied into a bookmark and runs on the
// employer's page only when the applicant presses it. It holds no personal data and
// evaluates no remote code. Labels go to bridge.html; answers come back once. It
// presses Submit only when the applicant switched that on, nothing required is left
// and no security check is waiting. CAPTCHAs and emailed codes are never touched.
// The browser extension carries the same file and passes a kit: it then gets the form
// tools back and decides itself what to do with them.
function AutoApplyEngine(bridge, kit) {
  const VERSION = 3;
  if (!kit && window.__autoApplyButton) return window.__autoApplyButton();
  const home = kit ? '' : new URL(bridge).origin;
  const doc = document;
  const wait = kit?.wait || (ms => new Promise(done => setTimeout(done,ms)));
  const tidy = value => String(value || '').replace(/[\u200b\u00a0]/g,' ').replace(/\s+/g,' ').trim();
  const plain = value => tidy(value).toLowerCase().replace(/[’‘]/g,"'").replace(/[^\p{L}\p{N}+' ]+/gu,' ').replace(/\s+/g,' ').trim();
  const CONTROL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]),select,textarea,button[aria-haspopup=listbox]';
  const IGNORED = /^(?:script|style|noscript|template|select|option|textarea|button|input|svg|iframe)$/i;
  const thanks = /\b(?:thank you for (?:applying|your (?:application|interest|submission))|thanks for applying|application (?:has been |was |is )?(?:successfully )?(?:submitted|received|sent)|(?:we(?:'ve| have)|successfully) (?:received|submitted) your application)\b/i;
  const formHosts = /(?:greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|icims\.com|jobvite\.com|bamboohr\.com|myworkdayjobs\.com|recruitee\.com|teamtailor\.com)$/;

  // ---- reading the form ----
  const up = node => node.parentElement || node.getRootNode()?.host || null;
  const exists = node => node.checkVisibility ? node.checkVisibility() : node.getClientRects().length > 0;
  function visible(el) {
    if (el.closest('[aria-hidden=true],[inert]')) return false;
    const target = el.getAttribute('role') === 'combobox' && el.parentElement ? el.parentElement : el;
    const box = target.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 3 && box.height > 3 && box.right + scrollX > 0 && box.bottom + scrollY > 0 &&
      style.visibility !== 'hidden' && style.display !== 'none' && (Number(style.opacity) > .05 || target !== el);
  }
  function words(node, skip) {
    let out = '';
    const walk = item => {
      if (out.length > 700) return;
      if (item.nodeType === 3) {
        out += ` ${item.data}`;
        return;
      }
      if (item.nodeType !== 1 || IGNORED.test(item.nodeName) || skip?.has(item)) return;
      if (/^(?:listbox|option|alert|tooltip|menu)$/.test(item.getAttribute('role') || '') || !exists(item)) return;
      for (const child of item.childNodes) walk(child);
    };
    for (const child of node?.childNodes || []) walk(child);
    return tidy(out);
  }
  const byIds = (el,name) => tidy((el.getAttribute(name) || '').split(/\s+/).filter(Boolean)
    .map(id => words(el.getRootNode().getElementById?.(id) || doc.getElementById(id))).join(' '));
  function around(start, own, skip) {
    let node = start;
    for (let step = 0; node && step < 8; step++) {
      if (node === doc.body || node.nodeName === 'FORM') return '';
      const others = [...(node.querySelectorAll?.(CONTROL) || [])].some(el => !own.has(el) && el.type !== 'file' && visible(el));
      if (others) return '';
      const text = words(node,skip);
      if (text.length > 1) return text;
      node = up(node);
    }
    return '';
  }
  const ownLabel = el => tidy([...(el.labels || [])].map(label => words(label)).join(' ')) || byIds(el,'aria-labelledby') || tidy(el.getAttribute('aria-label'));
  function labelOf(el) {
    return ownLabel(el) || around(up(el),new Set([el])) || tidy(el.placeholder) || tidy((el.name || el.id || '').replace(/[\[\]_.-]+/g,' '));
  }
  function groupLabel(items, optionNodes) {
    const own = new Set(items);
    const skip = new Set(optionNodes);
    let node = items[0];
    while (node && !items.every(item => node.contains(item))) node = up(node);
    const set = items[0].closest('fieldset,[role=radiogroup],[role=group]');
    if (set && items.every(item => set.contains(item))) {
      const named = byIds(set,'aria-labelledby') || tidy(set.getAttribute('aria-label')) || words(set.querySelector('legend'));
      if (named) return named;
    }
    return around(node,own,skip);
  }
  const describe = el => ({
    placeholder:tidy(el.placeholder).slice(0,200), autocomplete:tidy(el.getAttribute('autocomplete')).slice(0,80),
    max:el.maxLength > 0 ? el.maxLength : 0
  });
  const marked = node => /(?:^|[\s_-])required(?:$|[\s_-])/i.test(node?.getAttribute?.('class') || '');
  const needed = (el,label) => !!el.required || el.getAttribute('aria-required') === 'true' || /[*✱]|\(required\)/i.test(label) || [...(el.labels || [])].some(marked);
  function finder() {
    const roots = [doc];
    for (let i = 0; i < roots.length && roots.length < 80; i++) {
      for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot && el !== panel?.host) roots.push(el.shadowRoot);
    }
    return selector => roots.flatMap(root => [...root.querySelectorAll(selector)]);
  }
  /** Boxes for a code the employer sent. The applicant or the extension's own step fills these. */
  function codeBoxes() {
    const single = finder()('input[maxlength="1"]').filter(el => !el.disabled && !el.readOnly && visible(el));
    if (single.length > 3 && single.length < 11) return single;
    return finder()('input:not([type=hidden]):not([type=password]):not([type=checkbox]):not([type=radio])').filter(el => !el.disabled && !el.readOnly && visible(el) &&
      (/one-time-code/.test(el.getAttribute('autocomplete') || '') ||
        /(?:security|verification|verify|confirmation|one[-_ ]?time|otp)[-_ ]?(?:input|code|pin|digit)|(?:^|[-_ ])otp(?:$|[-_ \d])/i.test(`${el.name} ${el.id}`) ||
        /^(?:enter )?(?:the |your )?(?:\d[- ](?:digit|character) )?(?:security|verification|confirmation|one[- ]time|access) (?:pass)?code\b/i.test(ownLabel(el) || tidy(el.placeholder))));
  }
  const DATES = ['Month','Day','Year'];
  /** Every field on the page. Fields of past jobs and schools carry the name of their entry. */
  const scan = () => named(fields());
  function fields() {
    const all = finder();
    const found = [];
    const used = new Set(kit ? codeBoxes() : []);
    const add = entry => {
      entry.label = tidy(entry.label).slice(0,600);
      if (!entry.label || /\b(?:honeypot|leave (?:this )?(?:field )?(?:blank|empty))\b/i.test(entry.label)) return;
      found.push(entry);
    };
    // Yes / No pairs drawn as buttons.
    for (const button of all('button')) {
      if (used.has(button) || !/^(?:yes|no)$/i.test(tidy(button.textContent)) || !visible(button)) continue;
      const near = button.parentNode;
      const pair = [...near.children].filter(el => el.nodeName === 'BUTTON' && /^(?:yes|no)$/i.test(tidy(el.textContent)));
      if (pair.length !== 2) continue;
      const parts = [...near.querySelectorAll(CONTROL)];
      [...pair,...parts].forEach(el => used.add(el));
      const label = around(up(button),new Set([...pair,...parts]));
      add({kind:'buttons',el:pair[0],items:pair,label,required:needed(pair[0],label),
        options:pair.map(el => tidy(el.textContent)),
        done:pair.some(el => /true/.test(`${el.getAttribute('aria-pressed')}${el.getAttribute('aria-checked')}`) || /active|selected/i.test(el.className))});
    }
    // Radio buttons and checkbox lists.
    const groups = new Map();
    for (const el of all('input[type=radio],input[type=checkbox],[role=radio]')) {
      if (used.has(el) || el.disabled) continue;
      const box = el.closest('[role=radiogroup],fieldset') || el.form || el.getRootNode();
      const type = el.type === 'checkbox' ? 'checkbox' : 'radio';
      if (!groups.has(box)) groups.set(box,new Map());
      const key = `${type}:${el.name || (type === 'radio' ? '' : el.id)}`;
      const set = groups.get(box);
      if (!set.has(key)) set.set(key,[]);
      set.get(key).push(el);
    }
    for (const set of groups.values()) for (const items of set.values()) {
      items.forEach(el => used.add(el));
      if (items.length < 2) {
        // One tick box on its own is usually a consent.
        const box = items[0];
        if (box.type !== 'checkbox' || !(box.labels?.[0] || up(box))?.getClientRects().length) continue;
        const label = ownLabel(box) || around(up(box),new Set([box]));
        add({kind:'agree',el:box,items,label,required:needed(box,label),options:[label.slice(0,160)],done:box.checked});
        continue;
      }
      const holders = items.map(el => el.labels?.[0] || (el.nodeName === 'INPUT' ? up(el) : el));
      if (!holders.some(el => el.getClientRects().length)) continue;
      const label = groupLabel(items,holders);
      add({kind:items[0].type === 'checkbox' ? 'list' : 'radio',el:items[0],items,label,
        required:items.some(el => needed(el,'')) || needed(items[0].closest('fieldset,[role=radiogroup]') || items[0],label) || [...(items[0].closest('fieldset,[role=radiogroup]')?.querySelectorAll('label,legend') || [])].some(marked),
        options:items.map((el,i) => words(holders[i]) || tidy(el.getAttribute('aria-label')) || tidy(el.value)),
        done:items.some(el => el.checked || el.getAttribute('aria-checked') === 'true')});
    }
    // A date split into month, day and year boxes is one question.
    for (const box of all('[data-automation-id=dateInputWrapper]')) {
      const parts = DATES.map(name => box.querySelector(`[data-automation-id=dateSection${name}-input]`));
      if (!parts[2] || parts.some(el => el && (el.disabled || !visible(el)))) continue;
      const own = parts.filter(Boolean);
      own.forEach(el => used.add(el));
      const label = (own[0].labels?.length ? ownLabel(own[0]) : '') || around(up(box),new Set(own)).replace(/(?:[\s/.-]*\/)+\s*$/,'');
      add({kind:'text',type:parts[1] ? 'date' : parts[0] ? 'month' : 'year',el:own[0],parts,label,hint:'',placeholder:'',autocomplete:'',max:0,
        required:own.some(el => needed(el,label)),done:own.every(el => tidy(el.value))});
    }
    for (const el of all(CONTROL)) {
      if (used.has(el) || el.disabled || el.readOnly && el.getAttribute('role') !== 'combobox') continue;
      const type = (el.type || '').toLowerCase();
      if (el.type === 'file') {
        const group = up(el)?.closest('[role=group],fieldset,[aria-labelledby]');
        const named = /\b(?:r[eé]sum[eé]|cv|curriculum|cover|letter|transcript|portfolio|certificat\w*|photo|picture)\b/i;
        const hints = [el.id,el.name,el.getAttribute('data-ui'),byIds(el,'aria-labelledby'),group && byIds(group,'aria-labelledby'),around(up(el),new Set([el]))].filter(Boolean);
        if (!named.test(`${ownLabel(el)} ${hints.join(' ')}`.replace(/_/g,' '))) {
          // "Select files" says nothing by itself. The heading above it does.
          const heading = all('h1,h2,h3,h4,h5,h6,legend,[role=heading]').filter(item => item.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && visible(item)).pop();
          const text = heading ? words(heading) : '';
          if (text.length < 60 && named.test(text)) hints.push(text);
        }
        const hint = hints.join(' ');
        const label = byIds(el,'aria-labelledby') || ownLabel(el) || tidy(hint) || 'File';
        add({kind:'file',type,el,label,hint:tidy(hint).slice(0,300),accept:el.accept || '',done:el.files.length > 0,required:needed(el,label + hint)});
        continue;
      }
      if (/^(?:password|checkbox|radio|color|range)$/.test(type) || /captcha/i.test(`${el.id} ${el.name}`) ||
          /^cc-|one-time-code/.test(el.getAttribute('autocomplete') || '') || !visible(el)) continue;
      const label = labelOf(el);
      const base = {el,label,...describe(el),hint:tidy(`${el.name || ''} ${el.id || ''}`).slice(0,120),required:needed(el,label)};
      if (el.nodeName === 'SELECT') {
        const options = [...el.options].filter(o => o.value !== '' && !o.disabled).map(o => tidy(o.textContent));
        const chosen = el.selectedOptions[0];
        add({...base,kind:'select',options,done:!!chosen && chosen.value !== '' && !/^(?:select|choose|please|-+)/i.test(tidy(chosen.textContent))});
      } else if (el.nodeName === 'BUTTON') {
        const value = tidy(el.textContent);
        add({...base,kind:'pick',label:ownLabel(el).replace(value,'') || around(up(el),new Set([el])),done:!!value && !/^(?:select|choose|please)/i.test(value)});
      } else if (el.matches('[data-automation-id=searchBox]')) {
        const shell = el.closest('[data-automation-id^=formField],[data-automation-id=multiSelectContainer]') || up(el);
        add({...base,kind:'combo',search:true,done:!!shell.querySelector('[data-automation-id=selectedItem]')});
      } else if (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' || el.matches('.location-input')) {
        const shell = el.closest('[class*="control"]') || up(el);
        const shown = shell?.querySelector('[class*="single-value"],[class*="singleValue"],[class*="multi-value"],[class*="multiValue"]');
        add({...base,kind:'combo',done:!!shown || !!tidy(el.value)});
      } else {
        const value = tidy(el.value);
        add({...base,kind:el.nodeName === 'TEXTAREA' ? 'textarea' : 'text',type,done:!!value && !/^\+\d{0,3}$/.test(value)});
      }
    }
    return found.slice(0,240);
  }

  // ---- filling ----
  const fire = (el,name) => el.dispatchEvent(new Event(name,{bubbles:true,composed:true}));
  // A tab in the background gets no focus events of its own, and many forms check a field on them.
  const told = (el,names) => {
    if (!doc.hasFocus()) names.forEach(name => el.dispatchEvent(new FocusEvent(name,{bubbles:name.startsWith('focus') && name !== 'focus',composed:true})));
  };
  function enter(el) {
    el.focus({preventScroll:true});
    told(el,['focus','focusin']);
  }
  function leave(el) {
    el.blur();
    told(el,['blur','focusout']);
  }
  function write(el,value) {
    const kind = el.nodeName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype,'value').set.call(el,value);
    el.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:value}));
    fire(el,'change');
  }
  function press(el) {
    for (const name of ['pointerdown','mousedown','pointerup','mouseup','click']) {
      const Kind = name.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent;
      el.dispatchEvent(new Kind(name,{bubbles:true,cancelable:true,composed:true,view:window,button:0}));
    }
  }
  function click(el) {
    if (/^(?:BUTTON|A|INPUT)$/.test(el.nodeName)) el.click();
    else press(el);
  }
  /** Boxes that shape what is typed, like dates, want one key at a time. */
  async function keyIn(el, value) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    if (el.value) write(el,'');
    for (let at = 0; at < value.length && !stopped;) {
      const now = el.value;
      // The box put in a separator of its own.
      if (now.length > at && value.startsWith(now)) {
        at = now.length;
        continue;
      }
      const key = value[at++];
      const send = name => el.dispatchEvent(new KeyboardEvent(name,{key,bubbles:true,cancelable:true,composed:true}));
      send('keydown');
      send('keypress');
      set.call(el,now + key);
      el.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:key}));
      send('keyup');
      await wait(12);
    }
    fire(el,'change');
  }
  const DATED = /\b(?:mm|dd|yyyy)\b\s*[/.-]\s*(?:mm|dd|yyyy)\b/i;
  function match(options, wants) {
    const list = options.map(plain);
    // A partial match counts only when one option fits and does not say the opposite.
    const less = /\b(?:some|high school|(?<!post )secondary|incomplete)\b/;
    const only = (test,wanted) => {
      const hits = list.flatMap((text,i) => text && test(text) ? [i] : []);
      const text = list[hits[0]];
      return hits.length === 1 && !/\b(?:not|other than|except|excluding|without)\b/.test(text) && (less.test(wanted) || !less.test(text)) ? hits[0] : -1;
    };
    const yesNo = first => {
      const hits = list.flatMap((text,i) => text.split(' ')[0] === first ? [i] : []);
      return hits.length === 1 ? hits[0] : -1;
    };
    for (const wanted of wants.map(plain).filter(Boolean)) {
      const exact = list.indexOf(wanted);
      if (exact >= 0) return exact;
      if (/^(?:yes|no)$/.test(wanted)) {
        const first = yesNo(wanted);
        if (first >= 0) return first;
        continue;
      }
      const start = only(text => text.startsWith(`${wanted} `),wanted);
      if (start >= 0) return start;
      const inside = wanted.length > 3 ? only(text => ` ${text} `.includes(` ${wanted} `),wanted) : -1;
      if (inside >= 0) return inside;
    }
    return -1;
  }
  function openOptions(el) {
    const id = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
    const list = id && (el.getRootNode().getElementById?.(id) || doc.getElementById(id));
    const scope = list || doc;
    // Lever's location list has no roles, only class names.
    const places = el.matches('.location-input') && el.parentElement.querySelectorAll('.dropdown-location');
    const prompts = el.matches('[data-automation-id=searchBox]') && doc.querySelectorAll('[data-automation-id=promptOption]');
    return [...(places || prompts || scope.querySelectorAll('[role=option]'))].filter(option => option.getClientRects().length && option.getAttribute('aria-disabled') !== 'true');
  }
  async function until(test, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end && !stopped) {
      const value = test();
      if (value) return value;
      await wait(90);
    }
    return null;
  }
  async function choose(entry, wants) {
    const el = entry.el;
    const find = () => {
      const options = openOptions(el);
      return options[match(options.map(option => option.textContent),wants)];
    };
    open(entry);
    let hit = await until(find,700);
    if (!hit && entry.kind === 'combo') {
      for (const wanted of wants.slice(0,3)) {
        if (stopped) break;
        write(el,wanted);
        // Some lists look things up on key release rather than on input, others on Enter.
        const key = entry.search ? 'Enter' : wanted.slice(-1);
        for (const name of ['keydown','keyup']) el.dispatchEvent(new KeyboardEvent(name,{key,...(entry.search ? {code:'Enter',keyCode:13,which:13} : {}),bubbles:true,composed:true}));
        hit = await until(find,2800);
        if (hit) break;
      }
    }
    if (hit && !stopped) {
      const text = tidy(hit.textContent);
      press(hit);
      await wait(160);
      if (!entry.search) return true;
      // Some lists open a second list under the first choice. One entry there is no question.
      const shell = el.closest('[data-automation-id^=formField],[data-automation-id=multiSelectContainer]') || up(el);
      const settled = () => !!shell.querySelector('[data-automation-id=selectedItem]');
      await until(settled,500);
      const inner = settled() ? [] : openOptions(el).filter(option => tidy(option.textContent) !== text);
      if (inner.length === 1) {
        press(inner[0]);
        await until(settled,500);
      } else if (inner.length) deeper.set(el,inner.map(option => tidy(option.textContent)));
      leave(el);
      return settled();
    }
    if (entry.kind === 'combo') write(el,'');
    shut(el);
    return false;
  }
  function open(entry) {
    entry.el.scrollIntoView({block:'center'});
    enter(entry.el);
    press(entry.kind === 'combo' ? entry.el.closest('[class*="control"]') || entry.el : entry.el);
  }
  function shut(el) {
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true}));
    leave(el);
  }
  const deeper = new WeakMap();
  /** What a closed list offers, so AutoApply can put the question to the applicant. */
  async function choices(entry) {
    if (!['combo','pick'].includes(entry.kind)) return entry.options || [];
    if (deeper.has(entry.el)) return deeper.get(entry.el).slice(0,60);
    open(entry);
    if (entry.search) for (const name of ['keydown','keyup']) entry.el.dispatchEvent(new KeyboardEvent(name,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,composed:true}));
    await until(() => openOptions(entry.el).length,1500);
    const list = openOptions(entry.el).map(option => tidy(option.textContent)).filter(text => text && !/^(?:select one|select\.*|choose.*|no (?:options|items|results).*)$/i.test(text));
    shut(entry.el);
    await wait(120);
    return [...new Set(list)].slice(0,60);
  }
  function attach(entry, file) {
    const extension = `.${file.name.split('.').pop().toLowerCase()}`;
    const accept = entry.accept.toLowerCase();
    if (accept && !accept.includes('*/*') && !accept.includes(extension.slice(1)) && !(file.type && accept.includes(file.type))) return false;
    const transfer = new DataTransfer();
    transfer.items.add(new File([file.bytes],file.name,{type:file.type}));
    entry.el.files = transfer.files;
    fire(entry.el,'input');
    fire(entry.el,'change');
    return true;
  }
  // What the applicant typed here wins over anything saved.
  const typed = new WeakSet();
  doc.addEventListener('input',event => { if (event.isTrusted) typed.add(event.composedPath()[0]); },true);
  /** Some sites read the résumé and guess names and addresses from it. The saved details win over a guess. */
  function differs(entry, answer) {
    const wanted = tidy(answer?.value);
    if (entry.kind !== 'text' || entry.parts || ['date','month','number'].includes(entry.type) || !wanted || typed.has(entry.el)) return false;
    const now = tidy(entry.el.value);
    if (!now) return false;
    if (wanted.includes('@')) return now.toLowerCase() !== wanted.toLowerCase();
    if (/^\+?[\d\s().-]{7,}$/.test(wanted)) {
      const [a,b] = [now,wanted].map(text => text.replace(/\D/g,''));
      return a.length < 7 || !(a.endsWith(b) || b.endsWith(a));
    }
    return plain(now) !== plain(wanted);
  }
  async function fill(entry, answer) {
    if (entry.kind === 'combo' || entry.kind === 'pick') {
      if (!answer.all) return choose(entry,answer.wants);
      let picked = 0;
      for (const wanted of answer.wants) if (!stopped && await choose(entry,[wanted])) picked++;
      return picked > 0;
    }
    if (entry.parts) {
      const values = dated(answer.value);
      if (entry.parts.some((el,i) => el && !values[i])) return false;
      entry.parts.forEach((el,i) => {
        if (!el) return;
        enter(el);
        write(el,values[i]);
        leave(el);
      });
      return entry.parts.every(el => !el || tidy(el.value));
    }
    if (entry.kind === 'list' && answer.all) {
      for (const wanted of answer.wants) {
        const at = match(entry.options,[wanted]);
        if (at >= 0 && !entry.items[at].checked) entry.items[at].click();
      }
      return entry.items.some(el => el.checked);
    }
    if (entry.kind === 'agree') {
      if (!entry.el.checked) entry.el.click();
      return entry.el.checked;
    }
    if (entry.options) {
      const at = match(entry.options,answer.wants);
      if (at < 0) return false;
      if (entry.kind === 'select') {
        const option = [...entry.el.options].filter(o => o.value !== '' && !o.disabled)[at];
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(entry.el,option.value);
        fire(entry.el,'input');
        fire(entry.el,'change');
      } else entry.items[at].click();
      return true;
    }
    enter(entry.el);
    const typedIn = entry.kind === 'text' && ['','text','tel'].includes(entry.type) && DATED.test(entry.placeholder);
    if (typedIn) await keyIn(entry.el,answer.value);
    else write(entry.el,answer.value);
    leave(entry.el);
    return !!tidy(entry.el.value);
  }

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  /** Month, day and year out of "2021-03-09", "2021-03", "03/2021", "March 2021" or "2021". */
  function dated(value) {
    const text = tidy(value);
    const [,year,month,day] = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(text) || [];
    const [,word,after] = /^([a-z]{3,9})\.?,?\s+(\d{4})$/i.exec(text) || [];
    const named = word ? MONTHS.findIndex(name => name.toLowerCase().startsWith(word.toLowerCase().slice(0,3))) + 1 : 0;
    const [,first,second] = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(text) || [];
    const two = part => part ? String(part).padStart(2,'0') : '';
    return year ? [two(month),two(day),year] : named ? [two(named),'',after] : [two(first),'',second || ''];
  }

  // ---- past jobs and schools, one entry at a time ----
  const bare = text => plain(tidy(text).replace(/\((?:optional|required|if (?:any|applicable))\)/gi,' '));
  const WORK = /\b(?:work|employment|professional|job|career) (?:experience|history)\b|^(?:(?:my|your|previous|past|relevant) )*(?:experiences?|employment)\b/;
  const STUDY = /\beducation(?:al)?\b/;
  const ADD = /^(?:\+ ?)?(?:add|new)(?: (?:another|more|a|an|your|new|work|job|employment|professional|experience|education|school|degree|position|history|entry|item|row|institution))*$/;
  const KEEP = /^(?:save|done|ok|update|add)(?: (?:experience|education|entry|job|school|changes|and close))?$/;
  const LEAVE = /^(?:cancel|discard|close)\b/;
  const PLACE = /^(?:(?:job|office|company|work|school) )?(?:location|city)$/;
  const ABOUT = /^(?:(?:role|job|position|work|key|main|your) )*(?:description|responsibilities|duties|summary|details|achievements)\b/;
  const ROLES = {
    work:[['firm',/^(?:(?:name of )?(?:the )?(?:company|employer|organi[sz]ation|business))(?:(?: or)? (?:name|company|employer|organi[sz]ation))*$/],
      ['title',/^(?:(?:job|position|role) )?(?:title|role|position)(?: title| name| held)?$/],
      ['now',/\b(?:currently|still) (?:work|employed)|\bcurrent (?:role|position|job|employer)\b|\bi work here\b|^(?:to )?(?:current|present)$/],['place',PLACE],['text',ABOUT]],
    school:[['school',/^(?:name of )?(?:school|university|college|institution)\b(?!.*\b(?:location|city|type|country|state|address|phone|website)\b)/],
      ['degree',/^(?:degree|qualification|education level|level of education)\b/],['field',/^(?:fields?(?: s)? of study|discipline|major|area of study|program|speciali[sz]ation|course of study)\b/],
      ['now',/\b(?:currently|still) (?:attend|study|enrolled)|\bcurrent(?:ly)? (?:student|school|enrolled)\b|^(?:to )?(?:current|present)$/],['place',PLACE],['text',/^(?:description|notes|activities)\b/],['grade',/\b(?:gpa|grade average|overall result)\b/]]
  };
  const PART = '^(?:(?:education|employment|work|job|school) )?';
  const SPAN = [['from',new RegExp(`${PART}(?:from|start(?:ed|ing)?|date (?:from|started)|first year)\\b`)],['to',new RegExp(`${PART}(?:to|end(?:ed|ing)?|date (?:to|ended)|until|last year|graduat\\w+|completion|expected graduation|year of graduation)\\b`)]];
  // Fields that belong to an entry but are the applicant's to answer.
  const EXTRA = /^(?:industry|country|state|province|region|department|supervisor|manager|minor|honou?rs|reasons? for leaving|hours per week|(?:employment|job|contract) type|(?:company|employer|supervisor|school) (?:phone|address|website|city|country|state)|(?:may|can) we contact|did you graduate|graduated)\b/;
  // What AutoApply sent for these sections, which entry belongs to which job, and what is done.
  let past = null;
  const owners = new WeakMap();
  const handled = new WeakSet();
  const filed = new Set();
  /** Is this element inside that one? Also when web components are in between. */
  function holds(node, el) {
    for (let at = el; at; at = at.getRootNode().host) if (node.contains(at)) return true;
    return false;
  }
  /** Reading order, also between fields that each sit in a web component of their own. */
  function order(a, b) {
    const chain = el => {
      const out = [el];
      for (let host = el.getRootNode().host; host; host = host.getRootNode().host) out.unshift(host);
      return out;
    };
    const [x,y] = [chain(a),chain(b)];
    let i = 0;
    while (x[i] === y[i] && i < x.length - 1 && i < y.length - 1) i++;
    return x[i] === y[i] ? x.length - y.length : x[i].compareDocumentPosition(y[i]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  }
  const holders = 'text,textarea,select,combo,pick'.split(',');
  function roleOf(entry, type) {
    if (entry.kind === 'file') return '';
    const label = bare(entry.base ?? entry.label).replace(/\b\d{1,2}\b/g,'').replace(/ {2,}/g,' ').trim();
    const own = ROLES[type].find(([,test]) => test.test(label))?.[0];
    // "Current employer" is a question of its own when it wants a name rather than a tick.
    if (own === 'now') return ['text','textarea'].includes(entry.kind) ? '' : own;
    if (own) return holders.includes(entry.kind) ? own : '';
    const side = SPAN.find(([,test]) => test.test(label))?.[0];
    if (!side) return EXTRA.test(label) ? `x ${label}` : '';
    if (!holders.includes(entry.kind)) return '';
    const offers = entry.options || [];
    const month = /\bmonth\b/.test(label) || /^mm?$/i.test(entry.placeholder) || offers.some(text => /^jan(?:uary)?$/i.test(text));
    const year = /\byear\b/.test(label) || /^y{2,4}$/i.test(entry.placeholder) || offers.length > 5 && offers.every(text => /^\d{4}$/.test(text));
    return `${side}${month === year ? '' : month ? 'Month' : 'Year'}`;
  }
  const sorted = entries => [...entries].sort((a,b) => order(a.el,b.el));
  /** The entries of one kind that are open on the page, and the part of the page that holds them. */
  function rowsOf(list, type) {
    const anchor = list.find(entry => roleOf(entry,type) === (type === 'work' ? 'firm' : 'school'));
    let root = null;
    if (anchor) for (let node = up(anchor.el); node && node !== doc.documentElement; node = up(node)) {
      const inside = list.filter(entry => holds(node,entry.el));
      const roles = inside.map(entry => roleOf(entry,type));
      // The widest part of the page that holds nothing but this kind of field.
      if (roles.some(role => !role)) break;
      if (type === 'work' ? roles.includes('title') && roles.some(role => /^(?:from|now)/.test(role)) : roles.some(role => /^(?:degree|field)$/.test(role))) root = node;
      if (node === doc.body) break;
    }
    const rows = [];
    let lead = '';
    if (root) for (const entry of list) {
      if (!holds(root,entry.el)) continue;
      const role = roleOf(entry,type);
      if (!rows.length && role.startsWith('x ')) continue;
      lead ||= role;
      // An entry ends where its first field, an employer, a title or a school comes again.
      if (!rows.length || rows.at(-1)[role] && [lead,'firm','title','school'].includes(role)) rows.push({});
      const row = rows.at(-1);
      let key = role;
      while (row[key]) key += ' again';
      row[key] = entry;
    }
    return {root,rows:rows.filter(row => type === 'work' ? row.firm || row.title : row.school || row.degree)};
  }
  /** The sections of a form that take jobs or schools one by one. */
  function ledgers(entries = fields()) {
    const list = sorted(entries);
    const adding = finder()('button,a,[role=button]').filter(el => ADD.test(plain(el.getAttribute('aria-label'))) || ADD.test(plain(caption(el))) || ADD.test(plain(el.textContent)))
      .filter(el => visible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
    /** What a button adds, by its own words or by the heading of its section. */
    const about = el => {
      const say = plain(`${el.getAttribute('aria-label') || ''} ${caption(el)}`);
      if (/\b(?:work|employment|experience)\b/.test(say)) return 'work';
      if (/\b(?:education|school|degree)\b/.test(say)) return 'school';
      for (let node = up(el), step = 0; node && node !== doc.body && step < 7; node = up(node), step++) {
        const head = plain(words(node)).slice(0,90);
        if (!head) continue;
        const [job,study] = [WORK.test(head),STUDY.test(head)];
        return job === study ? '' : job ? 'work' : 'school';
      }
      return '';
    };
    return ['work','school'].flatMap(type => {
      const {root,rows} = rowsOf(list,type);
      const add = adding.find(el => root && holds(root,el)) || adding.find(el => about(el) === type) || null;
      /** Everything the section says, with the entries it already keeps. */
      const text = () => {
        let area = add;
        for (let node = up(add), step = 0; node && node !== doc.body && node.nodeName !== 'FORM' && step < 6; node = up(node), step++) {
          if (adding.some(el => el !== add && holds(node,el))) break;
          area = node;
        }
        return plain((area?.innerText || '').slice(0,20000));
      };
      return rows.length || add ? [{type,rows,add,text}] : [];
    });
  }
  const partOf = type => (type === 'work' ? past?.work : past?.schools) || [];
  const keysOf = (type, item) => (type === 'work' ? [item.company,item.title] : [item.school,item.degree]).filter(Boolean);
  function nameOf(type, item) {
    const say = own => {
      const name = keysOf(type,own).reverse().join(', ');
      return name.length > 90 ? name.slice(0,90).replace(/[\s,]+\S*$/,'') : name;
    };
    const name = say(item);
    return item.from && partOf(type).filter(other => say(other) === name).length > 1 ? `${name}, ${item.from.slice(0,4)}` : name;
  }
  /** "Company" becomes "Company (Analyst, Example Bank)", so no answer lands in the wrong entry. */
  function named(found) {
    const list = found.some(entry => ['firm','school'].includes(roleOf(entry,'work')) || roleOf(entry,'school') === 'school') ? sorted(found) : [];
    for (const type of list.length ? ['work','school'] : []) rowsOf(list,type).rows.forEach((row,i) => {
      const cells = Object.values(row);
      const name = cells.map(entry => owners.get(entry.el)).find(Boolean) || `${type === 'work' ? 'job' : 'school'} ${i + 1}`;
      for (const entry of cells) Object.assign(entry,{part:type,row:i + 1},partOf(type).length ? {base:entry.label,label:`${entry.label.slice(0,500)} (${name})`} : {});
    });
    return found;
  }
  const said = entry => tidy(entry.parts ? entry.parts.map(el => el?.value).join(' ') : entry.kind === 'select' ? entry.el.selectedOptions[0]?.textContent : entry.kind === 'pick' ? entry.el.textContent :
    entry.kind === 'combo' ? `${entry.el.value} ${(entry.el.closest('[class*="control"],[data-automation-id^=formField]') || up(entry.el)).textContent}` : entry.el.value);
  /** How surely a text speaks of this job or school. Its employer or title has to be in there. */
  function likeness(type, text, item) {
    const hits = keysOf(type,item).filter(key => plain(key).length > 1 && ` ${text} `.includes(` ${plain(key)} `)).length;
    return hits ? hits * 2 + (item.from && text.includes(item.from.slice(0,4)) ? 1 : 0) : 0;
  }
  /** A date the way this one field wants it, or nothing when it needs a month nobody saved. */
  function moment(entry, role, value) {
    const [month,,year] = dated(value);
    if (!year) return null;
    const own = (text, wants = [text]) => ({value:text,wants});
    if (/Month$/.test(role)) return month ? own(MONTHS[month - 1],[MONTHS[month - 1],MONTHS[month - 1].slice(0,3),month,String(Number(month))]) : null;
    if (/Year$/.test(role) || ['year','number'].includes(entry.type) || entry.max === 4) return own(year);
    if (!month) return null;
    if (entry.type === 'month' || entry.parts) return own(`${year}-${month}${entry.parts?.[1] ? '-01' : ''}`);
    if (entry.type === 'date') return own(`${year}-${month}-01`);
    const form = /\b(?:mm|dd|yyyy|yy)(?:\s*[/.-]\s*(?:mm|dd|yyyy|yy))+\b/.exec(`${entry.placeholder} ${entry.base ?? entry.label} ${entry.hint}`.toLowerCase())?.[0].replace(/\s/g,'') || 'mm/yyyy';
    return own(form.replace('yyyy',year).replace('yy',year.slice(2)).replace('mm',month).replace('dd','01'));
  }
  /** What the applicant's job or school says in this field, or nothing. */
  function valueOf(type, item, role, entry) {
    const text = (value, ...others) => value ? {value,wants:[...new Set([value,...others].filter(Boolean))]} : null;
    switch (role) {
      case 'title': return text(item.title);
      case 'firm': return text(item.company);
      case 'school': return text(item.school,String(item.school || '').replace(/\s*\(.*?\)/g,'').split(/,| - | – | of applied arts/i)[0].trim(),'Other');
      case 'degree': return item.degree ? {value:item.degree,wants:[...(item.levels || []),item.degree]} : null;
      case 'field': return text(item.field);
      case 'place': return text(item.location,item.location?.split(',')[0]);
      case 'text': return text(item.text);
      case 'now': return text(item.current ? 'Yes' : 'No');
      default: return /^(?:from|to)/.test(role) ? moment(entry,role,item[role.startsWith('from') ? 'from' : 'to']) : null;
    }
  }
  /** Fills one entry. cell(role) looks the field up again, because forms redraw while they are filled. */
  async function fillEntry(cell, item, type) {
    const main = type === 'work' ? ['title','firm'] : ['school','degree','field'];
    for (const role of [...main,'place','now','from','fromMonth','fromYear','to','toMonth','toYear','text']) {
      const entry = !stopped && cell(role);
      const answer = entry && !entry.el.disabled && valueOf(type,item,role,entry);
      if (!answer) continue;
      if (role === 'now' && entry.kind === 'agree') {
        // The end date comes or goes with this box.
        if (entry.el.checked !== !!item.current) entry.el.click();
        await wait(150);
        continue;
      }
      if (entry.done && !differs(entry,answer)) continue;
      const long = entry.max > 0 && ['text','textarea'].includes(entry.kind) && answer.value.length > entry.max;
      if (long && entry.kind === 'text') continue;
      try { await fill(entry,long ? {...answer,value:answer.value.slice(0,entry.max).replace(/\s+\S*$/,'')} : answer); }
      catch { /* Asked for later when it is required. */ }
      await wait(role === 'now' ? 150 : 40);
    }
  }
  /** The buttons that belong to one entry, from the closest around it to the edge of its own box.
      A box with any other field in it is the form, and its buttons are never touched here. */
  function* buttonsOf(cells, test) {
    const others = fields().map(entry => entry.el).filter(el => !cells.includes(el));
    const buttons = finder()('button,input[type=button],[role=button]').filter(el => visible(el) && el.getAttribute('aria-disabled') !== 'true' && test.test(plain(caption(el))));
    for (let node = up(cells[0]); node && node !== doc.body; node = up(node)) {
      if (others.some(el => holds(node,el))) return;
      if (cells.every(el => holds(node,el))) yield buttons.filter(el => holds(node,el));
    }
  }
  /** Takes back an entry AutoApply added itself. False when the form has no button for it. */
  async function dropEntry(row) {
    const cells = Object.values(row).map(entry => entry.el);
    for (const own of buttonsOf(cells,/^(?:cancel|discard|delete|remove)\b/)) {
      if (!own.length) continue;
      if (own.length > 1) return false;
      click(own[0]);
      return !!await until(() => !cells[0].isConnected || !visible(cells[0]),3000);
    }
    return false;
  }
  /** Small forms inside a form keep each entry with a button of their own. Pressed once.
      True when it was kept, false when the form refused, null when there is no such button. */
  async function keepEntry(row, add) {
    const cells = Object.values(row).map(entry => entry.el);
    for (const own of buttonsOf(cells,/./)) {
      const save = own.find(el => el !== add && KEEP.test(plain(caption(el))) && cells.every(cell => order(cell,el) < 0));
      if (!save) continue;
      if (!own.some(el => LEAVE.test(plain(caption(el))))) return null;
      click(save);
      return !!await until(() => !cells[0].isConnected || !visible(cells[0]),6000);
    }
    return null;
  }
  /** Puts the applicant's jobs and schools into the form. Returns how many are in it.
      help(entries) may answer what is still open in one of them. */
  async function fillPast(history, help) {
    past = history;
    let count = 0;
    for (const type of ['work','school']) {
      const items = partOf(type);
      const used = new Set();
      const key = item => [type,...keysOf(type,item),item.from].join('|');
      const area = () => ledgers().find(part => part.type === type);
      const textOf = row => plain(Object.values(row).filter(entry => entry.done && holders.includes(entry.kind)).map(said).join(' '));
      const gaps = row => Object.values(row).filter(entry => entry.required && !entry.done && !entry.el.disabled);
      // What this form insists on, learned from the entries it shows.
      const musts = new Map();
      const learn = row => Object.entries(row).forEach(([role,entry]) => { if (entry.required) musts.set(role,entry); });
      const fits = i => [...musts].every(([role,entry]) => role === 'now' || role.startsWith('to') && items[i].current || valueOf(type,items[i],role,entry));
      const rest = () => items.map((item,i) => i).filter(i => !used.has(i) && !filed.has(key(items[i])));
      /** The unused job an entry of the form speaks of. An empty one takes the newest. */
      const best = row => {
        const mine = Object.values(row).map(entry => owners.get(entry.el)).find(Boolean);
        const own = mine ? items.findIndex((item,i) => !used.has(i) && nameOf(type,item) === mine) : -1;
        const text = textOf(row);
        if (own >= 0 || !text) return own >= 0 ? own : rest()[0] ?? -1;
        return items.map((item,i) => ({i,score:used.has(i) ? 0 : likeness(type,text,item)})).filter(({score}) => score).sort((a,b) => b.score - a.score || a.i - b.i)[0]?.i ?? -1;
      };
      /** The next entry to look at. The ones that say something go first, so none is filled in twice. */
      const open = part => {
        const fresh = (part?.rows || []).map((row,i) => ({row,i})).filter(({row}) => !Object.values(row).some(entry => handled.has(entry.el)));
        return (fresh.find(({row}) => textOf(row)) || fresh[0])?.i ?? -1;
      };
      // Entries from an earlier round count as unread again. They keep their own job.
      if (items.length) area()?.rows.forEach(row => { if (textOf(row)) Object.values(row).forEach(entry => handled.delete(entry.el)); });
      const loose = [];
      let placed = 0, chosen = -1, last = false;
      for (let turn = 0; items.length && turn < 60 && !stopped; turn++) {
        const now = await until(area,turn ? 1500 : 100);
        if (!now) break;
        const at = open(now);
        if (at >= 0) {
          const row = now.rows[at];
          const own = () => area()?.rows[at] || {};
          const ours = chosen >= 0 && !textOf(row);
          learn(row);
          // An entry of our own is worth adding only when nothing in it has to be asked for.
          let hit = ours ? chosen : best(row);
          if (ours && !last && !fits(hit)) {
            hit = rest().find(fits) ?? (placed ? -1 : hit);
            last = hit >= 0 && !fits(hit);
          }
          chosen = -1;
          if (hit < 0 && ours) {
            await dropEntry(row);
            break;
          }
          if (hit >= 0) {
            used.add(hit);
            const name = nameOf(type,items[hit]);
            await fillEntry(role => {
              const cells = own();
              Object.values(cells).forEach(entry => owners.set(entry.el,name));
              return cells[role];
            },items[hit],type);
            Object.values(own()).forEach(entry => owners.set(entry.el,name));
            if (help && !stopped && gaps(own()).length) {
              const blank = new Set(gaps(own()).map(entry => entry.el));
              await help(scan().filter(entry => blank.has(entry.el)));
            }
            if (stopped) break;
            if (ours && !last && gaps(own()).length && await dropEntry(own())) {
              loose.push(hit);
              continue;
            }
            const kept = gaps(own()).length ? null : await keepEntry(own(),area()?.add);
            if (kept === false && ours && placed && await dropEntry(own())) continue;
            placed++;
            if (kept) {
              filed.add(key(items[hit]));
              await wait(200);
              continue;
            }
          }
          Object.values(area()?.rows[at] || row).forEach(entry => handled.add(entry.el));
          continue;
        }
        const shown = now.add ? now.text() : '';
        items.forEach((item,i) => {
          if (used.has(i) || !filed.has(key(item)) && !(shown && likeness(type,shown,item) >= keysOf(type,item).length * 2)) return;
          used.add(i);
          placed++;
        });
        if (!now.add || last) break;
        chosen = rest().find(fits) ?? -1;
        if (chosen < 0 && !placed) {
          // Nothing can go in as it is. Add the newest one and let AutoApply ask for the rest.
          last = true;
          chosen = [...loose,...rest()].sort((a,b) => a - b)[0] ?? -1;
        }
        if (chosen < 0) break;
        now.add.scrollIntoView({block:'center'});
        click(now.add);
        if (!await until(() => open(area()) >= 0,4000)) break;
        await wait(200);
      }
      count += placed;
    }
    return count;
  }

  // ---- moving on ----
  const passwords = () => finder()('input[type=password]').filter(el => !el.disabled && !el.readOnly && visible(el));
  const SEND = /^(?:(?:submit|send|complete|finish)(?: (?:my|your|the))?(?: (?:job )?application)?(?: now)?|apply(?: now| (?:for|to) (?:this|the) (?:job|position|role))?|submit and apply)$/;
  const NEXT = /^(?:next(?: step| page)?|continue(?: application)?|save (?:and )?(?:continue|next)|proceed)$/;
  const JOIN = /^(?:create (?:an |my |your )?(?:new )?account|sign up|register(?: now)?)$/;
  const ENTER = /^(?:sign in|log ?in)$/;
  // Workday lays a clear pane over some buttons. The pane is what a person really clicks.
  const PANE = '[data-automation-id=click_filter]';
  const slotted = el => [...el.querySelectorAll('slot')].flatMap(slot => slot.assignedNodes({flatten:true})).map(item => item.textContent).join(' ');
  const caption = el => tidy(el.nodeName === 'INPUT' ? el.value : el.getAttribute('aria-label') || tidy(el.textContent) || slotted(el) ||
    (el.matches(PANE) ? el.parentElement?.querySelector('button')?.textContent : ''));
  /** The words people see on a button. */
  const face = el => tidy(el.value) || tidy(el.textContent) || slotted(el) || tidy(el.getAttribute('aria-label'));
  /** The one button after the form that does this. None when there is any doubt. */
  function control(test, entries) {
    const fields = entries.map(entry => entry.el).concat(passwords());
    const last = fields.reduce((a,b) => !a || a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? b : a,null);
    const form = last?.closest('form');
    const hits = finder()(`button,input[type=submit],input[type=button],[role=button],${PANE}`).filter(el =>
      !el.disabled && el.getAttribute('aria-disabled') !== 'true' && visible(el) && test.test(plain(caption(el))) &&
      !(el.matches('button') && el.parentElement?.querySelector(PANE)) &&
      (!last || form && (el.form === form || form.contains(el)) || last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
    const own = form ? hits.filter(el => el.form === form || form.contains(el)) : [];
    const list = (own.length ? own : hits).filter((el,i,all) => !all.some(other => other !== el && el.contains(other)));
    return list.length === 1 ? list[0] : null;
  }
  function onward(entries) {
    const secret = passwords();
    if (secret.length) return secret.some(el => !el.value) ? null : control(secret.length > 1 ? JOIN : ENTER,entries) || control(JOIN,entries) || control(SEND,entries) || control(NEXT,entries);
    return control(SEND,entries) || control(NEXT,entries);
  }
  /** A security check the applicant has to complete before the form can go. */
  function challenge() {
    const all = finder();
    if (all('[name=g-recaptcha-response],[name=h-captcha-response],[name=cf-turnstile-response]').some(el => el.value)) return false;
    return all('iframe,.cf-turnstile').some(el => {
      if (!visible(el) || el.getBoundingClientRect().width < 100) return false;
      if (el.nodeName !== 'IFRAME') return true;
      return /recaptcha\/(?:api2|enterprise)\/|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs\.com|funcaptcha\.com|captcha-delivery\.com/.test(el.src) && !/size=invisible/.test(el.src);
    });
  }
  /** Why the form cannot go yet, or '' when it can. */
  function obstacle(entries) {
    if (entries.some(entry => entry.required && !entry.done && !(entry.kind === 'file' && notes.get(entry.label) === 'done'))) return 'missing';
    if (challenge()) return 'Complete the security check on the page, then submit.';
    for (const form of new Set(entries.map(entry => entry.el.form).filter(form => form && !form.noValidate))) {
      const bad = [...form.elements].find(el => el.willValidate && !el.validity.valid);
      if (bad) return `Check this field first: ${labelOf(bad).slice(0,100)}`;
    }
    const wrong = entries.find(entry => entry.el.getAttribute('aria-invalid') === 'true');
    return wrong ? `Check this field first: ${wrong.label.slice(0,100)}` : '';
  }

  // ---- talking to AutoApply ----
  function ask(message) {
    return new Promise((resolve,reject) => {
      const popup = window.open(bridge,'autoapply_bridge','popup,width=440,height=600');
      if (!popup) return reject(new Error('popup'));
      let ready = false;
      const started = Date.now();
      const timer = setInterval(() => {
        const age = Date.now() - started;
        if (!ready && age > 9000 || popup.closed && age > (ready ? 600 : 3000)) {
          clearInterval(timer);
          setTimeout(() => reject(new Error(ready ? 'closed' : 'blocked')),400);
        }
      },300);
      window.addEventListener('message',function receive(event) {
        if (event.origin !== home || event.source !== popup && !popup.closed || event.data?.autoapply !== 1) return;
        if (event.data.type === 'ready') {
          ready = true;
          popup.postMessage({autoapply:1,v:VERSION,...message},home);
        } else {
          clearInterval(timer);
          window.removeEventListener('message',receive);
          resolve(event.data);
        }
      });
    });
  }
  function page() {
    const meta = name => tidy(doc.querySelector(`meta[property="${name}"]`)?.content);
    return {url:location.href.split('#')[0].slice(0,2048),title:(tidy(doc.querySelector('h1')?.innerText) || meta('og:title') || tidy(doc.title)).slice(0,180),
      company:meta('og:site_name').slice(0,120)};
  }

  // ---- the panel ----
  let panel;
  let stopped = false;
  let running = false;
  let notes = new Map();
  let seen = '';
  let waiting = null;
  let watcher;
  function node(tag, attributes = {}, ...children) {
    const el = doc.createElement(tag);
    for (const [name,value] of Object.entries(attributes)) {
      if (typeof value === 'function') el.addEventListener(name,value);
      else if (value !== false && value != null) el.setAttribute(name,value);
    }
    el.append(...children.filter(child => child != null));
    return el;
  }
  function build() {
    const host = node('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:12px;width:min(340px,calc(100vw - 24px));' + (innerWidth < 560 ? 'bottom:12px' : 'top:12px');
    const shadow = host.attachShadow({mode:'closed'});
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host{color-scheme:light}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
      section{background:#fff;color:#1c1b19;border:1px solid #d9dbe3;border-radius:14px;box-shadow:0 12px 40px rgba(20,35,40,.24);padding:14px 16px;font-size:14px;line-height:1.45;max-height:min(560px,calc(100vh - 24px));overflow:auto}
      @media(max-width:560px){section{max-height:48vh}ul{max-height:22vh}}
      section.small{padding:8px 12px}.small header{margin:0}.small div{display:none}header span{flex:1}
      header{display:flex;align-items:center;justify-content:space-between;color:#0b7c98;font-weight:700;margin-bottom:6px}
      p{margin:4px 0 10px}small{color:#5c5a55}ul{list-style:none;margin:6px 0 12px;padding:0;max-height:220px;overflow:auto;border-top:1px solid #ebeae6}
      li button{width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #ebeae6;padding:8px 2px;font-size:13px;color:#1c1b19;cursor:pointer}li button:hover{color:#0b7c98}
      .row{display:flex;gap:8px;flex-wrap:wrap}.b{border:1px solid #cfd2dc;background:#fff;color:#1c1b19;border-radius:9px;padding:8px 12px;font-size:13.5px;font-weight:550;cursor:pointer;text-decoration:none}
      .b.p{background:#0b7c98;border-color:#0b7c98;color:#fff}.x{border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#5c5a55;padding:2px 4px}
      .bar{height:6px;border-radius:9px;background:#e3e7ea;overflow:hidden;margin:6px 0 12px}.bar i{display:block;height:100%;background:#0b7c98;transition:width .2s}
      button:focus-visible,a:focus-visible{outline:2px solid #0b7c98;outline-offset:2px}
    `);
    shadow.adoptedStyleSheets = [sheet];
    const body = node('div',{role:'status','aria-live':'polite'});
    const fold = node('button',{class:'x','aria-label':'Minimise AutoApply','aria-expanded':'true',click:() => size(!box.classList.contains('small'))},'–');
    const box = node('section',{role:'dialog','aria-label':'AutoApply'},
      node('header',{},node('span',{},'AutoApply'),fold,node('button',{class:'x','aria-label':'Close AutoApply',click:close},'×')),body);
    // Folding uncovers whatever the employer's page has underneath.
    const size = small => {
      box.classList.toggle('small',small);
      fold.textContent = small ? '+' : '–';
      fold.setAttribute('aria-label',small ? 'Expand AutoApply' : 'Minimise AutoApply');
      fold.setAttribute('aria-expanded',String(!small));
    };
    shadow.append(box);
    doc.documentElement.append(host);
    panel = {host,body,size};
  }
  const show = (...children) => {
    if (!panel) build();
    panel.size(false);
    panel.body.replaceChildren(...children.filter(Boolean));
  };
  const button = (text,action,main) => node('button',{class:main ? 'b p' : 'b',click:action},text);
  const row = (...children) => node('div',{class:'row'},...children);
  function close() {
    stopped = true;
    clearInterval(watcher);
    panel?.host.remove();
    panel = null;
    delete window.__autoApplyButton;
  }
  function reveal(entry) {
    const target = entry.items ? up(entry.el) : entry.kind === 'combo' ? entry.el.closest('[class*="control"]') || entry.el : entry.el;
    const area = exists(target) && target.getBoundingClientRect().width > 3 ? target : up(target);
    area.scrollIntoView({block:'center',behavior:'smooth'});
    const old = area.style.outline;
    area.style.outline = '3px solid #23b1cc';
    setTimeout(() => { area.style.outline = old; },2200);
    entry.el.focus({preventScroll:true});
  }
  const signature = list => list.map(entry => `${entry.kind}${entry.label}`).join('|');
  function report(filled, reply, note) {
    const now = scan();
    seen = signature(now);
    const open = now.filter(entry => !entry.done && !(entry.kind === 'file' && notes.get(entry.label) === 'done'));
    const must = open.filter(entry => entry.required);
    const rest = open.length - must.length;
    const secret = passwords().some(el => !el.value);
    const held = must.length ? '' : obstacle(now);
    const target = must.length || secret ? null : onward(now);
    waiting = must.length ? () => report(filled,reply,note) : null;
    const history = reply?.past ? ` and ${reply.past} ${reply.past === 1 ? 'entry' : 'entries'} of your work history` : '';
    show(node('p',{},node('strong',{},`Filled ${filled} ${filled === 1 ? 'field' : 'fields'}${history}${reply?.person ? ` as ${reply.person}` : ''}.`),
      ` ${must.length ? `${must.length} required ${must.length === 1 ? 'field needs' : 'fields need'} you:` : held && held !== 'missing' ? held : target ? 'Nothing required is missing.' : 'Check the form, then press the employer’s button.'}`),
      must.length ? node('ul',{},...must.map(entry => node('li',{},node('button',{click:() => reveal(entry)},entry.label.length > 120 ? `${entry.label.slice(0,117).replace(/\s+\S*$/,'')}…` : entry.label,
        notes.get(entry.label) === 'yours' ? node('small',{},' · only you should answer this') : '')))) : null,
      rest ? node('p',{},node('small',{},`${rest} optional ${rest === 1 ? 'field is' : 'fields are'} blank.`)) : null,
      secret ? node('p',{},node('small',{},reply?.secret === 'none' ? 'This page asks for a password. Save one under Application setup and AutoApply fills it in next time.' : 'This page asks for a password. Type the one you use here.')) : null,
      note ? node('p',{},node('small',{},note)) : null,
      reply?.tip ? node('p',{},node('small',{},reply.tip)) : null,
      reply?.update ? node('p',{},node('small',{},'A newer button is available in AutoApply under Autofill button.')) : null,
      row(target ? button(`Press “${face(target).slice(0,30)}”`,() => go(target),true) : null,
        button(must.length ? 'Fill again' : 'Check again',run),button('I submitted it',() => submitted(),!must.length && !target)));
  }
  /** A short pause the applicant can stop, by the panel or by touching the page. */
  async function countdown(label) {
    const halt = event => { if (event.isTrusted && !event.composedPath().includes(panel?.host)) stopped = true; };
    const kinds = ['pointerdown','keydown'];
    kinds.forEach(name => doc.addEventListener(name,halt,true));
    let now = false;
    try {
      for (let left = 5; left > 0 && !stopped && !now; left--) {
        show(node('p',{},node('strong',{},'Everything is filled in. '),`Pressing “${label}” in ${left}…`),
          row(button('Stop',() => { stopped = true; }),button('Now',() => { now = true; },true)));
        for (let part = 0; part < 10 && !stopped && !now; part++) await wait(100);
        while (doc.hidden && !stopped) await wait(300);
      }
    } finally { kinds.forEach(name => doc.removeEventListener(name,halt,true)); }
    return !stopped;
  }
  /** Goes on by itself when AutoApply said so and nothing is in the way. */
  async function advance(filled, reply) {
    const target = await until(() => {
      const now = scan();
      return !obstacle(now) && onward(now);
    },4000);
    if (!target) return false;
    const label = face(target).slice(0,40);
    if (!await countdown(label)) {
      stopped = false;
      report(filled,reply,'Stopped. Nothing was sent.');
      return true;
    }
    if (!target.isConnected || obstacle(scan())) return false;
    await go(target);
    return true;
  }
  const thanked = () => thanks.test(doc.body.innerText.slice(0,20000));
  /** Presses the employer's button once, then says what the page did. */
  async function go(target) {
    const before = scan();
    const old = new Set(before.map(entry => entry.label));
    const already = thanked();
    const account = passwords().length > 0;
    seen = '';
    running = true;
    show(node('p',{},'Waiting for the employer’s page…'));
    click(target);
    const outcome = await until(() => {
      const now = scan();
      if (thanked() && (!already || !now.length)) return 'sent';
      if (now.length ? !now.some(entry => old.has(entry.label)) : before.length || !target.isConnected) return now.length ? 'step' : 'gone';
      return '';
    },15000);
    running = false;
    if (!panel) return;
    if (outcome === 'sent') return finished();
    if (outcome === 'step') return step();
    if (outcome === 'gone') {
      await wait(1500);
      if (thanked()) return finished();
      if (account) return show(node('p',{},'Account step done. If the employer emailed you a code or link, use it now, then continue here.'),row(button('Continue',run,true)));
      const final = control(SEND,[]);
      return final ? show(node('p',{},'Last step. Look over the summary, then send it.'),row(button(`Press “${face(final).slice(0,30)}”`,() => go(final),true),button('I submitted it',() => submitted())))
        : show(node('p',{},'The form has closed. If the page says your application arrived, save it.'),row(button('Save and open next job',() => submitted(true),true),button('Check again',run)));
    }
    report(0,null,'The page has not moved on yet. Look for a highlighted field, a message or a security check.');
  }
  function step() {
    waiting = null;
    seen = signature(scan());
    show(node('p',{},'A new step is open.'),row(button('Fill this step',run,true)));
  }
  const problem = error => ({
    popup:'Your browser blocked the AutoApply window. Press Continue to open it.',
    blocked:'This site blocks the connection to AutoApply. Copy your details from the job in AutoApply instead.',
    closed:'The AutoApply window closed before your details arrived.'
  }[error.message] || 'AutoApply could not read this page. Copy your details from the job in AutoApply instead.');
  async function run() {
    if (running) return;
    running = true;
    stopped = false;
    try {
      const entries = scan();
      const empty = entries.filter(entry => !entry.done);
      const secret = passwords().filter(el => !el.value);
      const sections = ledgers(entries).length > 0;
      if (!empty.length && !secret.length && (!sections || past)) {
        const frame = [...doc.querySelectorAll('iframe')].find(item => {
          try { return formHosts.test(new URL(item.src).hostname) && exists(item); }
          catch { return false; }
        });
        if (frame) return show(node('p',{},'The form on this page belongs to ',node('strong',{},new URL(frame.src).hostname),'. Open it directly, then press the AutoApply button again.'),
          row(node('a',{class:'b p',href:frame.src},'Open the form')));
        if (!entries.length && thanked()) return finished();
        const target = !obstacle(entries) && onward(entries);
        return show(node('p',{},obstacle(entries) || (entries.length ? 'Every field on this page already has an answer.' : target ? 'Nothing to fill in here.' : 'No form fields here yet. Open the application form, then press the AutoApply button again.')),
          row(target ? button(`Press “${face(target).slice(0,30)}”`,() => go(target),true) : null,
            button('Check again',run),button('I submitted it',() => submitted())));
      }
      show(node('p',{},'Getting your details from AutoApply…'));
      const reply = await ask({type:'form',page:page(),history:sections,passwords:secret.length > 2 ? 0 : secret.length,fields:empty.map(entry => ({kind:entry.kind === 'pick' ? 'combo' : entry.kind,type:entry.type || '',
        label:entry.label,hint:entry.hint || '',placeholder:entry.placeholder || '',autocomplete:entry.autocomplete || '',max:entry.max || 0,part:entry.part || '',row:entry.row || 0,
        accept:entry.accept || '',required:!!entry.required,options:(entry.options || []).slice(0,60).map(text => text.slice(0,160))}))});
      if (reply.type !== 'answers') return show(node('p',{},reply.note || 'Nothing was filled.'),row(button('Try again',run,true)));
      await until(() => doc.hasFocus(),1200);
      notes = new Map((reply.left || []).map(item => [empty[item.i]?.label,item.why]));
      const files = reply.files || [];
      const answers = reply.fills || [];
      const total = files.length + answers.length;
      const secretWord = reply.password;
      delete reply.password;
      let handled = 0;
      let filled = 0;
      const paint = () => show(node('p',{},`Filling in ${reply.person || 'your details'}…`),
        node('div',{class:'bar'},Object.assign(node('i'),{style:`width:${total ? Math.round(handled / total * 100) : 100}%`})),
        row(button('Stop',() => { stopped = true; })));
      paint();
      for (const file of files) {
        if (stopped) break;
        const entry = empty[file.i];
        try {
          if (entry && attach(entry,file)) {
            filled++;
            notes.set(entry.label,'done');
          }
        } catch { /* Listed as unfilled below. */ }
        handled++;
        paint();
        await wait(file.kind === 'resume' ? 1600 : 300);
      }
      for (const answer of answers) {
        if (stopped) break;
        const old = empty[answer.i];
        handled++;
        if (!old) continue;
        // Some forms redraw after the résumé is read. Keep what is there unless it is the site's own guess.
        const entry = scan().find(item => item.el === old.el || !old.el.isConnected && item.kind === old.kind && item.label === old.label);
        if (!entry || entry.done && !differs(entry,answer)) continue;
        try { if (await fill(entry,answer)) filled++; }
        catch { /* Listed as unfilled below. */ }
        paint();
        await wait(40);
      }
      if (reply.history && !stopped) {
        show(node('p',{},'Filling in your past jobs and schools…'),row(button('Stop',() => { stopped = true; })));
        reply.past = await fillPast(reply.history);
      }
      if (secretWord && !stopped) for (const el of passwords()) {
        if (el.value) continue;
        write(el,secretWord);
        el.dispatchEvent(new FocusEvent('blur'));
        if (el.value) filled++;
      }
      const halted = stopped;
      stopped = false;
      if (reply.auto && !halted) {
        show(node('p',{},'Checking the form…'));
        if (await advance(filled,reply)) return;
        stopped = false;
      }
      report(filled,reply,halted ? 'Stopped. Nothing else was filled.' : '');
    } catch (error) {
      if (panel) show(node('p',{},problem(error)),row(button(error.message === 'popup' ? 'Continue' : 'Try again',run,true)));
    } finally { running = false; }
  }
  function finished() {
    seen = '';
    show(node('p',{},node('strong',{},'Application sent. '),'Record it in AutoApply.'),
      row(button('Save and open next job',() => submitted(true),true),button('Save only',() => submitted()),button('Not sent yet',() => report(0))));
  }
  async function submitted(next = false) {
    show(node('p',{},'Saving in AutoApply…'));
    try {
      const reply = await ask({type:'submitted',page:page(),next});
      if (reply.type === 'saved' && /^https:\/\//.test(reply.next?.url || '')) {
        show(node('p',{},`${reply.note || 'Saved.'} Opening ${reply.next.title || 'the next job'}…`));
        return location.assign(reply.next.url);
      }
      show(node('p',{},`${reply.note || 'Saved.'}${next && reply.type === 'saved' ? ' No other job is waiting.' : ''}`),row(button('Close',close,true)));
    } catch (error) {
      show(node('p',{},problem(error)),row(button(error.message === 'popup' ? 'Continue' : 'Try again',() => submitted(next),true)));
    }
  }
  // The extension brings its own steps and only borrows the tools.
  if (kit) return {scan,fill,ledgers,fillPast,expectPast:history => { past = history; },differs,attach,choices,match,passwords,codeBoxes,control,onward,obstacle,challenge,visible,finder,words,labelOf,
    write,press,enter,leave,until,wait,tidy,plain,caption,node,row,button,show,close,notes,formHosts,buttons:{SEND,NEXT,JOIN,ENTER},
    halt:value => { stopped = value; },halted:() => stopped,shown:() => panel};
  watcher = setInterval(() => {
    if (running || !panel || doc.hidden || !seen) return;
    const now = scan();
    // The applicant answered the last open question, so offer the button.
    if (waiting && now.length && obstacle(now) !== 'missing') return waiting();
    if (!now.length && thanked()) {
      finished();
    } else if (now.length && signature(now) !== seen && now.filter(entry => !entry.done).length > 1 && !now.some(entry => seen.includes(entry.label))) {
      step();
    }
  },1500);
  window.__autoApplyButton = run;
  run();
}
