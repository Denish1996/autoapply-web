// Runs only on the AutoApply website. Passes messages between that page and the extension.
(() => {
  if (globalThis.autoApplyPage) return;
  globalThis.autoApplyPage = true;
  const waiting = new Map();
  // After an update the old copy of this script stays on the page. It keeps quiet.
  const alive = () => !!chrome.runtime?.id;
  const tell = message => window.postMessage({autoapplyExtension:1,...message},location.origin);
  window.addEventListener('message',async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.autoapplySite !== 1 || !alive()) return;
    const {type,id,data} = event.data;
    if (type === 'reply') {
      waiting.get(id)?.(data);
      waiting.delete(id);
      return;
    }
    let result;
    try { result = await chrome.runtime.sendMessage({...data,from:'site',type}); }
    catch { result = {error:'gone'}; }
    if (alive()) tell({type:'done',id,data:result});
  });
  chrome.runtime.onMessage.addListener((message,sender,respond) => {
    if (message.type === 'info') tell({type:'info',data:message.info});
    if (message.type !== 'ask') return;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      waiting.delete(id);
      respond({away:true});
    },25000);
    waiting.set(id,data => {
      clearTimeout(timer);
      respond(data);
    });
    tell({type:'ask',id,data:message});
    return true;
  });
  chrome.runtime.sendMessage({from:'site',type:'info'}).then(info => tell({type:'info',data:info})).catch(() => {});
})();
