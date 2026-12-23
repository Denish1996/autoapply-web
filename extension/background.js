// Opens the employer's page for a job the applicant pressed Apply on, and carries messages
// between that page and the AutoApply website in the same browser. It keeps the list of
// open applications for this browser session only and never stores personal details.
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
const settings = async () => ({gmail:false,...(await chrome.storage.local.get('gmail'))});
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
/** Asks the AutoApply website. It holds the answers, the limits and the applicant's choices. */
async function ask(record, message) {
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
    return list.map(([id]) => Number(id));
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
async function finish(tabId, record, {result}) {
  const reply = await ask(record,{what:'result',result});
  if (reply.away) return reply;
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
  if (!record) return {stale:true};
  switch (message.type) {
    case 'hello': return {url:record.url,title:record.run.title,company:record.run.company,memory:record.memory,waiting:record.waiting === true};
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
      const reply = await ask(record,{...message.body,origin:sender.origin,url:sender.url});
      if (reply.stale) await drop((entry,id) => id === tabId);
      return reply;
    }
    case 'park': return park(tabId,record,message);
    case 'finish': return finish(tabId,record,message);
    case 'code': return code(record,{...message,host:new URL(sender.url).hostname});
    default: return null;
  }
}

// ---- the popup ----
const fromPopup = {
  state:async () => ({...await info(),everywhere:await chrome.permissions.contains(EVERYWHERE),
    runs:await runs(all => Object.entries(all).map(([id,record]) => ({id:Number(id),title:record.run.title,company:record.run.company,status:record.status,parked:record.parked})))}),
  show:async ({id}) => { await show(id); },
  stop:async ({id}) => {
    const record = await recordOf(id);
    if (record) await ask(record,{what:'result',result:{state:'gone'}});
    await runs(all => { delete all[id]; });
    await close(id);
    await badge();
  },
  gmail:async ({on}) => { await chrome.storage.local.set({gmail:on === true}); },
  changed:announce,
  open:async () => {
    const [id] = await siteTabs();
    if (id) await show(id);
    else await chrome.tabs.create({url:SITE});
  }
};

chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (sender.id !== chrome.runtime.id) return;
  let work;
  if (message.from === 'site' && sender.url?.startsWith(SITE) && sender.frameId === 0) work = fromSite[message.type]?.(message,sender.tab);
  else if (message.from === 'runner') work = fromRunner(message,sender);
  else if (message.from === 'popup' && sender.url?.startsWith(chrome.runtime.getURL(''))) work = fromPopup[message.type]?.(message);
  if (!work) return;
  Promise.resolve(work).then(value => respond(value ?? {ok:true})).catch(() => respond({error:'failed'}));
  return true;
});

// ---- tabs ----
async function inject(tabId) {
  await chrome.scripting.executeScript({target:{tabId},files:['engine.js','runner.js']});
}
chrome.tabs.onUpdated.addListener(async (tabId,change,tab) => {
  if (!change.status) return;
  const record = await recordOf(tabId);
  if (!record) return;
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
chrome.tabs.onCreated.addListener(async tab => {
  if (!tab.openerTabId) return;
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
  if (!record) return;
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
