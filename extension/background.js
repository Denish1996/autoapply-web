// Carries messages between an employer's page and AutoApply in the same browser. Autopilot's forms
// are opened by the website and need it open. The side panel also works without it: then a hidden
// page of the website, which has no network access, answers from this browser's storage.
// It keeps the list of open applications for this browser session only and stores no personal details.
importScripts('codes.js');

const SITE = 'https://denish1996.github.io/autoapply-web/';
const EVERYWHERE = {origins:['https://*/*']};
const GMAIL = {origins:['https://mail.google.com/*']};
const version = chrome.runtime.getManifest().version;
const pause = ms => new Promise(done => setTimeout(done,ms));

let chain = Promise.resolve();
/** Reads and changes the open applications, one at a time. Keyed by browser tab. */
function runs(change) {
  const next = chain.then(async () => {
    const {runs:all = {}} = await chrome.storage.session.get('runs');
    const value = await change(all);
    await chrome.storage.session.set({runs:all});
    return value;
  });
  chain = next.catch(() => {});
  return next;
}
const recordOf = tabId => runs(all => all[tabId]);
const settings = async () => ({gmail:false,panel:'open',alone:true,width:344,...(await chrome.storage.local.get(['gmail','panel','alone','width']))});
/** Small facts about a tab for this browser session, such as a panel that was put away. */
async function tabNotes(change) {
  const {tabs = {}} = await chrome.storage.session.get('tabs');
  const value = change?.(tabs);
  if (change) await chrome.storage.session.set({tabs});
  return change ? value : tabs;
}
async function allowed(url) {
  try { return new URL(url).protocol === 'https:' && await chrome.permissions.contains({origins:[`${new URL(url).origin}/*`]}); }
  catch { return false; }
}
async function info() {
  const {origins = []} = await chrome.permissions.getAll();
  const {gmail} = await settings();
  return {version,origins,gmail:gmail && await chrome.permissions.contains(GMAIL)};
}
const siteTabs = async () => (await chrome.tabs.query({url:`${SITE}*`})).map(tab => tab.id);
async function announce() {
  const now = await info();
  for (const id of await siteTabs()) chrome.tabs.sendMessage(id,{type:'info',info:now}).catch(() => {});
}
// ---- AutoApply without its website ----
let line = null;
let opening = null;
let idle;
let connected = () => {};
const replies = new Map();
chrome.runtime.onConnect.addListener(port => {
  // Only the extension's own hidden page counts. The same address framed by a page in a tab does not.
  if (port.name !== 'copilot' || port.sender?.id !== chrome.runtime.id || port.sender.tab || !port.sender.url?.startsWith(`${SITE}copilot.html`)) return port.disconnect();
  line = port;
  port.onMessage.addListener(({id,reply}) => {
    replies.get(id)?.(reply);
    replies.delete(id);
  });
  port.onDisconnect.addListener(() => { if (line === port) line = null; });
  connected();
});
/** Opens the hidden page, once for everyone who asks. */
function openLine() {
  opening ||= (async () => {
    if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument().catch(() => {});
    const ready = new Promise(done => { connected = done; });
    await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['IFRAME_SCRIPTING'],justification:'Reads the details the applicant saved with the AutoApply website in this browser, while a form is being filled in.'});
    await Promise.race([ready,pause(15000)]);
  })().finally(() => { opening = null; });
  return opening;
}
async function askLine(message) {
  if (!line) await openLine().catch(() => {});
  if (!line) return {away:true};
  clearTimeout(idle);
  idle = setTimeout(() => { chrome.offscreen.closeDocument().catch(() => {}); },90000);
  const id = crypto.randomUUID();
  return new Promise(done => {
    const timer = setTimeout(() => {
      replies.delete(id);
      done({away:true});
    },25000);
    replies.set(id,reply => {
      clearTimeout(timer);
      done(reply || {away:true});
    });
    try { line.postMessage({id,message}); }
    catch { done({away:true}); }
  });
}
/** Asks for the side panel: the website when it is open, else the hidden page. */
async function askHere(message) {
  for (const id of await siteTabs()) {
    try {
      const reply = await chrome.tabs.sendMessage(id,{...message,type:'ask'});
      // An older copy of the website, or one that is still signing in, does not know the panel.
      if (reply && !reply.away && !reply.signedOut && reply.error !== 'failed') return reply;
    } catch { /* That tab is loading or closed. */ }
  }
  return askLine({...message,type:'ask'});
}
/** Asks the AutoApply website. It holds the answers, the limits and the applicant's choices. */
async function ask(record, message) {
  if (record.guided) return askHere({...message,run:record.run});
  const tabs = await siteTabs();
  let stopped = false;
  for (const id of [record.site,...tabs.filter(id => id !== record.site)]) {
    if (!tabs.includes(id)) continue;
    try {
      const reply = await chrome.tabs.sendMessage(id,{...message,type:'ask',run:record.run});
      if (reply && !reply.away) return reply;
      stopped ||= reply?.stopped === true;
    } catch { /* That tab is loading or closed. Try the next one. */ }
  }
  return {away:true,stopped};
}
async function badge() {
  const held = await runs(all => Object.values(all).filter(record => record.parked).length);
  await chrome.action.setBadgeBackgroundColor({color:'#b42318'});
  await chrome.action.setBadgeText({text:held ? String(held) : ''});
}
async function close(tabId) {
  chrome.notifications.clear(`run:${tabId}`).catch(() => {});
  await chrome.tabs.remove(tabId).catch(() => {});
}
/** Forgets an application and closes its tab unless something may have been sent from it. */
async function drop(test) {
  const ended = await runs(all => {
    const list = Object.entries(all).filter(([id,record]) => test(record,Number(id)) && !record.memory.pressed && !record.memory.byHand);
    list.forEach(([id]) => delete all[id]);
    // A page the applicant opened stays open.
    return list.filter(([,record]) => !record.guided).map(([id]) => Number(id));
  });
  for (const id of ended) await close(id);
  if (ended.length) await badge();
  return ended.length;
}
async function show(tabId) {
  const tab = await chrome.tabs.update(tabId,{active:true});
  await chrome.windows.update(tab.windowId,{focused:true});
}

