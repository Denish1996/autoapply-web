// The browser extension's page: what it does, whether it is connected, how to get it.
VIEWS.extension = v => {
  const info = Extension.info();
  const admin = S.account?.role === 'admin';
  const phone = matchMedia('(pointer:coarse)').matches;
  const everywhere = info?.origins.some(origin => ['https://*/*','<all_urls>','*://*/*'].includes(origin));
  const parked = S.user.jobs.filter(job => job.parked).length;
  const state = info ? `<section class="card setup-card"><div class="setup-step">Connected · version ${esc(info.version)}</div>
      <h2>Press Apply. It does the rest.</h2>
      <dl class="facts"><dt>Employer sites</dt><dd>${everywhere ? 'All employer career sites' : 'Common hiring systems: Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, iCIMS and others'}</dd>
        <dt>Emailed codes</dt><dd>${info.gmail ? 'Read from Gmail while a form waits for one' : 'You enter them'}</dd>
        <dt>Submit button</dt><dd>${S.user.autoSubmit ? 'Pressed for you' : 'You press it'}</dd></dl>
      <p class="muted">Change the first two in the AutoApply icon in your browser’s toolbar, and the last one here.</p>
      <div class="row">${tabButton('preferences','Job preferences')}${parked ? tabButton('queue',`${parked} ${parked === 1 ? 'form waits' : 'forms wait'} for you`,'primary') : ''}</div></section>` :
    Extension.listing ? `<section class="card setup-card"><h2>${phone ? 'Install it on a computer' : 'Add it to your browser'}</h2>
      <p class="muted">${phone ? 'Phone browsers do not support it. Jobs marked “1-click apply” work here without it.' : 'For Chrome, Edge, Brave and other Chromium browsers. One click in the Chrome Web Store.'}</p>
      ${phone ? '' : `<a class="btn primary" target="_blank" rel="noopener" href="${esc(Extension.listing)}">Add to browser ${ICON.ext}</a>`}</section>` :
    '<section class="card setup-card"><h2>Not connected in this browser</h2><p class="muted">Jobs marked “1-click apply” work without it.</p></section>';
  v.innerHTML = `<div class="page-head"><h1>Browser extension</h1>${info ? '<span class="chip submitted">Connected</span>' : ''}</div>
    <p class="sub">Applies on employers’ own websites, in this browser. No server is involved.</p>
    ${state}
    <section class="card setup-card"><h2>What happens when you press Apply</h2>
      <ul class="plain-list"><li>The employer’s form opens in a background tab. You can keep browsing jobs.</li>
        <li>Your details, résumé, answers and a letter for that job are filled in.</li>
        <li>If the employer needs an account, it creates one or signs in with your application email and saved employer password.</li>
        <li>It presses Submit, waits for the confirmation page and records the application.</li></ul>
      <h2>When it asks you</h2>
      <ul class="plain-list"><li>A required question has no saved answer. Answer it once and the application continues.</li>
        <li>The site shows a security check, or emails a code or link. The tab waits, however long you are away.</li>
        <li>The daily limit and Stop apply here too.</li></ul>
      <p class="muted"><a href="./extension-privacy.html" target="_blank" rel="noopener">What the extension can see</a></p></section>
    ${admin && !Extension.listing ? `<section class="card setup-card"><div class="setup-step">Only admins see this</div><h2>Not in the Chrome Web Store yet</h2>
      <p class="muted">Family and friends see this page once the store address is set in <code>extension-link.js</code>, or once the extension is installed in their browser.</p>
      <p class="muted">To use it yourself now, unzip the download, open <code>chrome://extensions</code>, turn on Developer mode, choose <strong>Load unpacked</strong> and pick the unzipped folder. For the store, upload the zip as it is.</p>
      <div class="row"><a class="btn" href="./downloads/autoapply-extension.zip" download="autoapply-extension-1.1.0.zip">Download version 1.1.0</a></div></section>` : ''}`;
};
