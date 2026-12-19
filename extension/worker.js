// A dedicated extension port owns only the tab it creates. No account tokens,
// cookies, browser history or passwords are passed to or stored by this worker.
importScripts('form.js');

const site = new URL('https://denish1996.github.io/autoapply-web/');
const sites = chrome.runtime.getManifest().host_permissions.map(s => s.slice(8, -2));
let current = null;

function allowedSender(sender) {
  if (!sender?.tab || sender.frameId !== 0 || !sender.url) return false;
  const url = new URL(sender.url);
  return url.origin === site.origin && [site.pathname, site.pathname + 'index.html'].includes(url.pathname);
}

function destination(value) {
  const url = new URL(value);
  const host = url.hostname;
  const allowed = sites.some(name => name.startsWith('*.') ? host.endsWith(name.slice(1)) : host === name);
  if (!allowed || url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  if (host.endsWith('.lever.co') && !/\/apply\/?$/i.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/apply';
  }
  if (host === 'jobs.ashbyhq.com' && !/\/application\/?$/i.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/application';
  }
  if (host === 'apply.workable.com' && /\/j\/[^/]+\/?$/.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/apply/';
  }
  return url;
}

chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  if (message?.op === 'probe' && allowedSender(sender)) reply({ protocol: 1 });
});

