// The browser extension's page: what it does, whether it is connected, how to get it.
const EXTENSION_VERSION = '2.0.0';
VIEWS.extension = v => {
  v.className = 'page';
  const draw = () => {
    if (!v.isConnected || S.tab !== 'extension') return;
    const info = Extension.info();
    const phone = matchMedia('(pointer:coarse)').matches;
    const everywhere = info?.origins.some(origin => ['https://*/*','<all_urls>','*://*/*'].includes(origin));
    const parked = S.user.jobs.filter(job => job.parked).length;
    const old = info && info.version.split('.').map(Number)[0] < Number(EXTENSION_VERSION.split('.')[0]);
    const state = info ? `<section class="card setup-card"><div class="row" style="width:100%"><h2>${old ? 'An update is ready' : 'Connected'}</h2><span class="spacer"></span><span class="chip ${old ? 'warn' : 'good'}">Version ${esc(info.version)}</span></div>
        ${old ? `<p class="muted">Version ${EXTENSION_VERSION} adds the side panel on employers’ pages. ${Extension.listing ? 'Your browser installs it by itself within a day.' : 'Load the new package to get it.'}</p>` : ''}
        <dl class="facts" style="width:100%"><div><dt>Employer sites</dt><dd>${everywhere ? 'All career sites' : 'Common hiring systems'}</dd></div><div><dt>Emailed codes</dt><dd>${info.gmail ? 'Read from Gmail while a form waits' : 'You enter them'}</dd></div><div><dt>Submit button</dt><dd>${S.user.autoSubmit ? 'Pressed for you' : 'You press it'}</dd></div></dl>
        <p class="fine">Change the first two in the AutoApply icon in your browser’s toolbar, the last one under Autopilot.</p>
        ${parked ? tabButton('autopilot',`${plural(parked,'form')} ${parked === 1 ? 'waits' : 'wait'} for you`,'primary') : ''}</section>` :
      `<section class="card setup-card"><h2>${phone ? 'Made for computers' : 'Add it to your browser'}</h2><p class="muted">${phone ? 'Phone browsers don’t take extensions. 1-click jobs work here without it, and the autofill button fills in other forms.' : 'For Chrome, Edge, Brave and other Chromium browsers.'}</p>
        ${Extension.listing && !phone ? `<a class="btn primary" target="_blank" rel="noopener" href="${esc(Extension.listing)}">Add to browser ${ICON.ext}</a>` : phone ? tabButton('autofill','Autofill button') : ''}</section>`;
    const step = (icon, title, text) => `<div class="row" style="align-items:flex-start;flex-wrap:nowrap"><span class="badge-ico" style="width:40px;height:40px;margin:0;font-size:17px;flex:none">${icon}</span><div><b>${title}</b><p class="muted">${text}</p></div></div>`;
    paintMarkup(v,`<div class="page-head"><h1>Browser extension</h1></div><p class="sub">Your profile on every employer’s website. It works in this browser, without a server.</p><div class="two"><div class="stack">${state}
        <section class="card stack"><h2>On an employer’s page</h2>${step(ICON.spark,'A panel beside the form','It shows the job, how well your résumé fits, and one button to fill in the page.')}${step(ICON.pencil,'It fills in what it knows','Your details, résumé, cover letter and saved answers. Each field is listed, so you see what is left.')}${step(ICON.bolt,'Or leave it all to Autopilot','Press Autopilot in AutoApply. The form opens in a background tab, is filled in, sent and recorded.')}${step(ICON.bell,'It asks when it must','A question without an answer, a security check or an emailed code waits for you. It never gets around them.')}</section></div>
      <aside class="stack"><section class="card"><h2>What it can see</h2><p class="muted">Employer pages you apply on, and AutoApply itself. Your details stay in this browser.</p><p style="margin-top:10px"><a href="./extension-privacy.html" target="_blank" rel="noopener">Read the privacy page</a></p></section>
      ${isAdmin() ? `<section class="card"><div class="setup-step">Only you see this</div><h2>${Extension.listing ? 'Package' : 'Not in the Chrome Web Store yet'}</h2><p class="muted" style="margin-top:6px">To use it now: unzip the download, open <code>chrome://extensions</code>, turn on Developer mode, choose <b>Load unpacked</b> and pick the folder. If an older version is there, remove it first.</p><p class="muted" style="margin-top:8px">For family and friends: upload the zip to the Chrome Web Store, then put the store address into <code>extension-link.js</code>. They see this page from then on.</p>
        <p style="margin-top:12px"><a class="btn sm primary" href="./downloads/autoapply-extension.zip" download="autoapply-extension-${EXTENSION_VERSION}.zip">${ICON.download} Download version ${EXTENSION_VERSION}</a></p></section>` : ''}</aside></div>`);
  };
  S.onChange = draw;
  draw();
};
