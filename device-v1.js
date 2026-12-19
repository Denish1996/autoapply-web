// AutoApply dashboard → extension in THIS browser. The authenticated web page
// reads existing records and writes confirmed statuses; it never starts a server run.
const DeviceApply = (() => {
  const extensionId = 'mdnpjafhjofakgdmpngeceeilkpdoaca';
  const downloadURL = './autoapply-device-v1.zip';
  let active = null;
  let installed = false;
  const panel = () => document.getElementById('device-panel');
  const accountKey = (user, id) => `aa.pending.${user}.${id}`;

  function notice() {
    if (!S.user || OFF) return '';
    if (S.user.search?.autopilot?.enabled) {
      return `<div class="banner"><div>${ICON.alert}</div><div><b>Cloud Autopilot is still on</b>
        <p>Turn it off in <a class="l" data-tab="preferences">Job preferences</a> before applying here. Stop any existing cloud run separately.</p></div></div>`;
    }
    return `<div class="card row" style="padding:12px 16px;gap:12px">
      <div style="flex:1"><b>${installed ? 'Apply on this device' : 'Set up Apply on this device'}</b>
      <div class="muted" style="font-size:13px;margin-top:3px">${installed
        ? 'Applications open in this browser. Keep this dashboard tab open while applying.'
        : 'Connect the Chrome or Edge extension once. No second login or separate dashboard.'}</div></div>
      <button class="btn sm" type="button" data-device-install>${installed ? 'How it works' : 'Get extension'}</button></div>`;
  }
  function showSetup() {
    const extensionPage = /Edg\//.test(navigator.userAgent) ? 'edge://extensions' : 'chrome://extensions';
    const unsupported = !/Chrome\/|Edg\//.test(navigator.userAgent) || /Android|Mobile/.test(navigator.userAgent);
    return modal({ title: 'Apply on this device', ok: 'Done', cancel: '',
      body: `<p>Use desktop Chrome or Edge. Your existing account, résumé and tracker stay on AutoApply. No application will run on the cloud server.</p>
        ${unsupported ? '<p><b>This browser may not support the extension.</b></p>' : ''}
        <ol style="padding-left:20px;line-height:1.6">
          <li><a class="l" href="${downloadURL}" download>Download the AutoApply extension</a> and extract the ZIP to a folder you can keep.</li>
          <li>Open <b>${extensionPage}</b> in this browser. Enable <b>Developer mode</b> and choose <b>Load unpacked</b>.</li>
          <li>Select the extracted folder. Come back here, refresh, then click Apply.</li>
        </ol>
        <p>The extension fills supported job sites using your saved profile, answers and selected PDF. It does not read your dashboard password or email inbox. Sign-ins, human checks and unsupported fields are yours to finish.</p>
        <p><a class="l" href="./device-guide.html" target="_blank" rel="noopener">Setup, privacy & supported sites</a></p>` });
  }
  async function detect() {
    try {
      const reply = await Promise.race([
        chrome.runtime.sendMessage(extensionId, { op: 'probe' }),
        new Promise(resolve => setTimeout(resolve, 2200))
      ]);
      installed = reply?.protocol === 1;
    } catch { installed = false; }
    const mount = document.getElementById('device-notice');
    if (mount) mount.innerHTML = notice();
    return installed;
  }
  async function available() {
    if (active) {
      toast('Finish or stop your current application first.', true);
      return false;
    }
    if (OFF) {
      toast('Reconnect to load your profile and résumé. No application was queued.', true);
      return false;
    }
    if (S.user?.search?.autopilot?.enabled) {
      toast('Turn off cloud Autopilot in Job preferences first.', true);
      return false;
    }
    if (!await detect()) {
      showSetup();
      return false;
    }
    return true;
  }
  document.addEventListener('click', event => {
    if (event.target.closest('[data-device-install]')) showSetup();
  });

  function paint(run, message, controls = {}) {
    const el = panel();
    if (!el || active !== run) return;
    const manual = controls.manual && !run.stopping;
    const job = run.job;
    const label = job ? `${job.title} · ${job.company}` : 'Preparing application';
    const button = (op, text, variant = '') => `<button class="btn sm ${variant}" type="button" data-device="${op}">${text}</button>`;
    el.hidden = false;
    el.innerHTML = `<div class="card" style="max-height:85vh;overflow:auto">
      <div class="row"><b>${run.dryRun ? 'Preview' : 'Apply'} on this device · ${run.index + 1} of ${run.ids.length}</b>
        <span class="spacer"></span>${run.stopping ? '<b>Stopping…</b>' : button('stop', 'Stop', 'danger')}</div>
      <div style="margin:10px 0 4px;font-weight:550">${esc(label)}</div>
      <div role="status" class="muted">${esc(message)}</div>
      ${!manual && !run.stopping ? '<div class="progress"><i></i></div>' : ''}
      ${run.port && !run.stopping ? `<div class="row" style="gap:7px;margin-top:12px;flex-wrap:wrap">
        ${button('view','View employer tab')}
        ${manual ? (run.dryRun ? button('preview','End preview','primary') : `
          ${controls.review ? button('approve','Submit application','primary') : (!run.sent ? button('resume','Continue filling') : '')}
          ${button('check','Check for confirmation')}
          ${button('skip','Leave open & skip')}`) : ''}
      </div>` : ''}
      ${manual && run.sent ? '<p class="muted">Submit was attempted. Do not submit again without checking the employer.</p>' : ''}
      </div>`;
    el.querySelectorAll('[data-device]').forEach(button => {
      button.onclick = () => {
        const op = button.dataset.device;
        if (op === 'stop') return stop();
        if (active !== run || !run.port || run.stopping) return;
        try {
          run.port.postMessage({ op });
          if (op !== 'view') paint(run, 'Checking the employer tab…');
        } catch { stop(); }
      };
    });
  }

  function stop() {
    const run = active;
    if (!run || run.stopping) return;
    run.stopping = true;
    run.controller.abort();
    paint(run, 'Stopping this application and clearing the remaining queue…');
    if (!run.port) return;
    try { run.port.postMessage({ op: 'stop' }); } catch { run.disconnect?.(); }
    run.stopTimeout = setTimeout(() => run.disconnect?.(), 2500);
  }
  window.addEventListener('pagehide', stop);
  document.getElementById('userSel')?.addEventListener('change', stop, { capture: true });

  function check(run) {
    if (run.user !== S.userId || OFF || run.controller.signal.aborted) {
      stop();
      throw new Error('Application run stopped.');
    }
  }
  async function pdfFor(run, resume) {
    if (!resume?.hasPdf) throw new Error('Choose a résumé with a PDF to apply.');
    if (run.pdfId === resume.id) return run.pdf;
    const path = `/api${run.base}/resumes/${encodeURIComponent(resume.id)}/pdf`;
    const response = await fetch(API + path, {
      signal: run.controller.signal, headers: authHeader(), cache: 'no-store'
    });
    if (!response.ok) throw new Error('Could not load the selected résumé for this job.');
    const data = await response.blob();
    if (data.size > 20 * 1024 * 1024 || !data.type.startsWith('application/pdf')) {
      throw new Error('Choose a PDF résumé no larger than 20 MB.');
    }
    run.pdf = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Could not read this PDF.'));
      reader.readAsDataURL(data);
    });
    run.pdfId = resume.id;
    return run.pdf;
  }
  function details(profile) {
    // Explicit allowlist: no dashboard credentials, site passwords or mail settings.
    const keys = ['firstName', 'lastName', 'preferredName', 'email', 'phone', 'location', 'links',
      'currentCompany', 'currentTitle', 'yearsExperience', 'availability', 'howDidYouHear', 'workAuthorization'];
    return Object.fromEntries(keys.map(key => [key, profile[key]]));
  }
  function applyOne(run, user, pdf) {
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect(extensionId, { name: 'autoapply-device-v1' });
      run.port = port;
      let settled = false;
      let watchdog;
      function done(outcome) {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        clearTimeout(run.stopTimeout);
        run.port = null;
        run.disconnect = null;
        try { port.disconnect(); } catch {}
        if (outcome) resolve(outcome);
        else reject(new Error('Extension disconnected. Check the job site before retrying. No cloud fallback was started.'));
      }
      function resetWatchdog() {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => done(), 50000);
      }
      run.disconnect = () => done();
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        done();
      });
      port.onMessage.addListener(message => {
        if (settled) return;
        resetWatchdog();
        if (message.type === 'sending') {
          run.sent = true;
          store.set(accountKey(run.user, run.job.id), 'check');
        }
        if (message.type === 'notSent') {
          run.sent = false;
          store.set(accountKey(run.user, run.job.id), '');
        }
        if (message.type === 'end') {
          run.sent ||= !!message.sent;
          return done(message);
        }
        if (run.stopping) return;
        if (message.type === 'progress') paint(run, message.message);
        if (message.type === 'manual') paint(run, message.message, { manual: true, review: message.review });
        if (message.type === 'sending') paint(run, 'Submitting on this device. Waiting for confirmation…');
      });
      resetWatchdog();
      const answers = Object.fromEntries(Object.entries(user.answers || {}).filter(([key, value]) =>
        typeof value === 'string' && value && !/password|passcode|secret|token|security code/i.test(key)));
      try {
        port.postMessage({
          op: 'start', url: run.job.url, profile: details(user.profile), answers, pdf,
          dryRun: run.dryRun, auto: user.search.mode === 'auto' && !run.dryRun && !run.job.freshness?.changed
        });
      } catch { done(); }
    });
  }

  async function runBatch(run, selection) {
    // The dashboard owns the queue. Only one job is ever given to the extension.
    const signal = run.controller.signal;
    const [initial, tasks] = await Promise.all([
      api(run.base, { signal }), api(`/tasks?user=${encodeURIComponent(run.user)}`, { signal })
    ]);
    check(run);
    if (initial.search?.autopilot?.enabled || tasks.some(t => t.status === 'running' && ['run','apply','autopilot'].includes(t.type))) {
      throw new Error('Stop the existing cloud run and turn off cloud Autopilot before starting a device run.');
    }
    for (const [index, id] of run.ids.entries()) {
      check(run);
      run.index = index;
      run.job = null;
      run.sent = false;
      paint(run, 'Loading your saved job and résumé…');
      const [user, job] = await Promise.all([
        index === 0 ? initial : api(run.base, { signal }),
        api(`${run.base}/jobs/${encodeURIComponent(id)}`, { signal })
      ]);
      check(run);
      if (job.id !== id || user.id !== run.user) throw new Error('Job or workspace changed. Please refresh.');
      if (user.search.autopilot?.enabled) throw new Error('Cloud Autopilot is on. Turn it off before applying here.');
      if (!run.dryRun && !(Number(user.search.dailyCap) > Number(user.stats?.submittedToday ?? 0))) {
        run.notes.push('Daily application limit reached.');
        break;
      }
      if (!run.dryRun && (job.status === 'submitted' || job.pausedSite)) {
        run.notes.push(`${job.company}: ${job.status === 'submitted' ? 'already applied' : 'site paused'}.`);
        continue;
      }
      if (!run.dryRun && store.get(accountKey(run.user, id))) {
        run.notes.push(`${job.company}: previous submission not verified. Check with the employer first.`);
        continue;
      }
      run.job = job;
      paint(run, 'Checking the employer listing…');
      const listing = await FreshJobs.verify(job, signal);
      check(run);
      if (listing.freshness.closed) {
        run.notes.push(`${job.company}: this job is no longer listed. No application started.`);
        continue;
      }
      run.job = listing;
      if (!run.dryRun && (!user.profile?.email || /@example\.com$/i.test(user.profile.email))) {
        throw new Error('Add your own contact email before submitting.');
      }
      const resumeId = selection.resumeId || job.resumeId;
      const resume = user.resumes.find(item => item.id === resumeId) ||
        (!selection.resumeId && (user.resumes.find(item => item.isDefault) || user.resumes[0]));
      const pdf = await pdfFor(run, resume);
      check(run);
      const result = await applyOne(run, user, pdf);
      if (result.status === 'submitted' && !run.dryRun) {
        // A confirmed submission is a fact, even if Stop raced the receipt.
        store.set(accountKey(run.user, id), 'confirmed');
        try {
          await api(`${run.base}/jobs/${encodeURIComponent(id)}/status`, {
            method: 'POST', body: { status: 'submitted' }, signal: AbortSignal.timeout(15000)
          });
        } catch {
          throw new Error(`${job.company} confirmed receipt but the tracker did not save. Mark it applied; do not reapply.`);
        }
        store.set(accountKey(run.user, id), '');
        run.confirmed++;
        run.sent = false;
      } else if (result.status === 'stopped') {
        run.stopping = true;
      } else if (result.status === 'unsupported') {
        run.notes.push(`${job.company}: not supported. Use the job's original link to apply manually.`);
      } else if (result.status === 'blocked') {
        throw new Error(result.note);
      } else {
        run.notes.push(`${job.company}: ${result.note}`);
      }
      if (run.sent && !run.dryRun) {
        run.notes.push('Submit may have gone through. Check the employer before retrying.');
        break;
      }
      if (run.stopping) break;
    }
  }

  async function start(selection) {
    const owner = S.userId;
    if (!await available() || active || owner !== S.userId) return;
    const ids = [...new Set(selection.jobIds || [])];
    if (!ids.length) return toast('Select a job first.', true);
    const run = {
      ids, index: 0, user: S.userId, base: U(), controller: new AbortController(),
      dryRun: !!selection.dryRun, stopping: false, notes: [], confirmed: 0
    };
    active = run;
    document.body.classList.add('applying-on-device');
    paint(run, 'Preparing this device…');
    try {
      await navigator.locks.request(`autoapply-device-${run.user}`, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('Another tab is applying. Finish that run first.');
        await runBatch(run, selection);
      });
    } catch (error) {
      if (!run.stopping || run.sent) run.notes.push(error.message);
      if (run.sent) run.notes.push('A submission may already have gone through. Check before retrying.');
    } finally {
      active = null;
      run.pdf = null;
      clearTimeout(run.stopTimeout);
      document.body.classList.remove('applying-on-device');
      const el = panel();
      const title = run.stopping ? 'Stopped' : run.dryRun ? 'Preview ended' : 'Device run finished';
      el.innerHTML = `<div class="card" role="status"><div class="row"><b>${title}</b>
        <span class="spacer"></span><button class="btn sm" type="button" data-device-close>Close</button></div>
        ${!run.dryRun ? `<p>${run.confirmed} confirmed submission${run.confirmed === 1 ? '' : 's'}</p>` : ''}
        <div style="overflow:auto;max-height:28vh">${run.notes.map(note => `<p class="muted">${esc(note)}</p>`).join('')}</div></div>`;
      el.querySelector('[data-device-close]').onclick = () => { el.hidden = true; };
      if (run.user !== S.userId) el.hidden = true;
      if (run.confirmed && run.user === S.userId) loadUsers().then(render).catch(fail);
    }
  }
  return { start, available, detect, notice, showSetup, stop };
})();