// ---- requests from the website ----
async function start({run, url}, tab) {
  if (![run?.person,run?.job,run?.attempt].every(value => typeof value === 'string' && value)) return {error:'failed'};
  if (!await allowed(url)) return {error:'elsewhere'};
  // The form is still open where an answer was missing. Carry on there.
  const open = await runs(all => Object.entries(all).find(([,record]) => record.waiting && record.run.person === run.person && record.run.job === run.job)?.[0]);
  if (open) {
    await runs(all => {
      if (!all[open]) return;
      Object.assign(all[open],{waiting:false,parked:null,site:tab.id,status:'Continuing…'});
      all[open].run.attempt = run.attempt;
    });
    await badge();
    if (await chrome.tabs.sendMessage(Number(open),{type:'resume'}).then(reply => reply?.ok,() => false)) return {ok:true};
  }
  await drop(record => record.run.person === run.person && record.run.job === run.job);
  // Keep AutoApply itself running while it works in the background.
  chrome.tabs.update(tab.id,{autoDiscardable:false}).catch(() => {});
  const text = value => String(value || '').slice(0,200);
  await runs(async all => {
    const made = await chrome.tabs.create({url,active:false,openerTabId:tab.id,index:tab.index + 1,windowId:tab.windowId});
    chrome.tabs.update(made.id,{autoDiscardable:false}).catch(() => {});
    all[made.id] = {site:tab.id,url,at:Date.now(),parked:null,status:'Opening the employer’s page…',memory:{},
      run:{person:run.person,job:run.job,attempt:run.attempt,title:text(run.title),company:text(run.company),email:text(run.email)}};
  });
  return {ok:true};
}
const fromSite = {
  info,
  start,
  stop:async ({attempt}) => ({stopped:await drop(record => record.run.attempt === attempt)}),
  show:async ({job}) => {
    const id = await runs(all => Number(Object.keys(all).find(key => all[key].run.job === job)));
    if (!id) return {error:'closed'};
    await show(id);
    return {ok:true};
  },
  again:async ({job}) => {
    const id = await runs(all => Number(Object.keys(all).find(key => all[key].run.job === job)));
    if (!id) return {error:'closed'};
    await chrome.tabs.sendMessage(id,{type:'again'}).catch(() => {});
    return {ok:true};
  },
  wait:async ({ms}) => {
    await pause(Math.min(20000,Number(ms) || 0));
    return {ok:true};
  }
};

