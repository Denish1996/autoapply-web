// The panel on an employer's page. Two shapes: docked at the right while the applicant fills in a
// form with AutoApply, and a small card while Autopilot works through a form by itself.
// It only draws. What the buttons do is decided in runner.js. It lives in a closed shadow root,
// so the employer's page can neither read nor restyle it.
function AutoApplyPanel(on, {card = false, width = 0} = {}) {
  // How wide the applicant made it. It never takes more than about half of the window.
  const NORMAL = 344, LEAST = 280;
  const most = () => Math.max(LEAST,Math.min(640,Math.round(innerWidth * (innerWidth < 900 ? 1 : .55))));
  let wide = Number(width) || NORMAL;
  const now = () => Math.min(innerWidth,Math.max(LEAST,Math.min(most(),wide)));
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    logo:null,
    flag:['M5 21V4','M5 4.5h12.5l-2.5 4 2.5 4H5'],gear:['M12 2.8v2.7M12 18.5v2.7M21.2 12h-2.7M5.5 12H2.8M18.5 5.500l-1.900 1.900M7.400 16.600l-1.900 1.900M18.500 18.500l-1.900-1.900M7.400 7.400 5.500 5.500','M12 8.800a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400z'],
    next:['m9 5 7 7-7 7'],prev:['m15 5-7 7 7 7'],x:['M18 6 6 18M6 6l12 12'],check:['M20 6 9 17l-5-5'],bolt:['M13 2.500 4.500 13.500H11l-1 8 8.500-11H12z'],
    fill:['M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z'],target:['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z','M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'],person:['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z','M4 21a8 8 0 0 1 16 0'],
    file:['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z','M14 3v5h5M9 13h6M9 17h6'],mail:['M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z','m3 7 9 6 9-6'],
    eye:['M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z','M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],people:['M9 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z','M2.500 20a6.500 6.500 0 0 1 13 0M16 4.600a3.500 3.500 0 0 1 0 6.800M18 14.500a6.500 6.500 0 0 1 3.500 5.500'],
    info:['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z','M12 11v5M12 8v.01'],alert:['M12 3.500 2.500 20h19z','M12 10v4.500M12 17.500v.01'],copy:['M9 9h10v11H9z','M15 9V4H5v11h4'],spark:['M12 3.500 13.900 10l6.600 2-6.600 2L12 20.500 10.100 14l-6.600-2 6.600-2z'],stop:['M7 7h10v10H7z']
  };
  const CSS = `
    :host{color-scheme:light;--ink:#1b2326;--soft:#566268;--line:#e3e7ea;--line2:#cfd6da;--panel:#fff;--raise:#f4f6f7;--accent:#0b7c98;--accent2:#096a83;--tint:#e5f5f9;--tintline:#8fcddb;--bright:#23b1cc;--good:#1a7a43;--warn:#b26a00;--warnbg:#fdf3e0;--bad:#b3261e}
    *{box-sizing:border-box;margin:0;font-family:Figtree,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}[hidden]{display:none!important}
    .box{display:flex;flex-direction:column;background:var(--panel);color:var(--ink);font-size:14px;line-height:1.45}
    .dock{position:fixed;top:0;right:0;bottom:0;width:var(--wide,344px);max-width:100vw;border-left:1px solid var(--line);box-shadow:-8px 0 30px rgba(20,35,40,.10);container-type:inline-size;overflow:hidden}
    .grip{position:absolute;z-index:2;left:0;top:0;bottom:0;width:9px;padding:0;border:0;background:none;cursor:ew-resize;touch-action:none}.grip::after{content:"";position:absolute;left:2px;top:50%;width:4px;height:44px;margin-top:-22px;border-radius:9px;background:var(--line2);transition:background .15s}.grip:hover::after,.grip:focus-visible::after,.grip.on::after{background:var(--accent)}.grip:focus-visible{outline:none}
    .card{width:320px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 40px rgba(20,35,40,.24);overflow:auto}
    header{display:flex;align-items:center;gap:4px;padding:12px 10px 10px 16px;min-width:0}
    .brand{display:flex;align-items:center;gap:8px;margin-right:auto;min-width:0;font-size:17px;font-weight:700;letter-spacing:-.02em}.brand svg{width:26px;height:26px;flex:none}
    svg.i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
    button,a{font:inherit;color:inherit}button{cursor:pointer}
    .ib{display:inline-flex;align-items:center;gap:5px;min-width:32px;height:32px;padding:0 7px;justify-content:center;border:0;border-radius:8px;background:none;color:var(--soft);font-size:13px;font-weight:600}.ib:hover{background:var(--raise);color:var(--ink)}
    .tabs{display:flex;gap:4px;margin:0 14px 10px;padding:4px;border-radius:11px;background:var(--raise)}
    .tabs button{flex:1 1 auto;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;padding:7px 4px;border:0;border-radius:8px;background:none;color:var(--soft);font-size:13px;font-weight:600;white-space:nowrap}.tabs button[aria-selected=true]{background:var(--panel);color:var(--accent);box-shadow:0 1px 3px rgba(20,35,40,.14)}.tabs svg.i{width:15px;height:15px}
    @container (max-width:330px){.tabs svg.i,.ib .t{display:none}.tabs button{font-size:12.5px}}
    /* One column that is exactly as wide as the panel. Long words break instead of pushing it wider. */
    main{flex:1;min-height:0;overflow:hidden auto;padding:0 14px 16px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start;overscroll-behavior:contain;overflow-wrap:anywhere}main *{min-width:0}
    .part{border:1px solid var(--line);border-radius:13px;padding:13px}.stack{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}
    .note{display:flex;gap:9px;padding:11px 12px;border-radius:12px;background:var(--tint);font-size:13px}.note.warn{background:var(--warnbg)}.note svg.i{color:var(--accent);margin-top:1px}.note.warn svg.i{color:var(--warn)}.note b{display:block}
    .job{display:flex;gap:11px}.mark{display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:var(--accent);color:#fff;font-weight:700;flex:none}.job b{display:block;font-size:15px;line-height:1.3}.job small,.soft{color:var(--soft)}small{font-size:12.5px}
    .link{padding:0;border:0;background:none;color:var(--accent);font-weight:600;text-decoration:none;font-size:13.5px}.link:hover{text-decoration:underline}
    .b{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:42px;padding:9px 14px;border:1px solid var(--line2);border-radius:10px;background:var(--panel);font-weight:650;text-decoration:none;text-align:center}.b:hover{background:var(--raise)}
    .b.p{border-color:var(--accent);background:var(--accent);color:#fff}.b.p:hover{background:var(--accent2)}.b.s{border-color:var(--tintline);background:var(--tint);color:var(--accent)}.b:disabled{opacity:.55;cursor:default}.b.p:disabled{border-color:var(--line2);background:var(--raise);color:var(--soft);opacity:1}
    .row{display:flex;align-items:center;gap:10px}.row>.g{flex:1;min-width:0}.row>.link{flex:none}.g b{display:block;overflow:hidden;text-overflow:ellipsis}h2{font-size:15px;line-height:1.3}h3{font-size:13.5px;margin:4px 0 2px}
    .ring{position:relative;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;font-weight:700;flex:none}.ring::before{content:"";position:absolute;inset:5px;border-radius:50%;background:var(--panel)}.ring span{position:relative}
    .chips{display:flex;flex-wrap:wrap;gap:6px}.chip{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border:1px solid var(--line2);border-radius:99px;background:var(--panel);font-size:12.5px;font-weight:600}.chip.on{border-color:transparent;background:var(--tint);color:var(--accent)}button.chip:hover{border-color:var(--accent);color:var(--accent)}.chip svg.i{width:13px;height:13px}
    .list{display:grid;grid-template-columns:minmax(0,1fr);gap:1px;margin-top:4px}.list button{display:flex;gap:9px;width:100%;padding:6px 5px;border:0;border-radius:8px;background:none;text-align:left;font-size:13.5px}.list button:hover{background:var(--raise)}
    .list span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.ask button{padding:9px 8px;border:1px solid var(--line);border-radius:10px;margin-top:6px}.ask button:hover{border-color:var(--accent)}.ask span{-webkit-line-clamp:6}
    details>summary{cursor:pointer;font-size:13.5px;font-weight:650;padding:3px 0;list-style:none;display:flex;align-items:center;gap:6px}details>summary::-webkit-details-marker{display:none}details>summary svg.i{width:15px;height:15px;color:var(--soft);transition:transform .15s}details[open]>summary svg.i{transform:rotate(90deg)}
    .dot{display:grid;place-items:center;width:18px;height:18px;margin-top:1px;border-radius:50%;background:var(--bright);color:#fff;flex:none}.dot svg.i{width:12px;height:12px;stroke-width:3}.dot.miss{background:var(--warnbg);color:var(--warn);font-weight:800;font-size:12px}.dot.none{background:none;border:2px solid var(--line2)}.dot.busy{background:none;border:2px solid var(--line2);border-top-color:var(--accent);animation:r .8s linear infinite}@keyframes r{to{transform:rotate(1turn)}}
    footer{padding:12px 14px 14px;border-top:1px solid var(--line);background:var(--panel)}footer p{margin-bottom:8px;text-align:center;color:var(--soft);font-size:13px}
    .bar{height:7px;border-radius:99px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;border-radius:99px;background:var(--bright);transition:width .25s}
    textarea,select{width:100%;padding:9px 11px;border:1px solid var(--line2);border-radius:10px;background:var(--panel);color:var(--ink);font:inherit}
    .copy{display:flex;align-items:flex-start;gap:8px;width:100%;padding:9px 6px;border:0;border-bottom:1px solid var(--line);background:none;text-align:left}.copy:hover{background:var(--raise)}.copy .g{flex:1;min-width:0}.copy b{white-space:pre-line;overflow-wrap:anywhere;font-weight:600;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.copy svg.i{color:var(--soft)}
    .edge{position:fixed;right:0;top:38%;display:grid;place-items:center;width:44px;height:46px;padding:0;border:1px solid var(--line);border-right:0;border-radius:12px 0 0 12px;background:var(--panel);box-shadow:-4px 4px 18px rgba(20,35,40,.18)}.edge svg{width:28px;height:28px}.edge .n{position:absolute;top:-6px;left:-6px;min-width:19px;height:19px;padding:0 5px;border-radius:99px;background:var(--bad);color:#fff;font-size:11px;font-weight:700;line-height:19px}
    .done{text-align:center;display:grid;gap:10px;justify-items:center}.done .big{display:grid;place-items:center;width:58px;height:58px;border-radius:50%;background:var(--tint);color:var(--accent)}.done .big svg.i{width:28px;height:28px}
    :focus-visible:not(.grip){outline:2px solid var(--accent);outline-offset:2px}@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  const state = {folded:false,tab:'fill',phase:'load',job:{},fields:[],info:null,notice:'',foot:null,message:null,auto:null,next:null,report:'',copied:'',review:false,open:{}};

  function icon(name) {
    const svg = document.createElementNS(NS,'svg');
    svg.setAttribute('aria-hidden','true');
    if (name === 'logo') {
      svg.setAttribute('viewBox','0 0 32 32');
      const part = (tag, attributes) => {
        const el = document.createElementNS(NS,tag);
        for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,value);
        svg.append(el);
      };
      part('rect',{width:32,height:32,rx:8,fill:'#0b7c98'});
      part('path',{d:'M9.5 6.5h9.250L23.500 11.250V25.500h-14z',fill:'#fff'});
      part('path',{d:'M18.750 6.500v4.750h4.750z',fill:'#a9dce8'});
      part('path',{d:'m12.600 18.200 2.700 2.700 5.200-5.400',fill:'none',stroke:'#0b7c98','stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round'});
      return svg;
    }
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('class','i');
    for (const d of ICONS[name] || []) {
      const path = document.createElementNS(NS,'path');
      path.setAttribute('d',d);
      svg.append(path);
    }
    return svg;
  }
  /** h('button',{class:'b',click:fn},'Text') */
  function h(tag, attributes = {}, ...children) {
    const el = document.createElement(tag);
    for (const [name,value] of Object.entries(attributes)) {
      if (typeof value === 'function') el.addEventListener(name,value);
      else if (name === 'style') el.style.cssText = value;
      else if (value !== false && value != null) el.setAttribute(name,value === true ? '' : value);
    }
    el.append(...children.flat().filter(child => child != null && child !== false && child !== ''));
    return el;
  }
  const button = (label, press, cls = '', extra = {}) => h('button',{type:'button',class:`b ${cls}`,click:press,...extra},...[label].flat());
  const link = (label, press) => h('button',{type:'button',class:'link',click:press},label);

  const host = h('div');
  host.style.cssText = `all:initial;position:fixed;z-index:2147483647;${card ? `right:12px;${innerWidth < 560 ? 'bottom:12px' : 'top:12px'}` : 'top:0;right:0'}`;
  const root = host.attachShadow({mode:'closed'});
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];

  // ---- the page beside the panel ----
  let pushed = null;
  const moved = new Map();
  /** Bars that a page fixes to its edges do not follow its margin. They would run on under the panel. */
  function tuck(on) {
    for (const [el,old] of moved) {
      el.style.removeProperty('max-width');
      el.style.removeProperty('right');
      for (const [name,[value,priority]] of Object.entries(old)) if (value) el.style.setProperty(name,value,priority);
    }
    moved.clear();
    if (!on) return;
    const free = innerWidth - now();
    host.style.visibility = 'hidden';
    const found = new Set([12,60,innerHeight / 2,innerHeight - 60,innerHeight - 12].flatMap(y => document.elementsFromPoint(innerWidth - now() / 2,y)));
    host.style.visibility = '';
    for (let el of found) for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (moved.has(el) || el === host || style.position !== 'fixed') continue;
      const box = el.getBoundingClientRect();
      const edges = style.boxSizing === 'border-box' ? 0 : ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((sum,name) => sum + (parseFloat(style[name]) || 0),0);
      // A bar across the window gets shorter. A small thing in the corner moves over.
      const bar = box.width > innerWidth * .6;
      if (box.right <= free || !bar && box.width > free) continue;
      const keep = Object.fromEntries(['max-width','right'].map(name => [name,[el.style.getPropertyValue(name),el.style.getPropertyPriority(name)]]));
      moved.set(el,keep);
      if (bar) el.style.setProperty('max-width',`${Math.max(200,free - Math.max(0,box.left) - edges)}px`,'important');
      else el.style.setProperty('right',`${now() + Math.max(0,innerWidth - box.right)}px`,'important');
    }
  }
  /** The panel stands beside the form, not on top of it, wherever there is room. */
  function push(want) {
    const page = document.documentElement;
    const able = want && !card && innerWidth >= 900;
    host.style.setProperty('--wide',`${now()}px`);
    if (able) {
      pushed ||= {value:page.style.getPropertyValue('margin-right'),priority:page.style.getPropertyPriority('margin-right')};
      page.style.setProperty('margin-right',`${now()}px`,'important');
    } else if (pushed) {
      page.style.removeProperty('margin-right');
      if (pushed.value) page.style.setProperty('margin-right',pushed.value,pushed.priority);
      pushed = null;
    }
    tuck(able);
  }
  let settling;
  const fit = () => {
    push(host.isConnected && !state.folded);
    clearTimeout(settling);
    settling = setTimeout(() => { if (host.isConnected && !state.folded) tuck(!!pushed); },400);
  };
  window.addEventListener('resize',fit);
  function resize(next, done = false) {
    wide = Math.round(Math.max(LEAST,Math.min(most(),next)));
    fit();
    const handle = root.querySelector('.grip');
    handle?.setAttribute('aria-valuenow',String(wide));
    if (done) on.width?.(wide);
  }
  /** The left edge of the panel. Drag it, use the arrow keys, or press twice for the usual width. */
  function grip() {
    const handle = h('button',{type:'button',class:'grip',role:'separator','aria-orientation':'vertical','aria-label':'Width of the panel','aria-valuemin':LEAST,'aria-valuemax':most(),'aria-valuenow':now(),title:'Drag to make the panel wider or narrower','data-key':'grip'});
    let from = null;
    handle.addEventListener('pointerdown',event => {
      from = {x:event.clientX,width:now()};
      handle.setPointerCapture(event.pointerId);
      handle.classList.add('on');
      event.preventDefault();
    });
    handle.addEventListener('pointermove',event => { if (from) resize(from.width + from.x - event.clientX); });
    const stop = () => {
      if (!from) return;
      from = null;
      handle.classList.remove('on');
      resize(wide,true);
    };
    for (const name of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(name,stop);
    handle.addEventListener('dblclick',() => resize(NORMAL,true));
    handle.addEventListener('keydown',event => {
      const step = {ArrowLeft:20,ArrowRight:-20,Home:most() - now(),End:LEAST - now()}[event.key];
      if (!step) return;
      event.preventDefault();
      resize(now() + step,true);
    });
    return handle;
  }

  // ---- parts ----
  const letters = name => String(name || '?').replace(/[^\p{L}\p{N} ]/gu,'').split(/\s+/).filter(Boolean).slice(0,2).map(word => word[0]).join('').toUpperCase() || '?';
  const jobCard = () => {
    const {title,company,location} = state.job;
    return h('section',{class:'part'},h('div',{class:'job'},h('span',{class:'mark'},letters(company)),h('div',{},h('b',{},title || 'This job'),h('small',{},[company,location].filter(Boolean).join(' · ')))),
      company ? h('p',{style:'margin-top:9px'},h('a',{class:'link',target:'_blank',rel:'noopener noreferrer',href:`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} recruiter`)}`},'Find hiring managers')) : null);
  };
  const colour = percent => percent >= 65 ? '#1a7a43' : percent >= 40 ? '#23b1cc' : '#d98a1f';
  const ring = percent => h('span',{class:'ring',style:`background:conic-gradient(${colour(percent)} ${percent}%,var(--line) 0)`,role:'img','aria-label':`${percent}%`},h('span',{},String(percent)));
  const fitText = fit => `Matches ${fit.have.length} of ${fit.have.length + fit.missing.length} keywords`;
  function resumeCard() {
    const {resume,fit,files = [],tailors} = state.info || {};
    if (!state.info) return null;
    return h('section',{class:'part stack'},
      h('div',{class:'row'},icon('file'),h('div',{class:'g'},h('b',{},resume?.name || 'No résumé saved'),h('small',{class:'soft'},resume ? resume.tailored ? 'Made for this job' : 'Your own file' : 'Add one in AutoApply')),
        resume ? h('button',{type:'button',class:'ib',title:'Look at it','aria-label':'Look at the résumé',click:() => on.view('resume')},icon('eye')) : null),
      fit ? h('div',{class:'row'},ring(fit.percent),h('div',{class:'g'},h('b',{},fit.percent >= 65 ? 'Strong match' : fit.percent >= 40 ? 'Fair match' : 'Low match'),link(fitText(fit),() => set({tab:'score'})))) : null,
      resume && tailors && !resume.tailored ? button([icon('spark'),state.working === 'tailor' ? 'Making it…' : 'Tailor résumé'],on.tailor,'s',{disabled:state.working === 'tailor'}) : null,
      files.length > 1 || resume?.tailored ? h('select',{'aria-label':'Résumé to attach',change:event => on.choose(event.target.value)},resume?.tailored ? h('option',{value:'tailored',selected:true},'Made for this job') : null,...files.map(file => h('option',{value:file.id,selected:!resume?.tailored && file.name === resume?.name},file.name))) : null);
  }
  const letterRow = () => state.info?.person ? h('section',{class:'part'},h('div',{class:'row'},icon('mail'),h('div',{class:'g'},h('b',{},'Cover letter'),h('small',{class:'soft'},'Written for this job when the form asks')),h('button',{type:'button',class:'ib','aria-label':'Look at the letter',title:'Look at it',click:() => on.view('letter')},icon('eye')))) : null;
  const dotOf = field => h('i',{class:`dot ${field.busy ? 'busy' : field.wrong ? 'miss' : field.done ? '' : field.required ? 'miss' : 'none'}`,style:'font-style:normal'},field.busy ? null : field.wrong ? '!' : field.done ? icon('check') : field.required ? '!' : null);
  const fieldRow = field => h('button',{type:'button',click:() => on.reveal(field.i),title:field.full || (field.done ? 'Filled in. Press to look at it.' : 'Press to go there')},dotOf(field),h('span',{},field.label || 'A field without a name'));
  const counted = (name, count) => [`${name} `,h('span',{class:'soft',style:'font-weight:500'},count)];
  /** While AutoApply is filling in: everything on the page, as it goes. */
  function fieldList() {
    const part = (name, list) => list.length ? h('div',{},h('h3',{},...counted(name,`(${list.filter(field => field.done).length} of ${list.length} filled)`)),h('div',{class:'list'},...list.map(fieldRow))) : null;
    return h('div',{class:'stack'},part('Required',state.fields.filter(field => field.required)),part('Optional',state.fields.filter(field => !field.required)));
  }
  /** Afterwards: what waits for the applicant comes first, with its whole question. The rest is folded. */
  function openList() {
    const need = state.fields.filter(field => field.wrong || field.required && !field.done);
    const blank = state.fields.filter(field => !field.required && !field.done && !field.wrong), done = state.fields.filter(field => field.done && !field.wrong);
    const fold = (id, name, list) => {
      if (!list.length) return null;
      const box = h('details',{open:state.open[id] === true},h('summary',{'data-key':`fold-${id}`},icon('next'),h('span',{},...counted(name,`(${list.length})`))),h('div',{class:'list'},...list.map(fieldRow)));
      box.addEventListener('toggle',() => { state.open[id] = box.open; });
      return box;
    };
    return h('div',{class:'stack'},need.length ? h('div',{class:'list ask'},...need.map(fieldRow)) : null,fold('done','Filled in',done),fold('blank','Optional, left blank',blank));
  }
  const bigButton = (mark, label, press) => button([icon(mark),label],press,'p');
  function fillTab() {
    const {phase,info,message} = state;
    const parts = [];
    if (phase === 'load') return [h('p',{class:'soft'},'Opening your details…')];
    if (phase === 'away') return [h('section',{class:'part done'},h('span',{class:'big'},icon('person')),h('h2',{},'Sign in to AutoApply'),h('p',{class:'soft'},'Your details are kept in this browser. Sign in once and the panel fills in forms from them.'),button('Open AutoApply',on.site,'p'),button('I signed in',on.again))];
    if (phase === 'sent') return sentTab();
    if (state.notice) parts.push(h('div',{class:'note'},icon('info'),h('div',{},h('b',{},'Filling in this page'),h('span',{class:'soft'},state.notice))));
    if (message) parts.push(h('div',{class:`note ${message.warn ? 'warn' : ''}`,role:'status'},icon(message.warn ? 'alert' : 'info'),h('div',{style:'flex:1;min-width:0'},message.title ? h('b',{},message.title) : null,h('span',{},message.text || ''),message.actions ? h('div',{class:'stack',style:'margin-top:9px'},...message.actions.map(([label,press,main]) => button(label,press,main ? 'p' : ''))) : null)));
    if (info?.job?.applied && phase !== 'filling' && !state.begun) parts.push(h('div',{class:'note warn'},icon('info'),h('div',{},h('b',{},'You applied to this one'),h('span',{},`On ${new Date(info.job.applied).toLocaleDateString()}. Send it again only if the employer asked.`))));
    parts.push(jobCard());
    if (phase === 'posting') parts.push(bigButton('bolt','Start application',on.start));
    if (phase === 'form' && !state.begun) parts.push(bigButton('bolt','Autofill this page',on.fill));
    if (phase === 'none') parts.push(h('p',{class:'soft'},'No application form on this page yet. Open the form, or press Apply on the page.'));
    if (phase === 'filling') parts.push(h('section',{class:'part stack'},h('div',{class:'row'},h('h2',{class:'g'},state.step || 'Filling in this page…'),h('button',{type:'button',class:'ib',title:'Stop','aria-label':'Stop',click:on.stop},icon('stop'))),h('div',{class:'bar'},h('i',{style:`width:${state.part || 8}%`})),h('small',{class:'soft'},state.fields.length ? `${state.fields.length} fields on this page` : 'Looking for questions…'),fieldList()));
    if (phase === 'form' && state.begun) {
      const wrong = state.fields.filter(field => field.wrong).length, open = state.fields.filter(field => field.required && !field.done).length;
      const title = open ? open === 1 ? '1 question needs you' : `${open} questions need you` : wrong ? `Check ${wrong === 1 ? 'one answer' : `${wrong} answers`}` : state.review ? 'Ready to send' : state.fields.length ? 'This page is filled in' : 'Nothing to fill in here';
      const text = open || wrong ? 'Press one to go to it on the page.' : state.review ? 'Look over your answers on the page, then submit. They are kept in your tracker.' : '';
      parts.push(h('section',{class:'part stack'},h('div',{class:'row'},h('h2',{class:'g'},title),state.review ? null : link(state.fields.some(field => !field.done) ? 'Fill the rest' : 'Fill again',on.fill)),text ? h('p',{class:'soft',style:'font-size:13px'},text) : null,openList(),
        info?.settings ? h('label',{class:'row',style:'font-size:13px;cursor:pointer'},h('input',{type:'checkbox',checked:state.keep !== false,change:event => on.keep(event.target.checked)}),h('span',{},'Use my answers here for the next form')) : null));
    }
    parts.push(resumeCard(),letterRow());
    if (state.begun) parts.push(h('p',{style:'text-align:center'},link('I already submitted this one',on.applied)));
    return parts;
  }
  function sentTab() {
    const list = state.next || [];
    return [h('section',{class:'done',style:'padding:18px 4px 4px'},h('span',{class:'big'},icon('check')),h('h2',{},'Application submitted!'),h('p',{class:'soft'},`${state.job.title || 'It'} is in your tracker.`)),
      list.length ? h('h3',{},'Next in your tracker') : null,...list.map(job => h('section',{class:'part'},h('div',{class:'job'},h('span',{class:'mark'},letters(job.company)),h('div',{},h('b',{},job.title),h('small',{},[job.company,job.location].filter(Boolean).join(' · ')))),h('a',{class:'b p',style:'margin-top:11px',href:job.url},'Open application'))),
      button('Go to your tracker',on.tracker)];
  }
  function scoreTab() {
    const {fit,tailors} = state.info || {};
    if (!fit) return [h('div',{class:'note'},icon('info'),h('span',{},'The score needs the text of the posting. Open the job’s own page first, then come back to the form.')),resumeCard()];
    return [h('section',{class:'part',style:'display:grid;gap:12px;justify-items:center;text-align:center'},ring(fit.percent),h('div',{},h('h2',{},fit.percent >= 65 ? 'Strong résumé match' : fit.percent >= 40 ? 'Fair résumé match' : 'Low résumé match'),h('p',{class:'soft'},fitText(fit))),tailors && !state.info.resume?.tailored ? button([icon('spark'),state.working === 'tailor' ? 'Making it…' : 'Tailor résumé'],on.tailor,'p',{disabled:state.working === 'tailor'}) : null),
      fit.missing.length ? h('section',{class:'part'},h('h3',{},'Not on your résumé'),h('p',{class:'soft',style:'margin-bottom:9px;font-size:13px'},'Press what you do have. It is added to your profile.'),h('div',{class:'chips'},...fit.missing.slice(0,14).map(word => h('button',{type:'button',class:'chip',title:word.near ? `Your résumé says ${word.near}` : 'I have this',click:() => on.have(word)},`＋ ${word.name}`)))) : null,
      fit.have.length ? h('section',{class:'part'},h('h3',{style:'margin-bottom:9px'},'On your résumé'),h('div',{class:'chips'},...fit.have.slice(0,20).map(name => h('span',{class:'chip on'},icon('check'),name)))) : null];
  }
  const profileTab = () => state.info?.copy ? [h('p',{class:'soft',style:'font-size:13px'},'Press a line to copy it.'),h('div',{},...state.info.copy.map((row,i) => h('button',{type:'button',class:'copy',click:() => on.copy(row.value,i)},h('div',{class:'g'},h('small',{class:'soft'},row.label),h('b',{},row.value)),state.copied === i ? icon('check') : icon('copy')))),button('Edit my profile',on.profile)] : fillTab();
  function reportTab() {
    const area = h('textarea',{rows:6,maxlength:3000,placeholder:'What did you expect, and what happened?','aria-label':'What went wrong?'},state.report);
    area.addEventListener('input',() => { state.report = area.value; });
    return [h('h2',{},'What went wrong?'),area,h('p',{class:'soft',style:'font-size:13px'},'The address of this page is sent with it. Not your profile, résumé or answers.'),button('Submit report',() => on.report(state.report),'p'),button('Back',() => set({tab:'fill'}))];
  }

  // ---- drawing ----
  function draw() {
    const main = root.querySelector('main'), top = main?.scrollTop || 0, before = root.activeElement?.dataset?.key;
    // The edge is being dragged. Everything else can wait.
    if (root.querySelector('.grip.on')) return void (last = '');
    if (card) {
      const {title = '',text = '',fine = '',actions = []} = state.auto || {};
      root.replaceChildren(h('section',{class:'box card',role:'dialog','aria-label':'AutoApply'},h('header',{},h('span',{class:'brand'},icon('logo'),'AutoApply'),h('button',{type:'button',class:'ib','aria-label':state.folded ? 'Expand AutoApply' : 'Minimise AutoApply','aria-expanded':String(!state.folded),click:() => set({folded:!state.folded})},state.folded ? '+' : '–')),
        state.folded ? null : h('div',{role:'status','aria-live':'polite',style:'display:grid;gap:9px;padding:0 16px 15px'},h('b',{},title),text ? h('p',{},text) : null,fine ? h('small',{class:'soft'},fine) : null,actions.length ? h('div',{class:'row'},...actions.map(([label,press,first]) => button(label,press,first ? 'p' : ''))) : null)));
      return;
    }
    push(!state.folded);
    if (state.folded) {
      const open = state.fields.filter(field => field.required && !field.done).length;
      root.replaceChildren(h('button',{type:'button',class:'edge',title:'Open AutoApply','aria-label':'Open AutoApply',click:() => fold(false)},icon('logo'),state.begun && open ? h('span',{class:'n'},String(open)) : null));
      return;
    }
    const tab = (id, name, label) => h('button',{type:'button',role:'tab','aria-selected':String(state.tab === id),click:() => set({tab:id})},icon(name),label);
    const body = {score:scoreTab,profile:profileTab,report:reportTab}[state.tab] || fillTab;
    const {foot} = state;
    root.replaceChildren(h('section',{class:'box dock',role:'complementary','aria-label':'AutoApply'},grip(),
      h('header',{},h('span',{class:'brand'},icon('logo'),'AutoApply'),h('button',{type:'button',class:'ib',title:'Report a problem','aria-label':'Report a problem',click:() => set({tab:'report'})},icon('flag'),h('span',{class:'t'},'Report')),h('button',{type:'button',class:'ib',title:'Settings','aria-label':'Settings',click:on.settings},icon('gear')),h('button',{type:'button',class:'ib',title:'Hide','aria-label':'Hide the panel',click:() => fold(true)},icon('next'))),
      state.phase === 'away' ? null : h('div',{class:'tabs',role:'tablist'},tab('fill','fill','Autofill'),tab('score','target','Résumé score'),tab('profile','person','Profile')),
      h('main',{},...body().filter(Boolean)),
      foot && state.tab === 'fill' ? h('footer',{},foot.hint ? h('p',{},foot.hint) : null,button([foot.label,foot.disabled ? null : icon('next')],() => on.forward(foot.kind),'p',{disabled:!!foot.disabled})) : null));
    const now = root.querySelector('main');
    if (now) now.scrollTop = top;
    if (before) root.querySelector(`[data-key="${before}"]`)?.focus({preventScroll:true});
  }
  let last = '';
  function set(next) {
    Object.assign(state,next);
    // The page is looked at again and again. Draw only what can be seen to change.
    const mark = JSON.stringify(state,(key,value) => typeof value === 'function' ? undefined : value);
    if (mark === last && host.isConnected) return;
    if (state.tab === 'report' && last && !('tab' in next) && root.activeElement?.tagName === 'TEXTAREA') return;
    last = mark;
    if (!host.isConnected) document.documentElement.append(host);
    draw();
  }
  function fold(folded) {
    set({folded});
    on.fold?.(folded);
  }
  function close() {
    push(false);
    host.remove();
  }
  /** The page changed. A bar along its edge may be a new one. */
  const refit = () => { if (pushed && !state.folded) tuck(true); };
  return {set,state,fold,close,refit,host};
}
