// Runs on the common hiring systems. It only looks whether this is the page of one job, and then
// asks for the side panel. Nothing is read from the page or sent anywhere before that.
(() => {
  if (globalThis.autoApplyLook || window.top !== window) return;
  globalThis.autoApplyLook = true;
  const PAGES = [
    [/greenhouse\.io$/,/\/jobs\/\d+|\/embed\/job_app/],[/lever\.co$/,/^\/[^/]+\/[\da-f]{8}-[\da-f-]{27}/],[/ashbyhq\.com$/,/^\/[^/]+\/[\da-f]{8}-[\da-f-]{27}/],
    [/workable\.com$/,/\/j\/[A-Z\d]+/i],[/smartrecruiters\.com$/,/^\/[^/]+\/\d{6,}|\/oneclick-ui\//],[/myworkday(?:jobs|site)\.com$/,/\/job\/|\/apply/],[/icims\.com$/,/\/jobs\/\d+/],
    [/recruitee\.com$/,/\/o\/[^/]+/],[/careers-page\.com$/,/\/job\//],[/jobvite\.com$/,/\/job\/|\/apply/],[/bamboohr\.com$/,/\/careers\/\d+|\/jobs\/view/],[/teamtailor\.com$/,/\/jobs\/\d+/],
    [/breezy\.hr$/,/\/p\//],[/applytojob\.com$/,/\/apply\/[A-Za-z\d]{6,}/]
  ];
  const isJob = () => PAGES.some(([host,path]) => host.test(location.hostname) && path.test(location.pathname)) || /[?&]gh_jid=\d+/.test(location.search);
  let told = '';
  function look() {
    // After an update the old copy of this script stays on the page. It stops.
    if (!chrome.runtime?.id) return clearInterval(timer);
    const here = location.origin + location.pathname;
    if (document.hidden || here === told || !isJob()) return;
    told = here;
    chrome.runtime.sendMessage({from:'guide'}).catch(() => {});
  }
  // Several of these sites change pages without loading a new one.
  const timer = setInterval(look,1200);
  look();
})();
