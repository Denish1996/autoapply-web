// Runs only on the AutoApply website. Passes messages between that page and the extension.
(() => {
  if (globalThis.autoApplyPage) return;
  globalThis.autoApplyPage = true;
  const waiting = new Map();
  // After an update the old copy of this script stays on the page. It keeps quiet.
  const alive = () => !!chrome.runtime?.id;
  const tell = message => window.postMessage({autoapplyExtension:1,...message},location.origin);
  const framed = window.top !== window;
  /** Hands a question to the page and waits for its answer. */
  function ask(data, done) {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      waiting.delete(id);
      done({away:true});
    },25000);
    waiting.set(id,reply => {
      clearTimeout(timer);
      done(reply);
    });
    tell({type:'ask',id,data});
  }
  window.addEventListener('message',async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.autoapplySite !== 1 || !alive()) return;
    const {type,id,data} = event.data;
    if (type === 'reply') {
      waiting.get(id)?.(data);
      waiting.delete(id);
      return;
    }
    if (framed) return;
    let result;
    try { result = await chrome.runtime.sendMessage({...data,from:'site',type}); }
    catch { result = {error:'gone'}; }
    if (alive()) tell({type:'done',id,data:result});
  });
  if (framed) {
    // The hidden page that answers while the website is not open. Only the extension can hold one
    // that sees this browser's saved profile, and only the extension is on the other end.
    if (location.pathname.endsWith('/copilot.html')) {
      const connect = () => {
        const port = chrome.runtime.connect({name:'copilot'});
        port.onMessage.addListener(({id,message}) => ask(message,reply => { try { port.postMessage({id,reply}); } catch { /* It went away. */ } }));
      };
      if (document.readyState === 'complete') connect();
      else window.addEventListener('load',connect,{once:true});
    }
    return;
  }
  chrome.runtime.onMessage.addListener((message,sender,respond) => {
    if (message.type === 'info') tell({type:'info',data:message.info});
    if (message.type !== 'ask') return;
    ask(message,respond);
    return true;
  });
  chrome.runtime.sendMessage({from:'site',type:'info'}).then(info => tell({type:'info',data:info})).catch(() => {});
})();
