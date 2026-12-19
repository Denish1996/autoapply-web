// The site owns no application server. IndexedDB is the source of truth, including
// across tabs. Files are separate so a progress update never copies a résumé.
const Desk = (() => {
  const name = 'AutoApply.web.v2';
  const selected = 'aa.v2.person';
  let opening;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null;
  const key = () => crypto.randomUUID();
  const fileKey = (owner, id) => [owner, id];

  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('people', {keyPath:'id'});
        db.createObjectStore('files');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
    return opening;
  }
  async function read(store, get) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = get(db.transaction(store).objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  const get = id => read('people', store => store.get(id));
  const list = () => read('people', store => store.getAll());
  const file = (id, resume) => read('files', store => store.get(fileKey(id, resume)));
  function blank(id = key()) {
    return {
      id, revision:0, profile:{location:{},links:{}}, answers:[], resumes:[],
      search:{keywords:[],titleExclude:[],skipCompanies:[],minScore:70,dailyCap:10},
      jobs:[], hidden:[], batch:[], stopped:false, settingsRevision:0
    };
  }
  // Read, check and commit as one transaction. The update callback is synchronous.
  // In particular, never start a POST until the 'sending' marker is durable.
  async function change(id, update, {create=false, erase=false, blobs=false}={}) {
    const db = await open();
    const scopes = blobs || erase ? ['people','files'] : ['people'];
    const result = await new Promise((resolve, reject) => {
      const tx = db.transaction(scopes,'readwrite',{durability:'strict'});
      const people = tx.objectStore('people');
      const request = people.get(id);
      let saved;
      let error;
      request.onsuccess = () => {
        try {
          const person = request.result || (create && blank(id));
          if (!person) throw new Error('This device profile no longer exists. Reload the page.');
          const storage = {
            put: (resume, blob) => tx.objectStore('files').put(blob,fileKey(id,resume)),
            remove: resume => tx.objectStore('files').delete(fileKey(id,resume))
          };
          if (erase) {
            for (const item of person.resumes) storage.remove(item.id);
            people.delete(id);
            saved = {id, erased:true};
          } else {
            const value = update(person,storage);
            if (value === false) return;
            if (value?.then) throw new Error('Invalid asynchronous device update');
            person.revision++;
            people.put(person);
            saved = person;
          }
        } catch (cause) {
          error = cause;
          tx.abort();
        }
      };
      tx.onabort = () => reject(error || tx.error || new Error('Could not save changes on this device.'));
      tx.oncomplete = () => resolve(saved);
    });
    if (result) {
      channel?.postMessage({id, revision:result.revision});
      window.dispatchEvent(new CustomEvent('desk:change',{detail:result}));
    }
    return result;
  }
  function current() {
    try { return localStorage.getItem(selected); }
    catch { return null; }
  }
  function select(id) {
    localStorage.setItem(selected,id);
  }
  async function first() {
    const id = current();
    const all = await list();
    const person = all.find(p => p.id === id) || all[0] || await change('primary',()=>{}, {create:true});
    select(person.id);
    return person;
  }
  function listen(callback) {
    channel?.addEventListener('message',event => callback(event.data.id));
    window.addEventListener('storage',event => {
      if (event.key === selected) callback(event.newValue);
    });
  }
  return {blank, change, first, get, file, key, list, current, select, listen};
})();
