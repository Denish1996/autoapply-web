// The AutoApply button. This function is copied into a bookmark and runs on the
// employer's page only when the applicant presses it. It holds no personal data and
// evaluates no remote code. Labels go to bridge.html; answers come back once. It
// presses Submit only when the applicant switched that on, nothing required is left
// and no security check is waiting. CAPTCHAs and emailed codes are never touched.
// The browser extension carries the same file and passes a kit: it then gets the form
// tools back and decides itself what to do with them.
function AutoApplyEngine(bridge, kit) {
  const VERSION = 4;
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
  // Messages a form shows under a field say what is wrong, not what is asked.
  const COMPLAINTS = '[role=alert],[data-automation-id=inputAlert],[data-automation-id=errorMessage],[data-automation-id=errorHeading],[data-automation-id=errorBanner]';
  const FAULTY = /(?:^|[\s_-])(?:errors?|invalid|(?:helper|field|form|input|validation)-?_?errors?|errors?-?_?(?:msg|messages?|text|labels?)|invalid-?_?feedback)(?:$|[\s_-])/i;
  const REFUSAL = /\b(?:is|are) (?:a )?(?:required|mandatory|invalid|missing)\b|\brequired field\b|\bmust (?:have|be|not)\b|\b(?:can't|cannot|may not|should not) be\b|^(?:error|required|please|invalid|enter|select|choose)\b/;
  function fault(node) {
    // Workday reads a date out for screen readers, right beside its boxes.
    if (node.matches(COMPLAINTS) || !node.childElementCount && /^\s*current value is\b/i.test(node.textContent)) return true;
    if (!FAULTY.test(`${node.getAttribute('class') || ''} ${node.getAttribute('id') || ''}`) && !(node.childElementCount < 4 && /^\s*error:/i.test(node.textContent.slice(0,60)))) return false;
    // A whole field is often marked as wrong. Only the message itself is left out.
    return !node.querySelector(`${CONTROL},label,legend`) && (!/^(?:LABEL|LEGEND)$/.test(node.nodeName) || REFUSAL.test(plain(node.textContent)));
  }
  function words(node, skip, limit = 700) {
    let out = '';
    const walk = item => {
      if (out.length > limit) return;
      if (item.nodeType === 3) {
        out += ` ${item.data}`;
        return;
      }
      if (item.nodeType !== 1 || IGNORED.test(item.nodeName) || skip?.has(item)) return;
      if (/^(?:listbox|option|alert|tooltip|menu)$/.test(item.getAttribute('role') || '') || !exists(item) || fault(item)) return;
      for (const child of item.childNodes) walk(child);
    };
    for (const child of node?.childNodes || []) walk(child);
    return tidy(out);
  }
  // What stands around a field without asking anything: the choice a closed list shows, "Required", counters.
  const FILLER = /\b(?:please |click to )?(?:select|choose)(?: one| an? (?:option|value|answer)| from (?:the )?list| file| \.+)?$|\b(?:please |click to )?(?:select|choose) (?:one|an? (?:option|value|answer))\b|\b(?:required|optional|mandatory|search|type here|type to search|(?:enter |type )?your (?:answer|response)|answer|response|enter|value|field|input|text ?(?:input|box|area|field)|textarea|drop ?down|list ?box|combo ?box|options?|open|none selected|items?|characters?|words?|selected|left|remaining|of|month|day|year|mm|dd|yyyy|\d+)\b/g;
  const hollow = text => !/\p{L}/u.test(plain(text).replace(FILLER,' '));
  const byIds = (el,name) => tidy((el.getAttribute(name) || '').split(/\s+/).filter(Boolean)
    .map(id => el.getRootNode().getElementById?.(id) || doc.getElementById(id)).filter(node => node && node !== el && !(el.matches(CONTROL) && el.contains(node)) && !fault(node)).map(node => words(node,null,3000)).join(' '));
  /** Some lists keep their choice in a nameless text box of their own, beside the button. */
  const shadow = el => el.nodeName === 'INPUT' && !el.id && !el.name && !!el.parentElement?.querySelector(':scope > button[aria-haspopup=listbox]');
  const others = (node, own) => [...(node.querySelectorAll?.(CONTROL) || [])].some(el => !own.has(el) && el.type !== 'file' && !shadow(el) && visible(el));
  function around(start, own, skip) {
    let node = start;
    for (let step = 0; node && step < 8; step++) {
      if (node === doc.body || node.nodeName === 'FORM') return '';
      if (others(node,own)) return '';
      const text = words(node,skip,3000);
      if (!hollow(text)) return text;
      node = up(node);
    }
    return '';
  }
  /** An aria-label. On a closed list some forms add the choice and the word "Required" to it. */
  function spoken(el) {
    const text = tidy(el.getAttribute('aria-label'));
    if (el.nodeName !== 'BUTTON') return text;
    const [own,shown] = [tidy(text.replace(/(?:^|\s)required\s*$/i,'')),tidy(el.textContent)];
    return shown && own.endsWith(shown) ? tidy(own.slice(0,-shown.length)) : own;
  }
  const first = (...tries) => {
    for (const read of tries) {
      const text = read();
      if (!hollow(text)) return text;
    }
    return '';
  };
  /** The label of one choice, also where the whole question is wrapped in a label of its own. */
  function tagLabel(el) {
    const all = [...(el.labels || [])];
    return all.find(label => !all.some(other => other !== label && label.contains(other))) || null;
  }
  const ownLabel = el => first(() => tidy([...(el.labels || [])].filter(label => !fault(label)).map(label => words(label,null,3000)).join(' ')),() => byIds(el,'aria-labelledby'),() => spoken(el));
  /** The heading of the box a field has for itself. */
  function heading(el, own) {
    const box = el.closest('fieldset,[role=group],[role=radiogroup],[data-automation-id^=formField]');
    if (!box || others(box,own)) return '';
    const legend = box.querySelector('legend'), text = first(() => words(legend,null,3000),() => byIds(box,'aria-labelledby'),() => tidy(box.getAttribute('aria-label')));
    // Below the title of a section the question itself comes as a text of its own.
    return !legend || /\?/.test(text) || hollow(words(box,new Set([legend]))) ? text : '';
  }
  /** Web components often carry the question as an attribute: <x-input label="First name" required>. */
  function component(el) {
    let node = up(el);
    for (let step = 0; node && step < 6; node = up(node), step++) if (node.nodeName.includes('-') && node.hasAttribute('label')) return node;
    return null;
  }
  /** The text that stands right before a field, up to the field before it. For forms that are one flat list. */
  function before(el, own) {
    let node = el;
    for (let level = 0; node && level < 4 && node !== doc.body && node.nodeName !== 'FORM'; node = up(node), level++) {
      for (let at = node.previousSibling; at; at = at.previousSibling) {
        if (at.nodeType === 3 && !hollow(at.data)) return tidy(at.data);
        if (at.nodeType !== 1 || /^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(at.nodeName) || at.type === 'hidden') continue;
        // Another field ends the search. What stands before it belongs to that one.
        if (at.matches('input,select,textarea,button') || at.querySelector('input:not([type=hidden]),select,textarea')) return '';
        if (!exists(at) || fault(at)) continue;
        const text = words(at,null,3000);
        if (!hollow(text)) return text;
      }
    }
    return '';
  }
  const TELLING = /name|mail|phone|mobile|city|town|state|province|zip|postal|postcode|address|linked|website|country|salary|company|title|school|degree/i;
  /** "cEmailAddress" and "home_city" as words. */
  const spelled = el => tidy((el.getAttribute('name') || el.getAttribute('id') || '').replace(/(\p{Ll})(\p{Lu})/gu,'$1 $2').replace(/[\[\]_.-]+/g,' ')).replace(/^\p{Ll} (?=\p{Lu})/u,'');
  /** A field that stands alone: the text before it, unless its own name in the code says something else. */
  function bareLabel(el, own) {
    const named = spelled(el), text = before(el,own);
    if (!text || !TELLING.test(named)) return text;
    const parts = plain(text).split(' ').filter(word => word.length > 3);
    return plain(named).split(' ').some(word => word.length > 3 && parts.some(part => part.startsWith(word) || word.startsWith(part))) ? text : named;
  }
  const EXAMPLE = /@|:\/\/|\be\.?g\b|\bexample\b|^[\d\s.,+()/:-]+$/i;
  function labelOf(el) {
    const own = new Set([el]);
    const found = first(() => ownLabel(el),() => tidy(component(el)?.getAttribute('label')),() => heading(el,own),() => around(up(el),own),() => EXAMPLE.test(el.placeholder || '') ? '' : tidy(el.placeholder),() => bareLabel(el,own),() => tidy(el.getAttribute('title')));
    if (found) return found.replace(/\s+(?:please )?(?:select|choose)(?: one| an option)?\W*$/i,'') || found;
    // Nothing asks anything here. "Search" still says more than a name out of the code.
    const poor = [...[...(el.labels || [])].map(label => words(label)),spoken(el),tidy(el.placeholder)].find(text => /\p{L}/u.test(text.replace(/\b(?:required|optional|error)\b/gi,'')));
    return poor || spelled(el);
  }
  function groupLabel(items, optionNodes) {
    const own = new Set(items);
    const skip = new Set(optionNodes);
    let node = items[0];
    while (node && !items.every(item => node.contains(item))) node = up(node);
    const set = items[0].closest('fieldset,[role=radiogroup],[role=group]');
    if (set && items.every(item => set.contains(item))) {
      const named = first(() => byIds(set,'aria-labelledby'),() => tidy(set.getAttribute('aria-label')),() => words(set.querySelector('legend'),null,3000));
      if (named) return named;
    }
    return around(node,own,skip);
  }
  /** What a long text asks. Some employers put a whole policy in front of their question. */
  function gist(text) {
    if (text.length <= 280) return text;
    const parts = text.replace(/\*{2,}/g,' ').split(/(?<=\p{Ll}[.?!)])(?=\p{Lu}\p{Ll})|(?<=[.?!:])\s+(?=[\p{Lu}\d("“])/u).map(tidy).filter(part => /\p{L}/u.test(part));
    let at = parts.findLastIndex(part => /\?/.test(part));
    if (at < 0) at = parts.findLastIndex(part => /^(?:please|select|choose|describe|provide|enter|indicate|list|tell|explain|i )\b/i.test(part));
    if (at < 0) at = parts.length - 1;
    let out = parts[at] || text;
    // "If so, when?" needs the sentence before it.
    if (out.length < 40 && parts[at - 1] && parts[at - 1].length < 240) out = `${parts[at - 1]} ${out}`;
    for (let next = at + 1; next < parts.length && out.length + parts[next].length < 280; next++) out += ` ${parts[next]}`;
    return out.length < 12 || out.length > 600 ? text : out;
  }
  const describe = el => ({
    placeholder:tidy(el.placeholder).slice(0,200), autocomplete:tidy(el.getAttribute('autocomplete')).slice(0,80),
    max:el.maxLength > 0 ? el.maxLength : 0
  });
  const marked = node => /(?:^|[\s_-])required(?:$|[\s_-])/i.test(node?.getAttribute?.('class') || '');
  const needed = (el,label) => !!el.required || el.getAttribute('aria-required') === 'true' || !!component(el)?.hasAttribute('required') || /[*✱]|\(required\)/i.test(label.replace(/\*{2,}/g,'')) || el.nodeName === 'BUTTON' && /(?:^|\s)required\s*$/i.test(el.getAttribute('aria-label') || '') || [...(el.labels || [])].some(marked) ||
    !!el.closest('[data-automation-id^=formField]')?.querySelector('legend abbr[title=required],label abbr[title=required]');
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
  const chosenButton = el => /true/.test(`${el.getAttribute('aria-pressed')}${el.getAttribute('aria-checked')}`) || /active|selected/i.test(el.getAttribute('class') || '');
  // Workday's search boxes: what was picked stands beside the box as a small tag.
  const SEARCH = '[data-automation-id=searchBox],[data-automation-id=monikerSearchBox],[data-uxi-widget-type=selectinput],[data-automation-id=multiSelectContainer] input';
  const shellOf = el => el.closest('[data-automation-id=multiSelectContainer]') || el.closest('[data-automation-id^=formField]') || up(el);
  const tagsOf = el => [...shellOf(el).querySelectorAll('[data-automation-id=selectedItem]')].filter(exists);
  /** The name a form gives a field in its code. It stays when the form draws the field again. */
  const codeOf = el => el.closest('[data-fkit-id]')?.getAttribute('data-fkit-id') || el.getAttribute('id') || el.getAttribute('name') || '';
  /** What AutoApply gets to know about a field. The page's own code and the value stay here. */
  const outline = entry => ({kind:entry.kind === 'pick' ? 'combo' : entry.kind,type:entry.type || '',label:entry.label,base:entry.base || '',about:entry.full || '',hint:entry.hint || '',
    placeholder:entry.placeholder || '',autocomplete:entry.autocomplete || '',max:entry.max || 0,part:entry.part || '',row:entry.row || 0,accept:entry.accept || '',required:!!entry.required,
    options:(entry.options || []).slice(0,60).map(text => text.slice(0,160))});
  /** Every field on the page. Fields of past jobs and schools carry the name of their entry. */
  function scan() {
    const found = sorted(named(fields())), times = new Map();
    for (const entry of found) {
      const code = codeOf(entry.el), name = [entry.kind,code,!code && entry.part ? `${entry.part}${entry.row}` : '',entry.base ?? entry.label].join('|'), nth = times.get(name) || 0;
      times.set(name,nth + 1);
      Object.assign(entry,{code,key:nth ? `${name}|${nth}` : name});
    }
    return found;
  }
  /** The same field after the form was drawn again. */
  function again(old, list = scan()) {
    const same = list.find(entry => entry.el === old.el);
    if (same || old.el.isConnected) return same;
    return list.find(entry => entry.key === old.key) || old.code && list.find(entry => entry.code === old.code && entry.kind === old.kind) || list.find(entry => !old.code && entry.kind === old.kind && entry.label === old.label);
  }
  const ticked = el => el.checked || el.getAttribute('aria-checked') === 'true' || el.nodeName === 'INPUT' && el.type === 'radio' && el.closest('[role=radio]')?.getAttribute('aria-checked') === 'true';
  const CONSENT = /\b(?:agree|consent|accept|acknowledg\w*|confirm|certify|understand|subscribe|terms|privacy|notif\w+|contact me|opt[- ]?in|i have (?:read|a)|remember|same as|currently)\b/i;
  /** Tick boxes without a common name still answer one question when they stand together below it.
      Takes them out of the list of single ones. Consents stay what they are: one decision each. */
  function bunches(groups) {
    const out = [], singles = [...groups.values()].flatMap(set => [...set].filter(([key,items]) => key.startsWith('checkbox') && items.length === 1).map(([key,[el]]) => ({set,key,el})));
    const done = new Set();
    for (const {el} of singles) {
      if (done.has(el)) continue;
      const named = el.closest('[data-automation-id$=CheckboxGroup]');
      let node = named || up(el), mates = [];
      for (let step = 0; node && step < 5 && node !== doc.body && node.nodeName !== 'FORM'; node = up(node), step++) {
        mates = singles.filter(other => !done.has(other.el) && holds(node,other.el));
        if (mates.length > 1 || others(node,new Set([el]))) break;
      }
      if (!node || mates.length < 2) continue;
      const items = mates.map(mate => mate.el), own = new Set(items);
      if (others(node,own) || items.some(item => seatOf({el:item}))) continue;
      const texts = items.map(item => words(tagLabel(item)) || ownLabel(item) || around(up(item),new Set([item])));
      if (!named && (texts.some(text => !text || text.length > 90 || CONSENT.test(text)) || hollow(groupLabel(items,items.map(item => tagLabel(item) || up(item)))))) continue;
      items.forEach(item => done.add(item));
      mates.forEach(({set,key}) => set.delete(key));
      out.push(new Map([['checkbox:together',items]]));
    }
    return out;
  }
  function fields() {
    const all = finder();
    const found = [];
    const used = new Set(kit ? codeBoxes() : []);
    const add = entry => {
      const full = tidy(entry.label).slice(0,3000);
      // A consent counts with every word of it. A question is what it asks.
      entry.label = (entry.kind === 'agree' ? full : gist(full)).slice(0,600);
      if (full.length > entry.label.length + 1) entry.full = full;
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
        done:pair.some(chosenButton)});
    }
    // Radio buttons and checkbox lists.
    const groups = new Map();
    for (const el of all('input[type=radio],input[type=checkbox],[role=radio]')) {
      // A drawn button with the real one inside it counts once.
      if (used.has(el) || el.disabled || el.nodeName !== 'INPUT' && el.querySelector('input[type=radio]')) continue;
      const box = el.closest('[role=radiogroup],fieldset') || el.form || el.getRootNode();
      const type = el.type === 'checkbox' ? 'checkbox' : 'radio';
      if (!groups.has(box)) groups.set(box,new Map());
      const key = `${type}:${el.name || (type === 'radio' ? '' : el.id)}`;
      const set = groups.get(box);
      if (!set.has(key)) set.set(key,[]);
      set.get(key).push(el);
    }
    // "I currently work here" is asked once in every entry, although the boxes of all entries share one name.
    for (const set of groups.values()) for (const [key,items] of [...set]) {
      if (!key.startsWith('checkbox') || items.length < 2) continue;
      const texts = items.map(item => plain(words(tagLabel(item)) || ownLabel(item)));
      if (!items.some(item => seatOf({el:item})) && (!texts[0] || texts.some(text => text !== texts[0]))) continue;
      set.delete(key);
      items.forEach((item,i) => set.set(`${key}|${i}`,[item]));
    }
    for (const set of [...groups.values(),...bunches(groups)]) for (const items of set.values()) {
      if (items.some(el => used.has(el))) continue;
      items.forEach(el => used.add(el));
      if (items.length < 2) {
        // One tick box on its own is usually a consent.
        const box = items[0];
        if (box.type !== 'checkbox' || !(box.labels?.[0] || up(box))?.getClientRects().length) continue;
        const label = ownLabel(box) || around(up(box),new Set([box]));
        add({kind:'agree',el:box,items,label,required:needed(box,label),options:[label.slice(0,160)],done:box.checked});
        continue;
      }
      const holders = items.map(el => tagLabel(el) || (el.nodeName === 'INPUT' ? up(el) : el));
      if (!holders.some(el => el.getClientRects().length)) continue;
      const label = groupLabel(items,holders) || (items[0].closest('[data-automation-id$=CheckboxGroup]') ? `Select all that apply: ${items.slice(0,3).map(el => ownLabel(el)).join(', ')}…` : '');
      add({kind:items[0].type === 'checkbox' ? 'list' : 'radio',el:items[0],items,label,
        required:items.some(el => needed(el,'')) || needed(items[0].closest('fieldset,[role=radiogroup]') || items[0],label) || [...(items[0].closest('fieldset,[role=radiogroup]')?.querySelectorAll('label,legend') || [])].some(marked),
        options:items.map((el,i) => words(holders[i]) || tidy(el.getAttribute('aria-label')) || tidy(el.value)),
        done:items.some(ticked)});
    }
    // A date split into month, day and year boxes is one question.
    // The numbers on show are drawn beside the boxes, which themselves are often invisible.
    for (const box of all('[data-automation-id=dateInputWrapper]')) {
      const parts = DATES.map(name => box.querySelector(`[data-automation-id=dateSection${name}-input]`));
      const own = parts.filter(Boolean);
      own.forEach(el => used.add(el));
      if (!parts[2] || own.some(el => el.disabled || el.readOnly) || !visible(box)) continue;
      const mine = new Set(own), text = first(() => own[0].labels?.length ? tidy([...own[0].labels].map(label => words(label)).join(' ')) : '',() => heading(up(box) || box,mine),() => around(up(box),mine,new Set([box])));
      const label = text.replace(/\s*current value is\b.*$/i,'').replace(/\s*\(?\b(?:mm|dd|yyyy)(?:\s*[/.-]\s*(?:mm|dd|yyyy))+\)?\s*$/i,'') || text;
      add({kind:'text',type:parts[1] ? 'date' : parts[0] ? 'month' : 'year',el:own[0],parts,label,hint:'',placeholder:'',autocomplete:'',max:0,
        required:own.some(el => needed(el,text)),done:own.every(el => tidy(el.value))});
    }
    for (const el of all(CONTROL)) {
      if (used.has(el) || el.disabled || shadow(el) || el.readOnly && el.getAttribute('role') !== 'combobox') continue;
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
        const label = first(() => byIds(el,'aria-labelledby'),() => ownLabel(el),() => group ? byIds(group,'aria-labelledby') : '',() => around(up(el),new Set([el]))) || tidy(hint) || 'File';
        add({kind:'file',type,el,label,hint:tidy(hint).slice(0,300),accept:el.accept || '',done:el.files.length > 0 || !!uploaded(el),required:needed(el,label + hint)});
        continue;
      }
      if (/^(?:password|checkbox|radio|color|range)$/.test(type) || /captcha/i.test(`${el.id} ${el.name}`) ||
          /^cc-|one-time-code/.test(el.getAttribute('autocomplete') || '') || !visible(el)) continue;
      const label = labelOf(el);
      const base = {el,label,...describe(el),hint:tidy(`${el.name || ''} ${el.id || ''}`).slice(0,120),required:needed(el,label)};
      if (el.nodeName === 'SELECT') {
        const options = [...el.options].filter(o => o.value !== '' && !o.disabled).map(o => tidy(o.textContent));
        const chosen = el.selectedOptions[0];
        add({...base,kind:'select',options,done:!!chosen && chosen.value !== '' && !vacant(tidy(chosen.textContent))});
      } else if (el.nodeName === 'BUTTON') {
        add({...base,kind:'pick',done:!vacant(tidy(el.textContent))});
      } else if (el.matches(SEARCH)) {
        add({...base,kind:'combo',search:true,done:tagsOf(el).length > 0});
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

  /** Workday lists what was sent beside the box and empties the box itself. */
  const uploaded = el => {
    const box = el.closest('[data-automation-id^=formField],[data-automation-id$=FileUpload]');
    return box?.querySelector('[data-automation-id^=file-upload-item]') || box?.querySelector('[data-automation-id=delete-file]')?.parentElement || null;
  };
  /** What a list says while nothing is chosen. */
  function vacant(text) {
    return !text || /^(?:(?:please )?(?:select|choose|pick)\b(?! not\b)|please\b|-+|none selected$|\.{2,}|…)/i.test(text);
  }
  const DIGITS = el => String(el?.value || '').replace(/\D/g,'');
  /** What a field holds now, in the words a person would use. */
  function read(entry) {
    const say = el => tidy(el?.textContent), {el} = entry;
    switch (entry.kind) {
      case 'text': case 'textarea': {
        if (!entry.parts) return el.value.trim();
        const [month,day,year] = entry.parts.map(DIGITS);
        if (!year || entry.parts[0] && !month || entry.parts[1] && !day) return '';
        return entry.parts[1] ? `${year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}` : entry.parts[0] ? `${month.padStart(2,'0')}/${year}` : year;
      }
      case 'select': return entry.done ? say(el.selectedOptions[0]) : '';
      case 'radio': case 'list': return entry.items.map((item,i) => ticked(item) ? entry.options[i] : '').filter(Boolean).join('; ');
      case 'buttons': return entry.options[entry.items.findIndex(chosenButton)] || '';
      case 'agree': return el.checked ? 'Yes' : '';
      case 'pick': return vacant(say(el)) ? '' : say(el);
      case 'combo': {
        if (entry.search) return tagsOf(el).map(tag => say(tag).replace(/^×\s*/,'')).join('; ');
        const shell = el.closest('[class*="control"]') || up(el);
        return [...(shell?.querySelectorAll('[class*="single-value"],[class*="singleValue"],[class*="multi-value__label"],[class*="multiValueLabel"]') || [])].map(say).filter(Boolean).join('; ') || tidy(el.value);
      }
      case 'file': return [...el.files].map(file => file.name).join('; ') || /[^\\/\n]*?\.(?:pdf|docx?|rtf|txt|odt|pages|png|jpe?g)/i.exec(uploaded(el)?.textContent || '')?.[0].trim() || '';
      default: return '';
    }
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
  /** "5 or more", "Under 2", "3 to 5 years" or "$80,000 - $99,999" as the numbers it means, or null. */
  function rangeOf(text) {
    const say = tidy(text).toLowerCase().replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').replace(/(\d)\s?k\b/g,'$1000').replace(/[$€£]/g,'');
    if (/\bmonths?\b|%/.test(say)) return null;
    const [,low,high] = /(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?\s*(?:-|–|—|to|and)\s*(\d+(?:\.\d+)?)/.exec(say) || [];
    if (high) return {min:Number(low),max:Number(high)};
    const numbers = say.match(/\d+(?:\.\d+)?/g) || [];
    if (numbers.length !== 1) return /^(?:none|no experience|zero)$/.test(say) ? {min:0,max:0} : null;
    const n = Number(numbers[0]);
    if (/\b(?:under|less than|fewer than|below|up to|at most|maximum)\b|</.test(say)) return {min:0,max:n};
    if (/\b(?:over|more than|above|greater than|at least|minimum|or more|plus|or (?:above|over|greater)|and (?:above|over|more|up))\b|\+|>/.test(say)) return {min:n,max:Infinity};
    return /^\D{0,14}\d+(?:\.\d+)?\s*(?:years?|yrs?)?\W*$/.test(say) ? {min:n,max:n} : null;
  }
  /** The one option that means the same numbers. It never claims more than was answered. */
  function sameRange(options, wants) {
    const spans = options.map(rangeOf);
    if (spans.filter(span => span && span.min !== span.max).length < 2) return -1;
    for (const wanted of wants.map(rangeOf).filter(Boolean)) {
      const near = (a, b) => a === b || Math.abs(a - b) <= (a < 100 ? 1 : 0);
      const hits = spans.flatMap((span,i) => span && (wanted.min === wanted.max ? wanted.min >= span.min && wanted.min <= span.max : near(span.min,wanted.min) && near(span.max,wanted.max)) ? [i] : []);
      if (hits.length === 1) return hits[0];
    }
    return -1;
  }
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
    return sameRange(options,wants);
  }
  function openOptions(el) {
    const id = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
    const list = id && (el.getRootNode().getElementById?.(id) || doc.getElementById(id));
    const scope = list || doc;
    const shown = rows => [...rows].filter(option => option.getClientRects().length && option.getAttribute('aria-disabled') !== 'true' && !option.closest('[data-automation-id=selectedItemList],[data-automation-id=selectedItem]'));
    // Lever's location list has no roles, only class names.
    if (el.matches('.location-input')) return shown(el.parentElement.querySelectorAll('.dropdown-location'));
    if (el.matches(SEARCH)) return shown(doc.querySelectorAll('[data-automation-id=promptOption]'));
    const rows = shown(scope.querySelectorAll('[role=option]'));
    return rows.length || el.nodeName !== 'BUTTON' ? rows : shown(scope.querySelectorAll('[role=listbox] li'));
  }
  const optionText = option => tidy(option.getAttribute('data-automation-label')) || tidy(option.textContent);
  async function until(test, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end && !stopped) {
      const value = test();
      if (value) return value;
      await wait(90);
    }
    return null;
  }
  const keys = (el, key, more = {}) => {
    for (const name of ['keydown','keyup']) el.dispatchEvent(new KeyboardEvent(name,{key,...more,bubbles:true,cancelable:true,composed:true}));
  };
  const ENTER_KEY = {code:'Enter',keyCode:13,which:13};
  /** Some lists handle a press only on the text inside the row. */
  function innermost(option) {
    let target = option;
    while (target.childElementCount === 1 && tidy(target.firstElementChild.textContent) === tidy(option.textContent)) target = target.firstElementChild;
    return target;
  }
  /** Long lists draw only the rows in view. Looks through the rest of one. */
  async function further(el, find) {
    let list = openOptions(el)[0];
    while (list && list.scrollHeight <= list.clientHeight + 4) list = up(list);
    if (!list || list.contains(el) || list === doc.body || list === doc.documentElement) return null;
    const seen = new Set();
    for (let step = 0, idle = 0; step < 80 && idle < 3 && !stopped && list.scrollTop + list.clientHeight < list.scrollHeight - 2; step++) {
      const before = seen.size;
      openOptions(el).forEach(option => seen.add(optionText(option)));
      idle = seen.size > before ? 0 : idle + 1;
      list.scrollTop += Math.max(60,list.clientHeight - 40);
      await wait(90);
      const hit = find();
      if (hit) return hit;
    }
    return null;
  }
  async function choose(entry, wants) {
    const {el} = entry;
    const find = () => {
      const options = openOptions(el);
      return options[match(options.map(optionText),wants)];
    };
    const fits = () => entry.search && match(tagsOf(el).map(optionTextOfTag),wants) >= 0;
    if (fits()) return true;
    open(entry);
    let hit;
    if (entry.kind === 'pick') {
      // The list is drawn a moment after the press. Some pages miss the first one.
      const drawn = () => el.getAttribute('aria-expanded') === 'true' || [...doc.querySelectorAll('[role=listbox]:not([data-automation-id=selectedItemList])')].some(list => list.getClientRects().length);
      if (!await until(() => openOptions(el).length,1300) && !stopped && !drawn()) press(el);
      hit = await until(find,openOptions(el).length ? 500 : 2200) || !stopped && await further(el,find);
    } else hit = await until(find,700);
    if (!hit && entry.kind === 'combo') {
      for (const wanted of wants.slice(0,5)) {
        if (stopped) break;
        write(el,wanted);
        // Some lists look things up on key release rather than on input, others on Enter.
        if (entry.search) keys(el,'Enter',ENTER_KEY);
        else keys(el,wanted.slice(-1));
        // A search with one result may pick it by itself.
        hit = await until(() => fits() ? el : find(),2800);
        if (hit) break;
      }
    }
    if (hit && hit !== el && !stopped) {
      const text = tidy(hit.textContent), before = entry.kind === 'pick' ? tidy(el.textContent) : '';
      press(innermost(hit));
      await wait(160);
      if (!entry.search) {
        if (entry.kind === 'pick') await until(() => !el.isConnected || tidy(el.textContent) !== before,700);
        return true;
      }
      // Some lists open a second list under the first choice. One entry there is no question.
      const settled = () => tagsOf(el).length > 0;
      await until(settled,700);
      const inner = settled() ? [] : openOptions(el).filter(option => tidy(option.textContent) !== text);
      const deep = inner.length === 1 ? 0 : match(inner.map(optionText),wants);
      if (deep >= 0) {
        press(innermost(inner[deep]));
        await until(settled,700);
      } else if (inner.length) deeper.set(el,inner.map(optionText));
      await shut(entry,settled());
      return settled();
    }
    await shut(entry,hit === el);
    return hit === el;
  }
  const optionTextOfTag = tag => tidy(tag.querySelector('[data-automation-id=promptOption]')?.getAttribute('data-automation-label')) || tidy(tag.textContent).replace(/^×\s*/,'');
  /** Takes out what a search box holds, so that something else can be picked. */
  async function untag(el) {
    for (let turn = 0; turn < 12 && !stopped; turn++) {
      const tags = tagsOf(el), drop = tags[0]?.querySelector('[data-automation-id=DELETE_charm]');
      if (!drop) return !tags.length;
      press(drop);
      await until(() => tagsOf(el).length < tags.length,900);
    }
    return !tagsOf(el).length;
  }
  function open(entry) {
    entry.el.scrollIntoView({block:'center'});
    enter(entry.el);
    press(entry.kind === 'combo' && !entry.search ? entry.el.closest('[class*="control"]') || entry.el : entry.el);
  }
  /** Closes a list again. A search box that found nothing is emptied, or its words look like an answer. */
  async function shut(entry, picked = false) {
    const {el} = entry;
    if (entry.kind === 'combo' && !picked && el.value) write(el,'');
    keys(el,'Escape');
    if (entry.kind === 'pick' && !picked) {
      if (doc.activeElement !== el && doc.activeElement?.closest('[role=listbox]')) keys(doc.activeElement,'Escape');
      if (!await until(() => !openOptions(el).length,400) && !stopped && el.isConnected) press(el);
    }
    // Workday's search lists close on a press somewhere else, not on Escape.
    if (entry.search) press(doc.body);
    leave(el);
  }
  const deeper = new WeakMap();
  /** What a closed list offers, so AutoApply can put the question to the applicant. */
  async function choices(entry) {
    if (!['combo','pick'].includes(entry.kind)) return entry.options || [];
    if (deeper.has(entry.el)) return deeper.get(entry.el).slice(0,60);
    open(entry);
    if (entry.search) keys(entry.el,'Enter',ENTER_KEY);
    await until(() => openOptions(entry.el).length,entry.kind === 'pick' || entry.search ? 2200 : 1500);
    // The first rows may be there before the rest.
    await wait(120);
    const list = openOptions(entry.el).map(optionText).filter(text => text && !/^(?:select one|select\.*|choose (?!not\b).*|no (?:options|items|results).*)$/i.test(text));
    await shut(entry);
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
  // What the applicant typed or chose here wins over anything saved. Kept by name too, for forms that draw a field again.
  const typed = new WeakSet(), typedCodes = new Set();
  // A press by AutoApply makes the browser send its own change event. That is not the applicant.
  let acting = false;
  function click(el) {
    acting = true;
    try {
      if (/^(?:BUTTON|A|INPUT)$/.test(el.nodeName)) el.click();
      else press(el);
    } finally { acting = false; }
  }
  const touch = event => {
    const el = event.composedPath()[0];
    if (acting || !event.isTrusted || !el?.matches?.(CONTROL)) return;
    typed.add(el);
    if (codeOf(el)) typedCodes.add(codeOf(el));
  };
  for (const name of ['input','change']) doc.addEventListener(name,touch,true);
  const touched = entry => typed.has(entry.el) || !!entry.items?.some(el => typed.has(el)) || !!codeOf(entry.el) && typedCodes.has(codeOf(entry.el));
  /** Some sites read the résumé and guess names and addresses from it. The saved details win over a guess.
      Past jobs and schools are compared entry by entry, in fillPast. */
  function differs(entry, answer) {
    const wanted = tidy(answer?.value);
    if (entry.kind !== 'text' || entry.part || entry.parts || ['date','month','number'].includes(entry.type) || !wanted || touched(entry)) return false;
    const now = tidy(entry.el.value);
    if (!now) return false;
    if (wanted.includes('@')) return now.toLowerCase() !== wanted.toLowerCase();
    if (/^\+?[\d\s().-]{7,}$/.test(wanted)) {
      const [a,b] = [now,wanted].map(text => text.replace(/\D/g,''));
      return a.length < 7 || !(a.endsWith(b) || b.endsWith(a));
    }
    return plain(now) !== plain(wanted);
  }
  /** A phone number is written without its country code where the form has a field of its own for that. */
  function besideCode(entry, value) {
    if (entry.kind !== 'text' || !/^\+\d/.test(value)) return value;
    const code = fields().filter(other => other.el !== entry.el && /\b(?:country|phone|dial\w*)\b.*\bcode\b/i.test(other.label)).map(other => /\+\s?(\d{1,4})\b/.exec(read(other))?.[1]).find(Boolean);
    return code && value.slice(1).startsWith(code) ? value.slice(1 + code.length).replace(/^[\s().-]+/,match => match.includes('(') ? '(' : '') : value;
  }
  /** Month, day and year boxes take one number each, key by key. */
  async function fillDate(entry, value) {
    const values = dated(value);
    if (entry.parts.some((el,i) => el && !values[i])) return false;
    for (const [i,el] of entry.parts.entries()) {
      if (!el || stopped || Number(DIGITS(el)) === Number(values[i])) continue;
      enter(el);
      await keyIn(el,String(Number(values[i])));
      // A box that wants its number in one go.
      if (Number(DIGITS(el)) !== Number(values[i])) write(el,values[i]);
      leave(el);
      await wait(30);
    }
    return entry.parts.every(el => !el || !!DIGITS(el));
  }
  async function fill(entry, answer) {
    if (stopped) return false;
    if (entry.kind === 'combo' || entry.kind === 'pick') {
      if (!answer.all) return choose(entry,answer.wants);
      let picked = 0;
      for (const wanted of answer.wants) if (!stopped && await choose(entry,[wanted])) picked++;
      return picked > 0;
    }
    if (entry.parts) return fillDate(entry,answer.value);
    if (entry.kind === 'list' && answer.all) {
      for (const wanted of answer.wants) {
        const at = match(entry.options,[wanted]);
        if (at >= 0 && !entry.items[at].checked) click(entry.items[at]);
      }
      return entry.items.some(el => el.checked);
    }
    if (entry.kind === 'agree') {
      if (!entry.el.checked) click(entry.el);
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
      } else click(entry.items[at]);
      return true;
    }
    enter(entry.el);
    const typedIn = entry.kind === 'text' && ['','text','tel'].includes(entry.type) && DATED.test(entry.placeholder);
    if (typedIn) await keyIn(entry.el,answer.value);
    else write(entry.el,besideCode(entry,answer.value));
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
  const owners = new WeakMap(), ownersById = new Map();
  const handled = new WeakSet(), handledIds = new Set();
  const filed = new Set();
  const cellsOf = row => Object.values(row || {});
  const idOf = row => cellsOf(row).length ? seatOf(cellsOf(row)[0])?.id || '' : '';
  const ownerOf = row => ownersById.get(idOf(row)) || cellsOf(row).map(entry => owners.get(entry.el)).find(Boolean) || '';
  function claim(row, name) {
    cellsOf(row).forEach(entry => owners.set(entry.el,name));
    if (idOf(row)) ownersById.set(idOf(row),name);
  }
  const isHandled = row => handledIds.has(idOf(row)) || cellsOf(row).some(entry => handled.has(entry.el));
  function settle(row, on = true) {
    cellsOf(row).forEach(entry => on ? handled.add(entry.el) : handled.delete(entry.el));
    if (idOf(row)) handledIds[on ? 'add' : 'delete'](idOf(row));
  }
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
  // Workday numbers its entries and names each part of one in its code, whatever language the page is in.
  const CODED = {
    work:{jobtitle:'title',title:'title',companyname:'firm',company:'firm',location:'place',currentlyworkhere:'now',startdate:'from',enddate:'to',roledescription:'text',description:'text'},
    school:{school:'school',schoolname:'school',schoolitem:'school',degree:'degree',fieldofstudy:'field','field-of-study':'field',gradeaverage:'grade',gpa:'grade',firstyearattended:'from',startdate:'from',lastyearattended:'to',enddate:'to'}
  };
  const kindOf = name => /^work/i.test(name) ? 'work' : 'school';
  /** Which numbered entry a field belongs to by the form's own code, and as what. */
  function seatOf(entry) {
    const own = /^(workExperience|education)-([\w]+)--(\w+)$/.exec(codeOf(entry.el));
    if (own) return {type:kindOf(own[1]),id:`${own[1]}-${own[2]}`,name:own[3].toLowerCase()};
    const box = entry.el.closest('[data-automation-id^="workExperience-"],[data-automation-id^="education-"]');
    if (box) {
      const name = entry.el.closest('[data-automation-id^=formField-]')?.getAttribute('data-automation-id').slice(10) || entry.el.getAttribute('data-automation-id') || '';
      return {type:kindOf(box.getAttribute('data-automation-id')),id:box.getAttribute('data-automation-id'),name:name.toLowerCase()};
    }
    // "Work Experience 2" stands over the entry, and nothing in its fields says so.
    const panel = entry.el.closest('[role=group][aria-labelledby$="-panel"]'), head = panel && plain(byIds(panel,'aria-labelledby') || panel.getAttribute('aria-labelledby').replace(/-/g,' '));
    if (!head || !/\d/.test(head)) return null;
    const type = WORK.test(head) ? 'work' : STUDY.test(head) ? 'school' : '';
    return type ? {type,id:head,name:''} : null;
  }
  const holderOf = els => {
    let node = els[0];
    while (node && !els.every(el => holds(node,el))) node = up(node);
    return node;
  };
  /** The entries of one kind that are open on the page, and the part of the page that holds them. */
  function rowsOf(list, type) {
    const own = list.map(entry => ({entry,at:seatOf(entry)})).filter(({at}) => at?.type === type);
    if (own.length) {
      const byId = new Map();
      for (const {entry,at} of own) {
        if (!byId.has(at.id)) byId.set(at.id,{});
        const row = byId.get(at.id);
        let role = CODED[type][at.name] || roleOf(entry,type) || `x ${bare(entry.base ?? entry.label)}`;
        while (row[role]) role += ' again';
        row[role] = entry;
      }
      const first = own[0].entry.el, section = first.closest('[role=group][aria-labelledby$="-section"],[data-automation-id$="Section"]');
      return {root:section || holderOf(own.map(({entry}) => entry.el)),rows:[...byId.values()]};
    }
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
  /** "Company" becomes "Company (Analyst, Example Bank)" or "Company (job 2)", so no answer lands in the wrong entry. */
  function named(found) {
    const list = found.some(entry => seatOf(entry) || ['firm','school'].includes(roleOf(entry,'work')) || roleOf(entry,'school') === 'school') ? sorted(found) : [];
    for (const type of list.length ? ['work','school'] : []) rowsOf(list,type).rows.forEach((row,i) => {
      const cells = Object.values(row), name = ownerOf(row) || `${type === 'work' ? 'job' : 'school'} ${i + 1}`;
      for (const entry of cells) Object.assign(entry,{part:type,row:i + 1,base:entry.label,label:`${entry.label.replace(/\s*[*✱]\s*$/,'').slice(0,500)} (${name})`});
    });
    return found;
  }
  /** How surely a text speaks of this job or school. Its employer or title has to be in there. */
  function likeness(type, text, item) {
    const hits = keysOf(type,item).filter(key => plain(key).length > 1 && ` ${text} `.includes(` ${plain(key)} `)).length;
    return hits ? hits * 2 + (item.from && text.includes(item.from.slice(0,4)) ? 1 : 0) : 0;
  }
  const SHORT = /\b(?:inc|ltd|limited|llc|corp|corporation|co|company|the|of|university|college|school|institute)\b/g;
  const core = text => plain(text).replace(SHORT,' ').replace(/\s+/g,' ').trim() || plain(text);
  const CAMPUS = /\b(?:universit\w*|college|coll[eè]ge|institut\w*|school|academy|polytechnic|hochschule|universidad\w*)(?!\p{L})/iu;
  /** Do two names mean the same employer, title or school? "Example Bank" and "Example Bank of Canada" do. */
  const akin = (a, b) => {
    const [x,y] = [core(a),core(b)];
    return !!x && !!y && (x === y || Math.min(x.length,y.length) > 3 && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)));
  };
  /** Month and year of one side of an entry on the form. */
  function sideOf(row, side) {
    const whole = row[side] && dated(read(row[side])), month = row[`${side}Month`] && read(row[`${side}Month`]), year = row[`${side}Year`] && DIGITS({value:read(row[`${side}Year`])});
    const at = month ? MONTHS.findIndex(name => name.toLowerCase().startsWith(month.toLowerCase().slice(0,3))) + 1 || Number(month) || 0 : 0;
    return {month:Number(whole?.[0]) || at,year:whole?.[2] || year || ''};
  }
  /** How well an entry on the form and a saved one go together. Dates tell two jobs with one title apart. */
  function fitness(type, row, item) {
    const [firm,title] = type === 'work' ? [[row.firm,item.company,3],[row.title,item.title,2]] : [[row.school,item.school,3],[row.degree,item.degree,1]];
    let names = 0, against = 0;
    for (const [entry,own,points] of [firm,title]) {
      const now = entry ? read(entry) : '';
      if (!now || !own) continue;
      if (akin(now,own) || entry === row.degree && match([now],item.levels || []) >= 0) names += points;
      else against++;
    }
    // A name in the wrong box still says which one it is.
    const said = likeness(type,plain(cellsOf(row).filter(entry => entry.done && holders.includes(entry.kind)).map(read).join(' ')),item);
    if (!names) names = said ? 2 : 0;
    const time = side => {
      const now = sideOf(row,side), [month,,year] = dated(item[side] || '');
      if (!now.year || !year) return 0;
      if (now.year !== year) return -1.5;
      return !now.month || !month ? 1.5 : now.month === Number(month) ? 3 : -1;
    };
    const [from,to] = [time('from'),time('to')];
    // Another employer is another job, even with the same title, and another school another study.
    // Only when the dates fit was its name read wrongly.
    const shown = firm[0] ? read(firm[0]) : '';
    if (shown && firm[1] && said < 4 && !akin(shown,firm[1]) && from + to * .7 <= 0 && (type === 'work' || CAMPUS.test(shown))) return 0;
    const now = row.now?.kind === 'agree' && item.current != null && row.now.done === !!item.current ? .5 : 0;
    // Without a name in common, only the exact time will do.
    if (!names && !(from === 3 || from > 0 && to > 0)) return 0;
    return Math.max(0,names + from + to * .7 + now - against * .4);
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
  /** Is what this field of a past job says something else than the applicant's own work history? */
  function wrong(entry, role, answer, sure) {
    const now = read(entry);
    if (!now || touched(entry)) return false;
    if (/^(?:from|to)/.test(role)) {
      if (entry.parts || ['month','date','year'].includes(entry.type)) {
        const [a,b] = [dated(now),dated(answer.value)];
        return a[2] !== b[2] || !!a[0] && !!b[0] && Number(a[0]) !== Number(b[0]);
      }
      return match([now],answer.wants) < 0 && plain(now) !== plain(answer.value);
    }
    if (role === 'title' || role === 'firm' || role === 'school') return entry.kind === 'text' && !answer.wants.some(want => plain(want) === plain(now)) && (sure || !akin(now,answer.value));
    if (role === 'degree') return ['pick','select','combo'].includes(entry.kind) ? match([now],answer.wants) < 0 : plain(now) !== plain(answer.value) && sure;
    return false;
  }
  /** Fills one entry. cell(role) looks the field up again, because forms redraw while they are filled.
      told: answers the applicant gave for exactly this entry. anew: it held another job, so everything is replaced. */
  async function fillEntry(cell, item, type, {told = () => null, sure = true, anew = false} = {}) {
    const main = type === 'work' ? ['title','firm'] : ['school','degree','field'];
    for (const role of [...main,'place','now','from','fromMonth','fromYear','to','toMonth','toYear','text']) {
      for (let turn = 0; turn < 2 && !stopped; turn++) {
        const entry = cell(role);
        const given = entry && told(role), own = entry && !entry.el.disabled ? valueOf(type,item,role,entry) : null;
        const answer = given ? {...given,wants:[...new Set([...given.wants,...(own?.wants || [])])]} : own;
        if (!answer) {
          // What the job before it said here does not belong to this one.
          if (anew && entry?.done && ['text','textarea'].includes(entry.kind) && !entry.parts && !touched(entry)) {
            enter(entry.el);
            write(entry.el,'');
            leave(entry.el);
          }
          break;
        }
        if (role === 'now' && entry.kind === 'agree') {
          // The end date comes or goes with this box.
          if (entry.el.checked !== !!item.current && !touched(entry)) {
            click(entry.el);
            await wait(180);
          }
          break;
        }
        if (entry.done && (touched(entry) || !anew && !wrong(entry,role,answer,sure || !!given) || plain(read(entry)) === plain(answer.value))) break;
        const long = entry.max > 0 && ['text','textarea'].includes(entry.kind) && answer.value.length > entry.max;
        if (long && entry.kind === 'text') break;
        try {
          if (entry.search && entry.done && !await untag(entry.el)) break;
          await fill(entry,long ? {...answer,value:answer.value.slice(0,entry.max).replace(/\s+\S*$/,'')} : answer);
        } catch { /* Asked for later when it is required. */ }
        await wait(role === 'now' ? 180 : 50);
        // Some forms take what was there before back out of their memory. Then it is given once more.
        const now = cell(role);
        if (!now || now.done && !wrong(now,role,answer,true)) break;
        if (['pick','combo','select'].includes(now.kind)) break;
      }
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
  /** Puts the applicant's jobs and schools into the form, each into an entry of its own. Entries the site
      filled in from the résumé, or that hold the wrong job, are put right. Returns how many are in it.
      help(entries) finds answers saved for exactly one entry. patient: the applicant is here and can add
      what is missing, so an entry stays even when something in it is open. */
  async function fillPast(history, help, {patient = false} = {}) {
    past = history;
    const sure = history.checked !== false;
    let count = 0;
    for (const type of ['work','school']) {
      const items = partOf(type);
      const used = new Set();
      const key = item => [type,...keysOf(type,item),item.from].join('|');
      const area = () => ledgers().find(part => part.type === type);
      // A country that is chosen beforehand does not make an entry a filled one.
      const speaks = row => Object.entries(row).some(([role,entry]) => !/^(?:x |now|place)/.test(role) && entry.done && holders.includes(entry.kind) && read(entry));
      const gaps = row => cellsOf(row).filter(entry => entry.required && !entry.done && !entry.el.disabled);
      // What this form insists on, learned from the entries it shows.
      const musts = new Map();
      const learn = row => Object.entries(row).forEach(([role,entry]) => { if (entry.required) musts.set(role,entry); });
      const fits = i => patient || [...musts].every(([role,entry]) => role === 'now' || role.startsWith('to') && items[i].current || valueOf(type,items[i],role,entry));
      const rest = () => items.map((item,i) => i).filter(i => !used.has(i) && !filed.has(key(items[i])));
      /** Which saved entry each one on the form speaks of. All are looked at together, so no two get the same. */
      const plan = rows => {
        const pairs = rows.flatMap((row,r) => items.map((item,i) => ({r,i,points:ownerOf(row) && ownerOf(row) === nameOf(type,item) ? 99 : fitness(type,row,item)}))).filter(({points}) => points > 0);
        const map = new Map(), taken = new Set();
        for (const {r,i} of pairs.sort((a,b) => b.points - a.points || a.r - b.r || a.i - b.i)) if (!map.has(r) && !taken.has(i)) {
          map.set(r,i);
          taken.add(i);
        }
        return map;
      };
      /** An entry that only repeats a job another entry already holds. */
      const repeats = (row, at, map) => [...new Set([...used,...[...map].filter(([r]) => r !== at).map(([,i]) => i)])].some(i => {
        const item = items[i], pairs = (type === 'work' ? [[row.firm,item.company],[row.title,item.title]] : [[row.school,item.school],[row.degree,item.degree]]).filter(([entry]) => entry && read(entry));
        if (!pairs.length || !pairs.every(([entry,own]) => akin(read(entry),own) || entry === row.degree && match([read(entry)],item.levels || []) >= 0)) return false;
        const from = sideOf(row,'from'), to = sideOf(row,'to'), [month,,year] = dated(item.from || '');
        return !from.year && !to.year || from.year === year && (!from.month || !month || from.month === Number(month));
      });
      /** The next entry to look at. The ones that say something go first, so none is filled in twice. */
      const upcoming = part => {
        const rows = part?.rows || [], fresh = rows.map((row,i) => i).filter(i => !isHandled(rows[i]));
        return fresh.find(i => speaks(rows[i])) ?? fresh[0] ?? -1;
      };
      // Entries from an earlier round count as unread again. They keep their own job.
      if (items.length) area()?.rows.forEach(row => { if (speaks(row)) settle(row,false); });
      const loose = [];
      let kept = 0, chosen = -1, last = false;
      for (let turn = 0; items.length && turn < 80 && !stopped; turn++) {
        const now = await until(area,turn ? 1500 : 100);
        if (!now) break;
        const at = upcoming(now);
        if (at >= 0) {
          const row = now.rows[at], id = idOf(row), map = plan(now.rows);
          const own = () => {
            const {rows} = rowsOf(sorted(fields()),type);
            return (id ? rows.find(other => idOf(other) === id) : rows[at]) || {};
          };
          const ours = chosen >= 0 && !speaks(row);
          learn(row);
          let hit = ours ? chosen : map.get(at) ?? -1, anew = false;
          if (used.has(hit)) hit = -1;
          if (hit < 0 && !ours) {
            const reserved = new Set([...map].filter(([r]) => r !== at && !isHandled(now.rows[r])).map(([,i]) => i)), free = rest().filter(i => !reserved.has(i));
            if (!speaks(row)) hit = free[0] ?? -1;
            else if (free.length && !cellsOf(row).some(touched) && repeats(row,at,map)) [hit,anew] = [free[0],true];
          }
          // An entry of our own is worth adding only when nothing in it has to be asked for.
          if (ours && !last && !fits(hit)) {
            hit = rest().find(fits) ?? (kept ? -1 : hit);
            last = hit >= 0 && !fits(hit);
          }
          chosen = -1;
          if (hit < 0 && ours) {
            await dropEntry(row);
            break;
          }
          if (hit >= 0) {
            used.add(hit);
            const name = nameOf(type,items[hit]), asked = new Set();
            claim(row,name);
            /** Answers saved for exactly this entry, by the part of it they belong to. */
            const recall = async () => {
              const roles = new Map(Object.entries(own()).map(([role,entry]) => [entry.el,role])), entries = help && !stopped ? scan().filter(entry => roles.has(entry.el) && !asked.has(roles.get(entry.el))) : [];
              if (!entries.length) return {};
              const names = entries.map(entry => roles.get(entry.el));
              names.forEach(role => asked.add(role));
              return Object.fromEntries((await help(entries) || []).filter(({i}) => names[i]).map(({i,...answer}) => [names[i],answer]));
            };
            const told = await recall();
            await fillEntry(role => {
              const cells = own();
              claim(cells,name);
              return cells[role];
            },items[hit],type,{told:role => told[role],sure,anew});
            claim(own(),name);
            // Something that only came up now, such as an end date.
            if (!stopped && gaps(own()).length) for (const [role,answer] of Object.entries(await recall())) {
              const entry = own()[role];
              if (entry && !entry.done && !stopped) await fill(entry,answer).catch(() => {});
            }
            if (stopped) break;
            if (ours && !last && !patient && gaps(own()).length && await dropEntry(own())) {
              loose.push(hit);
              continue;
            }
            const saved = gaps(own()).length ? null : await keepEntry(own(),area()?.add);
            if (saved === false && ours && kept && await dropEntry(own())) continue;
            kept++;
            if (saved) {
              filed.add(key(items[hit]));
              await wait(200);
              continue;
            }
          }
          settle(row);
          settle(own());
          continue;
        }
        const shown = now.add ? now.text() : '';
        items.forEach((item,i) => {
          if (used.has(i) || !filed.has(key(item)) && !(shown && likeness(type,shown,item) >= keysOf(type,item).length * 2)) return;
          used.add(i);
          kept++;
        });
        if (!now.add || last) break;
        chosen = rest().find(fits) ?? -1;
        if (chosen < 0 && !kept) {
          // Nothing can go in as it is. Add the newest one and let AutoApply ask for the rest.
          last = true;
          chosen = [...loose,...rest()].sort((a,b) => a - b)[0] ?? -1;
        }
        if (chosen < 0) break;
        now.add.scrollIntoView({block:'center'});
        click(now.add);
        if (!await until(() => upcoming(area()) >= 0,4000)) break;
        await wait(200);
      }
      count += kept;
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
    if (entries.some(entry => entry.required && !entry.done && !(entry.kind === 'file' && notes.get(entry.key) === 'done'))) return 'missing';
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
      section.small{padding:8px 12px}.small header{margin:0}.small div{display:none}
      header{display:flex;align-items:center;color:#0b7c98;font-weight:700;margin-bottom:6px}header span{flex:1}
      p{margin:4px 0 10px}small{color:#5c5a55}ul{list-style:none;margin:6px 0 12px;padding:0;max-height:220px;overflow:auto;border-top:1px solid #ebeae6}
      button,a{border:0;background:none;color:inherit;font-size:13px;cursor:pointer}li button{width:100%;text-align:left;border-bottom:1px solid #ebeae6;padding:8px 2px}
      .row{display:flex;gap:8px;flex-wrap:wrap}.b{border:1px solid #cfd2dc;border-radius:9px;padding:8px 12px;font-size:13.5px;font-weight:550;text-decoration:none}
      .b.p{background:#0b7c98;border-color:#0b7c98;color:#fff}.x{font-size:20px;line-height:1;color:#5c5a55;padding:2px 4px}
      .bar{height:6px;border-radius:9px;background:#e3e7ea;overflow:hidden;margin:6px 0 12px}.bar i{display:block;height:100%;background:#0b7c98;transition:width .2s}
      li button:hover{color:#0b7c98}:focus-visible{outline:2px solid #0b7c98;outline-offset:2px}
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
    const open = now.filter(entry => !entry.done && !(entry.kind === 'file' && notes.get(entry.key) === 'done'));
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
        notes.get(entry.key) === 'yours' ? node('small',{},' · only you should answer this') : '')))) : null,
      rest ? node('p',{},node('small',{},`${rest} optional ${rest === 1 ? 'field is' : 'fields are'} blank.`)) : null,
      secret ? node('p',{},node('small',{},reply?.secret === 'none' ? 'This page asks for a password. Save one under Personal info to have it filled in next time.' : 'This page asks for a password. Type the one you use here.')) : null,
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
      if (account) return show(node('p',{},'Account step done. Did the employer email a code or link? Use it, then continue here.'),row(button('Continue',run,true)));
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
  const problem = ({message}) => message === 'popup' ? 'Your browser blocked the AutoApply window. Press Continue to open it.' :
    message === 'closed' ? 'The AutoApply window closed before your details arrived.' :
    `${message === 'blocked' ? 'This site blocks the connection to AutoApply.' : 'AutoApply could not read this page.'} Copy your details from the job in AutoApply instead.`;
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
      const reply = await ask({type:'form',page:page(),history:sections,passwords:secret.length > 2 ? 0 : secret.length,fields:empty.map(outline)});
      if (reply.type !== 'answers') return show(node('p',{},reply.note || 'Nothing was filled.'),row(button('Try again',run,true)));
      await until(() => doc.hasFocus(),1200);
      notes = new Map((reply.left || []).map(item => [empty[item.i]?.key,item.why]));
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
            notes.set(entry.key,'done');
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
        const entry = again(old);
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
  if (kit) return {scan,again,read,outline,touched,fill,ledgers,fillPast,expectPast:history => { past = history; },differs,attach,choices,match,passwords,codeBoxes,control,onward,obstacle,challenge,visible,finder,words,labelOf,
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
