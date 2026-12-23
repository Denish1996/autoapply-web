// The password for new employer accounts, when the applicant chooses to keep one.
// It is encrypted with a key this browser will not export, stays in this browser's
// storage, and is left out of profiles and backups. AutoApply's own sign-in never
// reads it back.
const Vault = (() => {
  const choice = 'aa.employer-password';
  let held = null;
  /** Typed at sign-in. Kept in memory until the account is confirmed. */
  function hold(email, password, keep) {
    held = {email:email.trim().toLowerCase(),password,keep};
    store.set(choice,keep ? 'on' : 'off');
  }
  const wanted = () => store.get(choice) !== 'off';
  async function key() {
    const saved = await Desk.secret('key');
    if (saved) return saved;
    const made = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    await Desk.keepSecret('key',made);
    return made;
  }
  async function save(password) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(password));
    await Desk.keepSecret('employer',{iv,data});
  }
  const clear = () => Desk.keepSecret('employer');
  const has = async () => !!await Desk.secret('employer');
  async function read() {
    const sealed = await Desk.secret('employer');
    if (!sealed) return '';
    try {
      return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.iv},await key(),sealed.data));
    } catch { return ''; }
  }
  /** Runs once the signed-in account is known and its storage is open. */
  async function settle(email) {
    const typed = held;
    held = null;
    if (!typed || typed.email !== String(email || '').trim().toLowerCase()) return;
    if (typed.keep) await save(typed.password);
    else await clear();
  }
  return {hold,wanted,save,clear,has,read,settle,drop:() => { held = null; }};
})();
