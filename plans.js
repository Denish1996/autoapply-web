// Paid plans. Off until config.json holds a payment link for each plan and plans.enabled is true.
// Until then only the administrator can see what it would look like. Nothing in AutoApply is locked.
const Plans = (() => {
  let config = {enabled:false,currency:'USD',items:[]};
  const features = [[ICON.pilot,'Autopilot fills in and sends applications'],[ICON.resumes,'A résumé made for each job'],[ICON.letter,'A cover letter for each job'],[ICON.pencil,'Answers to employers’ questions from your profile'],[ICON.people,'Referral messages for people you know'],[ICON.plug,'Help on employers’ own websites']];
  const link = value => /^https:\/\/(?:buy|checkout)\.stripe\.com\/[\w/-]+$/.test(value || '') ? value : '';
  function use(next) {
    if (!next || !Array.isArray(next.items)) return;
    config = {enabled:next.enabled === true,currency:String(next.currency || 'USD').slice(0,3),items:next.items.filter(item => item?.price > 0 && item.days > 0).slice(0,4)};
  }
  const live = () => config.enabled && config.items.length > 0 && config.items.every(item => link(item.link));
  const paid = () => !!S.account?.plan;
  const money = value => new Intl.NumberFormat(undefined,{style:'currency',currency:config.currency}).format(value);
  function card() {
    if (paid() || !(live() || isAdmin() && config.items.length)) return '';
    return `<section class="card upgrade"><div class="row"><h2>AutoApply Plus</h2><span class="spacer"></span>${live() ? '' : '<span class="chip">Only you see this</span>'}</div><p class="muted">Let AutoApply do the forms for you.</p>
      <ul>${features.slice(0,4).map(([icon,text]) => `<li>${icon}<span>${text}</span></li>`).join('')}</ul>${button('plans',live() ? 'See plans' : 'Preview plans','primary wide')}</section>`;
  }
  function open() {
    if (!config.items.length) return;
    const base = Math.max(...config.items.map(item => item.price / item.days));
    const best = config.items.reduce((one,two) => two.price / two.days < one.price / one.days ? two : one);
    let pick = best;
    const off = item => Math.round((1 - item.price / item.days / base) * 100);
    const box = dialog(`<div class="pitch"><div class="auth-brand">${LOGO} AutoApply</div><h2>Let AutoApply do the <span style="color:var(--accent)">application work for you</span></h2><div class="stack" style="gap:9px" aria-hidden="true">${[['#0b7c98','Business Analyst'],['#6244b4','Data Analyst'],['#1a7a43','Project Coordinator']].map(([color,title]) => `<div class="art-row" style="border-radius:10px"><i style="background:${color}"></i>${title}${ICON.checked}</div>`).join('')}</div></div>
      <div class="offer"><h2 id="modalTitle">Choose a plan</h2><div class="price" id="planPick"></div><h3>Included</h3><ul class="perks" style="grid-template-columns:1fr;margin-top:12px">${features.map(([icon,text]) => `<li>${icon}<span>${text}</span></li>`).join('')}</ul>
        <div class="row foot"><button type="button" class="btn primary wide" id="planGo">Get started</button></div>${live() ? '<p class="fine" style="margin-top:10px;text-align:center">You pay on Stripe’s own page.</p>' : '<p class="fine" style="margin-top:10px;text-align:center">Preview. Payments are off.</p>'}</div>`,{cls:'plans'});
    const draw = () => {
      $('#planPick',box).innerHTML = config.items.map((item,i) => `<button type="button" data-plan="${i}" class="${item === pick ? 'on' : ''}" aria-pressed="${item === pick}">${off(item) > 0 ? `<span class="tip">${item === best ? 'Best value · ' : ''}save ${off(item)}%</span>` : ''}<small>${esc(item.name)}</small><b>${money(item.price / item.days)}/day</b><small>${money(item.price)} total</small></button>`).join('');
    };
    draw();
    box.addEventListener('click',event => {
      const at = event.target.closest('[data-plan]')?.dataset.plan;
      if (at !== undefined) {
        pick = config.items[Number(at)];
        draw();
      }
      if (!event.target.closest('#planGo')) return;
      if (!live()) return toast('This is a preview. Add your Stripe payment links first.');
      const to = new URL(link(pick.link));
      to.searchParams.set('client_reference_id',S.account.id);
      window.open(to.href,'_blank','noopener');
    });
  }
  return {use,card,open,live,items:() => config.items};
})();
actions.plans = () => Plans.open();
