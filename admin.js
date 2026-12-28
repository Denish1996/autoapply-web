// Only the administrator opens this page. The role comes from the sign-in service and cannot be
// changed from a browser, and the database checks it again for everything that is shared.
VIEWS.admin = async view => {
  if (!isAdmin()) return visit('home');
  view.className = 'page';
  const [people,reports] = await Promise.all([Desk.list(),Account.reports().catch(() => null)]);
  if (!view.isConnected || S.tab !== 'admin') return;
  const info = Extension.info();
  const topic = id => Report.topics.find(([key]) => key === id)?.[1] || 'Report';
  view.innerHTML = `<div class="page-head"><h1>Admin</h1><button type="button" class="btn sm" data-do="asMember">${ICON.eye} View as a member</button></div>
    <p class="sub">${esc(S.account.email)} is the administrator. Everyone else is a member and never sees this page.</p>
    <div class="two"><div class="stack">
      <section class="card"><div class="row"><h2>Profiles on this device</h2><span class="spacer"></span>${button('person',`${ICON.plus} Add another person`)}</div><p class="muted">Apply for someone else from your account. Each has their own résumé, answers and tracker.</p>
        <div class="task-list">${people.map(person => `<div class="task"><span class="face person" style="padding:0;border:0"><span class="face">${esc(initials(person.profile))}</span></span><div class="what"><b>${esc(fullName(person))}</b><small>${plural(person.jobs.length,'job')} · ${plural(person.resumes.length,'résumé')}</small></div>${person.id === S.userId ? '<span class="chip good">Open now</span>' : `<button type="button" class="btn sm" data-person="${esc(person.id)}">Open</button>`}</div>`).join('')}</div>
        <p style="margin-top:12px">${button('restorePrevious','Check the old website for profiles','ghost')}</p></section>
      <section class="card" id="adminReports"><div class="row"><h2>Problem reports</h2><span class="spacer"></span>${reports?.length ? `<span class="chip">${reports.filter(item => !item.done).length} open</span>` : ''}</div>
        ${reports ? reports.length ? `<div class="task-list">${reports.map(item => `<div class="task" style="align-items:flex-start"><div class="what"><b>${esc(topic(item.topic))}</b> ${item.done ? '<span class="chip good">Done</span>' : ''}<small>${esc(item.email)} · ${esc(new Date(item.created_at).toLocaleString())}</small><p style="margin-top:6px;white-space:pre-line">${esc(item.message)}</p><small>${esc(Object.entries(item.context || {}).filter(([,value]) => value).map(([name,value]) => `${name}: ${value}`).join(' · ').slice(0,300))}</small></div><button type="button" class="btn sm" data-report="${Number(item.id)}" data-done="${!item.done}">${item.done ? 'Reopen' : 'Done'}</button></div>`).join('')}</div>` : '<p class="muted">None so far.</p>' :
        `<p class="muted">Members can press Report a problem. To receive the reports here, run this once in Supabase, under SQL Editor. Until then they copy the text and send it to you.</p><div class="row" style="margin-top:12px"><button type="button" class="btn sm primary" id="copySql">Copy the SQL</button><a class="btn sm" href="${Account.sql}" target="_blank" rel="noopener noreferrer">Open SQL Editor ${ICON.ext}</a></div>`}</section></div>
    <aside class="stack">
      <section class="card"><h2>People and access</h2><p class="muted">Members sign up on their own. Each sees only their own data.</p><p style="margin-top:12px"><a class="btn sm" href="${Account.dashboard}" rel="noopener noreferrer" target="_blank">Manage users in Supabase ${ICON.ext}</a></p></section>
      <section class="card"><h2>Browser extension</h2><p class="muted">${Extension.listing ? 'In the Chrome Web Store.' : `Version ${EXTENSION_VERSION}. Not in the Chrome Web Store yet, so members don’t see it.`}${info ? ` Connected here: ${esc(info.version)}.` : ''}</p><p style="margin-top:12px">${tabButton('extension','Package and steps')}</p></section>
      ${Plans.items().length ? `<section class="card"><h2>Paid plans</h2><p class="muted">${Plans.live() ? 'On. Members see them on their profile.' : 'Off. Only you see them. They go on once config.json holds your Stripe payment links.'}</p><p style="margin-top:12px">${button('plans','Preview plans')}</p></section>` : ''}
    </aside></div>`;
  view.onclick = async event => {
    const id = event.target.closest('[data-person]')?.dataset.person, report = event.target.closest('[data-report]');
    try {
      if (id) {
        DeviceQueue.cancel();
        const person = await Desk.get(id);
        if (person) showPerson(person);
      }
      if (report) {
        await Account.settle(Number(report.dataset.report),report.dataset.done === 'true');
        render();
      }
      if (event.target.closest('#copySql')) {
        const response = await fetch('./supabase/reports.sql',{credentials:'omit'});
        if (!response.ok) throw new Error('Could not load the SQL.');
        await copyText(await response.text(),'SQL copied. Paste it in the SQL Editor and press Run.');
      }
    } catch (error) { fail(error); }
  };
};
/** Shows the site the way members see it, until the page is loaded again. */
actions.asMember = () => {
  S.account = {...S.account,role:'member'};
  visit('home');
  render();
  toast('This is what members see. Reload the page to go back.');
};
actions.person = async () => {
  if (!isAdmin()) return;
  const next = await Desk.change(Desk.key(),()=>{},{create:true});
  showPerson(next);
};
actions.restorePrevious = async (id,trigger) => {
  if (!isAdmin()) return;
  const account = S.account;
  const allowed = () => Account.active(account.id) && Desk.permitted();
  trigger.disabled = true;
  try {
    const count = await DeviceData.restoreBackups(allowed);
    if (!allowed()) return;
    toast(count ? `Restored ${plural(count,'profile')}.` : 'No other saved profiles are available to this account.');
    if (count && S.tab === 'admin') render();
  } finally { trigger.disabled = false; }
};
