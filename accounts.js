// Supabase Auth is used only for accounts and the existing read-only backup.
// The browser sends neither queue tasks nor employer submissions to Supabase.
const Account = (() => {
  const sessionKey = 'aa.auth.v1';
  const signedOutKey = 'aa.auth.signed-out';
  const project = 'https://jdutqshpzradjktoiwfh.supabase.co';
  const dashboard = `https://supabase.com/dashboard/project/${new URL(project).hostname.split('.')[0]}/auth/users`;
  let client;
  let identity;
  let version = 0;
  let ready;
  let locked;
  let working = false;
  let recovering = false;
  const panel = () => $('#signin');
  const active = owner => identity?.id === owner && !working && !recovering;
  function claims(user) {
    if (!user?.email_confirmed_at || typeof user.email !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(user.id) || Date.parse(user.banned_until) > Date.now()) return null;
    const role = user.app_metadata?.autoapply_role === 'admin' ? 'admin' : 'member';
    return {id:user.id,email:user.email,role};
  }
  function message(text, error = false) {
    const status = $('#authStatus');
    if (status) {
      status.textContent = text;
      status.classList.toggle('auth-error',error);
    }
  }
  function show(mode = 'login', email = '', notice = '') {
    const login = mode === 'login';
    const reset = mode === 'forgot';
    const recovery = mode === 'recover';
    panel().hidden = false;
    const heading = login ? 'Sign in to AutoApply' : reset ? 'Reset your password' : recovery ? 'Choose a new password' : 'AutoApply';
    panel().innerHTML = `<section class="card auth-card" aria-labelledby="authHeading"><div class="auth-brand">${ICON.applications} AutoApply</div>
      <h1 id="authHeading">${heading}</h1>
      ${login ? '<p class="muted">Sign in with your existing account to open your profiles and queue.</p>' : ''}
      ${reset ? '<p class="muted">Open the reset link on this device and in the same browser.</p>' : ''}
      ${mode === 'wait' ? '<p class="muted" id="authStatus" role="status"></p>' : `<form id="authForm">
        ${recovery ? '' : `<label class="f"><span>Email</span><input type="email" id="authEmail" autocomplete="username" value="${esc(email)}" required maxlength="254"></label>`}
        ${reset ? '' : `<label class="f"><span>${recovery ? 'New password' : 'Password'}</span><input type="password" id="authPassword" autocomplete="${recovery ? 'new-password' : 'current-password'}" ${recovery ? 'minlength="8"' : ''} required></label>`}
        <button class="btn primary" id="authSubmit">${login ? 'Sign in' : reset ? 'Send reset link' : 'Update password'}</button>
        <p id="authStatus" role="status" aria-live="polite"></p></form>
        ${recovery ? '' : `<button type="button" class="auth-link" id="authToggle">${login ? 'Forgot password?' : 'Back to sign in'}</button>`}`}
    </section>`;
    message(notice);
    if (mode === 'wait') return;
    $('#authToggle')?.addEventListener('click',()=>show(login ? 'forgot' : 'login',$('#authEmail').value));
    $('#authForm').onsubmit = async event => {
      event.preventDefault();
      const btn = $('#authSubmit');
      const address = $('#authEmail')?.value.trim();
      const secret = $('#authPassword');
      const password = secret?.value;
      if (!navigator.onLine) return message('Reconnect and try again.',true);
      btn.disabled = true;
      try {
        if (login) {
          message('Signing in…');
          const {data,error} = await client.auth.signInWithPassword({email:address,password});
          if (error) {
            if (error.status === 429) throw new Error('Too many attempts. Wait a moment and try again.');
            if (error.status >= 500 || !error.status) throw new Error('Sign-in is temporarily unavailable. Try again shortly.');
            throw new Error('Could not sign in. Check your email and password or use Forgot password.');
          }
          localStorage.removeItem(signedOutKey);
          dispatch('SIGNED_IN',data.session);
        } else if (reset) {
          const {error} = await client.auth.resetPasswordForEmail(address,{redirectTo:new URL('./',location.href).href});
          if (error?.status === 429) throw new Error('Too many reset requests. Wait before trying again.');
          if (error) throw new Error('Could not send a reset link right now. Try again later.');
          message('If that email has an account, check its inbox for a reset link.');
        } else {
          const {error} = await client.auth.updateUser({password});
          if (error) throw new Error('Could not update that password. Use a new password or request a new link.');
          await signOut('Password updated. Sign in with your new password.');
        }
      } catch (error) { message(error.message,true); }
      finally {
        if (secret) secret.value = '';
        btn.disabled = false;
      }
    };
  }
  function deactivate(clear) {
    identity = null;
    locked(clear);
  }
  async function signOut(notice = 'Signed out.') {
    if (working) return;
    working = true;
    ++version;
    localStorage.setItem(signedOutKey,'yes');
    deactivate(true);
    show('wait','','Signing out…');
    try { await client.auth.signOut({scope:'local'}); }
    catch { /* Clear this browser even if the provider is offline. */ }
    finally {
      localStorage.removeItem(sessionKey);
      localStorage.removeItem(`${sessionKey}-code-verifier`);
      localStorage.removeItem(`${sessionKey}-user`);
      localStorage.removeItem('aa.token');
      localStorage.removeItem('aa.sb');
      working = false;
      recovering = false;
      show('login','',notice);
    }
  }
  async function accept(event, session, current) {
    if (working || current !== version) return;
    if (event !== 'PASSWORD_RECOVERY' && localStorage.getItem(signedOutKey)) {
      if (identity || S.account) deactivate(false);
      if (!recovering) show('login');
      return;
    }
    if (!session) {
      const hadIdentity = !!identity;
      if (hadIdentity) deactivate(event === 'SIGNED_OUT');
      if (!recovering) show('login','',navigator.onLine ? '' : 'Reconnect to sign in. Your queue is saved.');
      return;
    }
    if (recovering && event !== 'PASSWORD_RECOVERY') return;
    if (!navigator.onLine) {
      if (!identity) show('login','','Reconnect to sign in. Your queue is saved.');
      return;
    }
    const {data,error} = await client.auth.getUser(session.access_token);
    if (current !== version || working) return;
    const account = claims(data?.user);
    if (error || !account) {
      if (!error || [401,403].includes(error.status)) {
        await signOut('Sign in with a confirmed AutoApply account.');
      } else if (!identity) {
        show('login','','Could not reach sign-in. Please try again.');
      }
      return;
    }
    if (event === 'PASSWORD_RECOVERY') {
      recovering = true;
      deactivate(false);
      show('recover');
      return;
    }
    identity = account;
    if (!S.account) show('wait','','Opening your saved profiles…');
    await ready(account, () => active(account.id));
  }
  function dispatch(event, session) {
    if (working || recovering && event !== 'PASSWORD_RECOVERY') return;
    if (event === 'PASSWORD_RECOVERY') {
      recovering = true;
      if (identity || S.account) deactivate(false);
    }
    const current = ++version;
    setTimeout(() => accept(event, session, current).catch(() => {
      if (current === version && !S.user) show('login','','Could not open your account. Try again.');
    }),0);
  }
  async function start(onReady, onLock) {
    ready = onReady;
    locked = onLock;
    show('wait','','Checking sign-in…');
    let config;
    try {
      const response = await fetch('./config.json',{credentials:'omit',signal:AbortSignal.timeout(12000)});
      config = (await response.json()).supabase;
      if (config?.url !== project || !config.anonKey) throw new Error('Invalid sign-in configuration.');
    } catch {
      return show('wait','','Reconnect and reload AutoApply to sign in. Your device data is unchanged.');
    }
    client = supabase.createClient(config.url,config.anonKey,{
      auth:{flowType:'pkce',storageKey:sessionKey,detectSessionInUrl:true},
      global:{fetch:(input,options = {}) => fetch(input,{...options, cache:'no-store',
        signal:AbortSignal.any([AbortSignal.timeout(16000),...(options.signal ? [options.signal] : [])])})}
    });
    client.auth.onAuthStateChange(dispatch);
    window.addEventListener('online',async () => {
      if (identity || recovering || working) return;
      const {data} = await client.auth.getSession();
      dispatch('INITIAL_SESSION',data.session);
    });
    window.addEventListener('storage',event => {
      const loggingOut = event.key === signedOutKey && event.newValue;
      const changedAccount = event.key === Desk.accountKey && S.account && event.newValue !== S.account.id;
      if (!loggingOut && !changedAccount) return;
      ++version;
      deactivate(false);
      show('login');
    });
  }
  async function copies() {
    const owner = identity?.id;
    if (!owner || !active(owner)) throw new Error('Sign in to restore your backups.');
    const {data,error} = await client.from('autoapply_mirror')
      .select('workspace,key,data,updated_at').in('key',['summary','feed:saved','jobs:applications'])
      .abortSignal(AbortSignal.timeout(14000));
    if (error || !active(owner)) throw new Error('Could not load authorized backups. Try again on Device data.');
    return data;
  }
  return {start, signOut, copies, active, claims, dashboard};
})();
actions.signOut = () => Account.signOut();