// ---- requests from the employer's page ----
/** After these nothing is left to do on the page. */
const settled = new Set(['sent','duplicate']);
async function finish(tabId, record, {result}) {
  const reply = await ask(record,{what:'result',result});
  if (reply.away) return reply;
  // Beside the applicant nothing is closed or parked. The page is theirs.
  if (record.guided) {
    if (settled.has(result.state)) await runs(open => { if (open[tabId]) Object.assign(open[tabId],{done:true,status:'Sent'}); });
    return reply;
  }
  // These leave the tab open: the applicant may still need it, or a receipt may follow.
  if (['unsure','halted'].includes(result.state) && !reply.stale) {
    await runs(all => { if (all[tabId]) Object.assign(all[tabId],{parked:null,status:result.state === 'unsure' ? 'Check whether it was sent' : 'Stopped'}); });
    await badge();
    return reply;
  }
  // Keep the form open while the applicant answers, so nothing has to be filled in twice.
  if (result.state === 'missing' && !reply.stale) {
    const kept = await runs(all => {
      if (!all[tabId] || Object.values(all).filter(item => item.waiting).length >= 5) return false;
      Object.assign(all[tabId],{waiting:true,parked:'answer',status:'Waiting for your answer in AutoApply'});
      return true;
    });
    if (kept) {
      await badge();
      return {...reply,hold:true};
    }
  }
  await runs(all => { delete all[tabId]; });
  await badge();
  if (result.state === 'sent') await pause(2500);
  if (!(reply.stale && (record.memory.pressed || record.memory.byHand))) await close(tabId);
  return reply;
}
async function park(tabId, record, {why, text}) {
  const reply = await ask(record,{what:'result',result:{state:'parked',why,text}});
  if (reply.away || reply.stale) return reply;
  await runs(all => { if (all[tabId]) Object.assign(all[tabId],{parked:why,status:text}); });
  await badge();
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const window = tab && await chrome.windows.get(tab.windowId).catch(() => null);
  if (!(tab?.active && window?.focused)) {
    chrome.notifications.create(`run:${tabId}`,{type:'basic',iconUrl:'icons/icon-128.png',title:`${record.run.title} · ${record.run.company}`.slice(0,120),
      message:text,requireInteraction:false}).catch(() => {});
  }
  return reply;
}
/** Off unless the applicant switched it on. Looks at unread inbox subjects and previews only. */
async function code(record, {length, since, host}) {
  if (!(await info()).gmail) return {off:true};
  const wanted = {email:record.run.email,company:record.run.company,since:since - 60000,length,
    hosts:[host.split('.').slice(-2)[0],host.split('.')[0]].filter(name => !/^(?:jobs?|boards?|careers?|apply|www|job-boards)$/.test(name))};
  for (const account of [0,1,2,3]) {
    try {
      const response = await fetch(`https://mail.google.com/mail/u/${account}/feed/atom`,{credentials:'include',cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(8000)});
      if (!response.ok) continue;
      const xml = await response.text();
      if (!Codes.inboxOf(xml,wanted.email)) continue;
      return {code:Codes.find(xml,wanted)};
    } catch { /* Not signed in to that many accounts. */ }
  }
  return {off:true};
}
async function fromRunner(message, sender) {
  if (message.type === 'wait') {
    await pause(Math.min(20000,Number(message.ms) || 0));
    return true;
  }
  const tabId = sender.tab?.id;
  if (!tabId || sender.frameId !== 0) return null;
  const record = await recordOf(tabId);
  if (record?.done && message.type === 'hello') return {stale:true};
  const asked = {origin:sender.origin,url:sender.url};
  switch (message.type) {
    case 'fold':
      await tabNotes(tabs => { tabs[tabId] = {...tabs[tabId],fold:message.folded === true}; });
      return {ok:true};
    case 'width':
      if (Number.isInteger(message.width)) await chrome.storage.local.set({width:Math.min(900,Math.max(280,message.width))});
      return {ok:true};
    // The applicant pressed the employer's own Apply button. The form may open on another page of this tab.
    case 'intent':
      await tabNotes(tabs => { tabs[tabId] = {...tabs[tabId],asked:Date.now()}; });
      return {ok:true};
    case 'begin': return begin(tabId,record,message,asked);
    case 'leave':
      await runs(open => { if (open[tabId]?.guided) delete open[tabId]; });
      return {ok:true};
    case 'site': return openSite(message.tab);
    case 'options':
      await chrome.runtime.openOptionsPage();
      return {ok:true};
  }
  if (!record && message.type === 'ask' && ['look','have','report'].includes(message.body?.what)) return askHere({...message.body,...asked,version});
  const beside = async () => {
    const notes = (await tabNotes())[tabId] || {}, {alone,width} = await settings();
    return {fold:notes.fold === true,asked:Date.now() - (notes.asked || 0) < 15 * 60000,alone,width};
  };
  if (!record) return {stale:true,...(message.type === 'hello' ? await beside() : {})};
  switch (message.type) {
    case 'hello': return {url:record.url,title:record.run.title,company:record.run.company,memory:record.memory,waiting:record.waiting === true,guided:record.guided === true && !record.done,...await beside()};
    case 'keep':
      await runs(all => { if (all[tabId]) all[tabId].memory = message.memory; });
      return {ok:true};
    case 'status':
      await runs(all => { if (all[tabId]) Object.assign(all[tabId],{status:message.text,parked:null}); });
      if (record.parked) await badge();
      ask(record,{what:'status',text:message.text}).catch(() => {});
      return {ok:true};
    case 'ask': {
      // The origin comes from the browser, never from the page.
      const reply = await ask(record,{...message.body,...asked,version});
      if (reply.stale && record.guided) await runs(open => { delete open[tabId]; });
      else if (reply.stale) await drop((entry,id) => id === tabId);
      return reply;
    }
    case 'park': return park(tabId,record,message);
    case 'finish': return finish(tabId,record,message);
    case 'code': return code(record,{...message,host:new URL(sender.url).hostname});
    default: return null;
  }
}