chrome.runtime.onConnectExternal.addListener(port => {
  if (port.name !== 'autoapply-device-v1' || !allowedSender(port.sender)) {
    port.disconnect();
    return;
  }
  const identity = {};
  let openTab, tabId, timer, heartbeat, config, jobUrl;
  let ended = false, inStep = false, sent = false, opened = false, consent = false;
  let stage = 'fill', deadline = 0, steps = 0;
  let touched = false, hasResume = false, readyCount = 0;

  function post(data) {
    try { port.postMessage(data); } catch { finish('stopped'); }
  }
  function progress(message) { post({ type: 'progress', message }); }

  async function finish(status, note = '', leaveOpen = false) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    clearInterval(heartbeat);
    chrome.tabs.onRemoved.removeListener(onClosed);
    config = null;
    if (openTab && !leaveOpen) {
      const tab = await openTab.catch(() => null);
      if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    }
    if (current === identity) current = null;
    post({ type: 'end', status, note, sent });
  }
  function onClosed(id) {
    if (id === tabId) finish('stopped', 'Application tab closed.');
  }
  function schedule(delay = 500) {
    clearTimeout(timer);
    if (!ended) timer = setTimeout(step, delay);
  }
  function manual(message, review = false) {
    if (ended) return;
    clearTimeout(timer);
    stage = 'manual';
    post({ type: 'manual', message, review: review && !sent && !config.dryRun });
  }

  async function step() {
    if (ended || stage === 'manual' || inStep) return;
    inStep = true;
    try {
      if (Date.now() >= deadline) {
        return manual(sent ? 'No confirmation yet. Check the employer tab before trying again.' : 'The page needs your attention.');
      }
      const tab = await chrome.tabs.get(tabId);
      if (ended) return;
      if (tab.status !== 'complete') return schedule();
      // Scope every injection to the original origin and the exact tab we made.
      if (!tab.url || new URL(tab.url).origin !== jobUrl.origin) {
        return manual('The job site redirected to another domain. Finish there yourself.');
      }
      const click = stage === 'submit';
      const command = {
        origin: jobUrl.origin, jobPath: jobUrl.pathname,
        stage, touched, hasResume, opened,
        dryRun: config.dryRun,
        profile: config.profile,
        answers: config.answers,
        pdf: hasResume || stage !== 'fill' ? null : config.pdf
      };
      if (click) {
        // No other iteration is allowed to send this application, even on navigation errors.
        sent = true;
        consent = false;
        stage = 'confirm';
        deadline = Date.now() + 25000;
        post({ type: 'sending' });
      }
      if (ended) return;
      const [injected] = await chrome.scripting.executeScript({
        target: { tabId }, func: applicationStep, args: [command], world: 'ISOLATED'
      });
      if (ended) return;
      const result = injected?.result;
      if (!result) return manual('Check the employer tab. AutoApply could not read the form.');
      if (result.kind === 'confirmed') {
        if (sent || stage === 'check') return finish('submitted', 'The employer confirmed receipt.');
        return manual('This application may already have been sent. Please verify it.');
      }
      if (result.kind === 'manual') {
        if (click && result.notSent) {
          sent = false;
          post({ type: 'notSent' });
        }
        return manual(result.message);
      }
      if (stage === 'check') return manual('Confirmation not found yet. Check the employer tab.');
      if (sent) return schedule(700);
      if (result.kind === 'opening') {
        opened = true;
        progress('Opening the application form…');
        return schedule(1400);
      }
      if (result.kind === 'wait') return schedule(700);
      touched ||= !!result.touched;
      if (result.attached) config.pdf = null;
      hasResume ||= !!result.attached;
      if (result.kind === 'filled') {
        readyCount = 0;
        if (++steps > 12) return manual('Please check the remaining fields.');
        progress(result.attached ? 'Résumé attached. Checking the form…' : 'Filling your details…');
        return schedule(result.attached ? 2200 : 800);
      }
      if (result.kind === 'next') {
        if (++steps > 12) return manual('Please review the next step.');
        progress('Opening the next step…');
        return schedule(1400);
      }
      if (result.kind === 'ready') {
        if (config.dryRun) return manual('Preview is ready in the employer tab. AutoApply will not submit.');
        if (!touched) return manual('Check the pre-filled form directly with the employer.');
        if (!config.auto && !consent) return manual('Review the completed form before sending.', true);
        if (++readyCount < 2) return schedule(600);
        stage = 'submit';
        return schedule(0);
      }
      return manual('Review the application in the employer tab.');
    } catch {
      if (ended) return;
      if (sent) return schedule(800);
      return manual('Open the employer tab to check this application.');
    } finally {
      inStep = false;
    }
  }

  async function begin(data) {
    if (current) return finish('blocked', 'Another application is running in this browser. Stop or finish it first.');
    current = identity;
    jobUrl = destination(data.url);
    if (!jobUrl) return finish('unsupported', 'This employer requires a manual application.');
    if (!data.profile?.email || typeof data.pdf !== 'string' || !data.pdf.startsWith('JVBERi0')) {
      return finish('blocked', 'A profile and PDF résumé are required.');
    }
    config = data;
    deadline = Date.now() + 60000;
    chrome.tabs.onRemoved.addListener(onClosed);
    heartbeat = setInterval(() => post({ type: 'alive' }), 15000);
    progress('Opening the job site on your device…');
    openTab = chrome.tabs.create({ url: 'about:blank', active: false, windowId: port.sender.tab.windowId });
    tabId = (await openTab).id;
    if (ended) return;
    await chrome.tabs.update(tabId, { url: jobUrl.href });
    if (!ended) schedule(200);
  }
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; finish('stopped'); });
  port.onMessage.addListener(data => {
    if (ended) return;
    if (data?.op === 'stop') return finish('stopped');
    if (data?.op === 'start' && !openTab) {
      begin(data).catch(() => finish('blocked', 'Could not open the selected job.'));
      return;
    }
    if (current !== identity || !tabId) return;
    if (data.op === 'view') {
      chrome.tabs.update(tabId, { active: true }).catch(() => {});
    } else if (stage === 'manual') {
      if (data.op === 'skip') return finish('needs_input', 'Left for you to complete.', true);
      if (data.op === 'preview' && config.dryRun) return finish('filled', 'Preview only. Nothing submitted.', true);
      if (data.op === 'check' && !config.dryRun) {
        stage = 'check';
      } else if ((data.op === 'resume' || data.op === 'approve') && !sent) {
        consent = data.op === 'approve' && !config.dryRun;
        stage = 'fill';
        steps = 0;
        readyCount = 0;
      } else return;
      deadline = Date.now() + 45000;
      progress('Checking the job site…');
      schedule(100);
    }
  });
});
