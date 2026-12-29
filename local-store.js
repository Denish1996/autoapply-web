// The site owns no application server. IndexedDB is the source of truth, including
// across tabs. Files are separate so a progress update never copies a résumé.
const Desk = (() => {
  const accountKey = 'aa.signed-in-account';
  let uid;
  let opening;
  let channel;
  let enabled = false;
  const name = () => `AutoApply.account.v1.${uid}`;
  const pref = key => `aa.account.${uid}.${key}`;
  function bind(id) {
    if (!/^[a-f0-9-]{36}$/i.test(id) || uid && id !== uid) throw new Error('Sign in again to change accounts.');
    uid = id;
    localStorage.setItem(accountKey,id);
    enabled = true;
    if (!channel && typeof BroadcastChannel === 'function') channel = new BroadcastChannel(name());
  }
  function permitted() {
    return enabled && localStorage.getItem(accountKey) === uid;
  }
  function close(clear = false) {
    enabled = false;
    if (clear && localStorage.getItem(accountKey) === uid) localStorage.removeItem(accountKey);
  }
  function requireAccount() {
    if (!permitted()) throw new Error('Sign in again to access device data.');
  }
  const key = () => crypto.randomUUID();
  const fileKey = (owner, id) => [owner, id];

  function open() {
    requireAccount();
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(name(), 1);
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
    requireAccount();
    return new Promise((resolve, reject) => {
      const request = get(db.transaction(store).objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  const get = id => read('people', store => store.get(id));
  const list = () => read('people', store => store.getAll());
  const file = (id, resume) => read('files', store => store.get(fileKey(id, resume)));
  // One small value kept beside the files, never inside a profile, backup or message.
  const secret = id => read('files', store => store.get(fileKey('vault',id)));
  async function keepSecret(id, value) {
    const db = await open();
    requireAccount();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files','readwrite');
      const files = tx.objectStore('files');
      if (value === undefined) files.delete(fileKey('vault',id));
      else files.put(value,fileKey('vault',id));
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Could not save on this device.'));
    });
  }
  function blank(id = key()) {
    return {
      id, revision:0, profile:{location:{},links:{}}, answers:[], resumes:[],
      search:{keywords:[],titleExclude:[],skipCompanies:[],minScore:70,dailyCap:10,places:[],levels:[],categories:[],types:[],workplace:[]},
      jobs:[], hidden:[], batch:[], stopped:false, settingsRevision:0
    };
  }
  // Read, check and commit as one transaction. The update callback is synchronous.
  // In particular, never start a POST until the 'sending' marker is durable.
  async function change(id, update, {create=false, erase=false, blobs=false}={}) {
    const db = await open();
    requireAccount();
    const scopes = blobs || erase ? ['people','files'] : ['people'];
    const result = await new Promise((resolve, reject) => {
      const tx = db.transaction(scopes,'readwrite',{durability:'strict'});
      const people = tx.objectStore('people');
      const request = people.get(id);
      let saved;
      let error;
      request.onsuccess = () => {
        try {
          requireAccount();
          const person = request.result || (create && blank(id));
          if (!person) throw new Error('This device profile no longer exists. Reload the page.');
          const storage = {
            put: (resume, blob) => tx.objectStore('files').put(blob,fileKey(id,resume)),
            remove: resume => tx.objectStore('files').delete(fileKey(id,resume))
          };
          if (erase) {
            for (const item of person.resumes) storage.remove(item.id);
            storage.remove('contacts');
            for (const {id:job,cv,sent,given} of person.jobs) for (const kept of [cv?.key,sent?.key,given && `given-${job}`]) if (kept) storage.remove(kept);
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
    if (result && permitted()) {
      channel?.postMessage({id, revision:result.revision});
      window.dispatchEvent(new CustomEvent('desk:change',{detail:result}));
    }
    return result;
  }
  function current() {
    try { return permitted() ? localStorage.getItem(pref('person')) : null; }
    catch { return null; }
  }
  function select(id) {
    requireAccount();
    localStorage.setItem(pref('person'),id);
  }
  async function first(email) {
    const id = current();
    const all = await list();
    const person = all.find(p => p.id === id) || all.find(p => p.profile.email?.toLowerCase() === email.toLowerCase()) ||
      all[0] || await change('primary',p => { if (!p.revision) p.profile.email = email; }, {create:true});
    select(person.id);
    return person;
  }
  function listen(callback) {
    const message = event => { if (permitted()) callback(event.data.id); };
    const storage = event => { if (event.key === pref('person') && permitted()) callback(event.newValue); };
    channel?.addEventListener('message',message);
    window.addEventListener('storage',storage);
    return () => {
      channel?.removeEventListener('message',message);
      window.removeEventListener('storage',storage);
    };
  }
  // The intermediate release's unscoped store is not shown to signed-in users.
  // Copy only records matching this confirmed login email, leaving originals intact.
  async function priorDevice(email) {
    const legacy = await new Promise((resolve,reject) => {
      const request = indexedDB.open('AutoApply.web.v2');
      request.onupgradeneeded = () => request.transaction.abort();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => request.error?.name === 'AbortError' ? resolve(null) : reject(request.error);
    });
    if (!legacy) return [];
    const query = (name, get) => new Promise((resolve,reject) => {
      const request = get(legacy.transaction(name).objectStore(name));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const people = await query('people',store => store.getAll());
      const matches = people.filter(person => person.profile?.email?.trim().toLowerCase() === email.trim().toLowerCase());
      return await Promise.all(matches.map(async person => ({person, files:await Promise.all(person.resumes.map(async resume => ({
        resume, blob:await query('files',store => store.get(fileKey(person.id,resume.id)))
      })))})));
    } finally { legacy.close(); }
  }
  return {bind, close, permitted, accountKey, pref, blank, change, first, get, file, secret, keepSecret, key, list, current, select, listen, priorDevice};
})();