// ---- the side panel ----
/** The applicant pressed Start or Autofill: this tab now belongs to one of their jobs. */
async function begin(tabId, record, message, asked) {
  if (record && !record.guided) return {busy:true};
  const reply = await askHere({what:'begin',page:message.page,...asked});
  if (!reply.run) return reply;
  await runs(open => {
    // The same job in another tab: this one takes over.
    for (const [id,other] of Object.entries(open)) if (other.guided && other.run.job === reply.run.job && Number(id) !== tabId) delete open[id];
    open[tabId] = {guided:true,site:null,url:asked.url,at:Date.now(),parked:null,status:'You are filling it in',memory:{going:true},run:{...reply.run,guided:true}};
  });
  await tabNotes(tabs => { delete tabs[tabId]?.asked; });
  return {ok:true};
}
async function openSite(tab) {
  const hash = /^[a-z]+$/.test(tab || '') ? `#${tab}` : '';
  const [id] = await siteTabs();
  if (id && !hash) await show(id);
  else if (id) {
    await chrome.tabs.update(id,{url:`${SITE}${hash}`});
    await show(id);
  } else await chrome.tabs.create({url:`${SITE}${hash}`});
  return {ok:true};
}
/** Puts the panel on a page. folded: as a small tab at the edge. */
async function openPanel(tabId, folded = false) {
  await chrome.scripting.executeScript({target:{tabId},args:[folded],func:folded => {
    globalThis.autoApplyGuide = true;
    globalThis.autoApplyFolded = folded;
  }});
  await inject(tabId);
}
/** A page of a hiring system that shows a job. guide.js found it. */
async function found(tabId, record) {
  if (record && !record.guided) return {ok:false};
  if (record?.done) await runs(open => { delete open[tabId]; });
  const {panel} = await settings();
  if (panel === 'off') return {ok:false};
  const notes = (await tabNotes())[tabId];
  await openPanel(tabId,notes?.fold ?? panel === 'tab');
  return {ok:true};
}

// ---- the popup ----
const fromPopup = {
  state:async () => ({...await info(),everywhere:await chrome.permissions.contains(EVERYWHERE),
    panel:(await settings()).panel,alone:(await settings()).alone,runs:await runs(all => Object.entries(all).filter(([,record]) => !record.done).map(([id,record]) => ({id:Number(id),title:record.run.title,company:record.run.company,status:record.status,parked:record.parked,guided:record.guided === true})))}),
  // The press on the toolbar button allows this one page, whichever site it is on.
  here:async () => {
    const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true});
    if (!tab?.id || !/^https:/.test(tab.url || '') || tab.url.startsWith(SITE)) return {error:'page'};
    const record = await recordOf(tab.id);
    if (record && !record.guided) return {error:'auto'};
    await tabNotes(tabs => { tabs[tab.id] = {...tabs[tab.id],fold:false}; });
    try { await openPanel(tab.id); } catch { return {error:'page'}; }
    return {ok:true};
  },
  panel:async ({value}) => { await chrome.storage.local.set({panel:['open','tab','off'].includes(value) ? value : 'open'}); },
  show:async ({id}) => { await show(id); },
  stop:async ({id}) => {
    const record = await recordOf(id);
    if (record) await ask(record,{what:'result',result:{state:'gone'}});
    await runs(all => { delete all[id]; });
    if (!record?.guided) await close(id);
    await badge();
  },
  gmail:async ({on}) => { await chrome.storage.local.set({gmail:on === true}); },
  alone:async ({on}) => { await chrome.storage.local.set({alone:on === true}); },
  changed:announce,
  open:() => openSite()
};

chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (sender.id !== chrome.runtime.id) return;
  let work;
  if (message.from === 'site' && sender.url?.startsWith(SITE) && sender.frameId === 0) work = fromSite[message.type]?.(message,sender.tab);
  else if (message.from === 'runner') work = fromRunner(message,sender);
  else if (message.from === 'guide' && sender.tab?.id && sender.frameId === 0) work = recordOf(sender.tab.id).then(record => found(sender.tab.id,record));
  else if (message.from === 'popup' && sender.url?.startsWith(chrome.runtime.getURL(''))) work = fromPopup[message.type]?.(message);
  if (!work) return;
  Promise.resolve(work).then(value => respond(value ?? {ok:true})).catch(() => respond({error:'failed'}));
  return true;
});

// ---- tabs ----
async function inject(tabId) {
  await chrome.scripting.executeScript({target:{tabId},files:['engine.js','panel.js','runner.js']});
}
chrome.tabs.onUpdated.addListener(async (tabId,change,tab) => {
  if (!change.status) return;
  const record = await recordOf(tabId);
  if (!record) return change.status === 'complete' ? follow(tabId,tab) : undefined;
  if (record.done) {
    // That application is finished. The next page in this tab is a new one.
    if (change.status === 'loading') await runs(open => { delete open[tabId]; });
    return;
  }
  if (record.guided) {
    // The next page of the same form. On a site that is not allowed, the applicant opens the panel again.
    if (change.status === 'complete') await openPanel(tabId,(await tabNotes())[tabId]?.fold === true).catch(() => {});
    return;
  }
  try { await inject(tabId); }
  catch {
    // Redirects pass through other addresses. Decide only once a page has settled.
    if (change.status !== 'complete') return;
    await pause(1500);
    const now = await chrome.tabs.get(tabId).catch(() => null);
    if (!now || now.status !== 'complete' || !await recordOf(tabId)) return;
    if (await inject(tabId).then(() => true,() => false)) return;
    const reachable = now.url && await allowed(now.url);
    await finish(tabId,record,{result:record.memory.pressed || record.memory.byHand ? {state:'unsure'} : {state:reachable ? 'failed' : 'elsewhere'}});
  }
});
const HIRING = chrome.runtime.getManifest().host_permissions.map(pattern => /^https:\/\/\*\.([^/]+)\//.exec(pattern)?.[1]).filter(Boolean);
const hiring = url => HIRING.some(host => new URL(url).hostname === host || new URL(url).hostname.endsWith(`.${host}`));
/** An employer's page opened from AutoApply, on a site of its own that the applicant has allowed. */
async function follow(tabId, tab) {
  if (!(await tabNotes())[tabId]?.own) return;
  await tabNotes(tabs => { delete tabs[tabId].own; });
  // guide.js already looks after the common hiring systems.
  if (!tab.url || tab.url.startsWith(SITE) || !await allowed(tab.url) || hiring(tab.url)) return;
  await found(tabId,null).catch(() => {});
}
chrome.tabs.onCreated.addListener(async tab => {
  if (!tab.openerTabId) return;
  if ((await siteTabs()).includes(tab.openerTabId) && !await recordOf(tab.id)) await tabNotes(tabs => { tabs[tab.id] = {own:true}; });
  // Some employers open the form in a new tab. Follow it, but only right after our own press.
  await runs(all => {
    const record = all[tab.openerTabId];
    if (!record || all[tab.id] || record.parked || Date.now() - (record.memory.openedAt || 0) > 6000) return;
    all[tab.id] = record;
    delete all[tab.openerTabId];
  });
});
chrome.tabs.onRemoved.addListener(async tabId => {
  const record = await runs(all => {
    const found = all[tabId];
    delete all[tabId];
    return found;
  });
  await tabNotes(tabs => { delete tabs[tabId]; });
  if (!record || record.done) return;
  await badge();
  await ask(record,{what:'result',result:{state:'gone'}});
});
chrome.notifications.onClicked.addListener(id => {
  chrome.notifications.clear(id);
  if (id.startsWith('run:')) show(Number(id.slice(4))).catch(() => {});
});
chrome.permissions.onAdded.addListener(announce);
chrome.permissions.onRemoved.addListener(announce);
chrome.runtime.onInstalled.addListener(async ({reason}) => {
  // AutoApply may already be open. Connect it without asking for a reload.
  for (const tabId of await siteTabs()) chrome.scripting.executeScript({target:{tabId},files:['page.js']}).catch(() => {});
  if (reason === 'install') await chrome.tabs.create({url:chrome.runtime.getURL('popup.html?welcome')});
});
