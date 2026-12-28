// Supabase Auth is used only for accounts and the existing read-only backup.
// The browser sends neither queue tasks nor employer submissions to Supabase.
const Account = (() => {
  const sessionKey = 'aa.auth.v1';
  const signedOutKey = 'aa.auth.signed-out';
  const project = 'https://jdutqshpzradjktoiwfh.supabase.co';
  const board = `https://supabase.com/dashboard/project/${new URL(project).hostname.split('.')[0]}`;
  const dashboard = `${board}/auth/users`;
  const sql = `${board}/sql/new`;
  let client;
  let identity;
  let version = 0;
  let ready;
  let locked;
  let working = false;
  let recovering = false;
  let notice = '';
  const panel = () => $('#signin');
  const active = owner => identity?.id === owner && !working && !recovering;
  function claims(user) {
    if (!user?.email_confirmed_at || typeof user.email !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(user.id) || Date.parse(user.banned_until) > Date.now()) return null;
    const role = user.app_metadata?.autoapply_role === 'admin' ? 'admin' : 'member';
    const until = Date.parse(user.app_metadata?.autoapply_plan_until);
    return {id:user.id,email:user.email,role,...(until > Date.now() ? {plan:true} : {})};
  }
  function message(text, error = false) {
    const status = $('#authStatus');
    if (status) {
      status.textContent = text;
      status.classList.toggle('auth-error',error);
    }
  }
  const siteLink = () => new URL('./',location.href).href;
  // A confirmation or reset link that failed returns here with the reason in the address.
  function linkProblem() {
    const params = new URLSearchParams(`${location.search.slice(1)}&${location.hash.slice(1)}`);
    if (!params.has('error') && !params.has('error_code')) return '';
    history.replaceState(null,'',location.pathname);
    return params.get('error_code') === 'otp_expired'
      ? 'That email link expired or was already used. Try signing in, or request a new link.'
      : 'That email link could not be used. Try signing in, or request a new link.';
  }
  const pages = {
    login:{title:'Sign in',lead:'Use your AutoApply email and password.',action:'Sign in'},
    join:{title:'Create your account',lead:'One account for your profile, résumé and applications.',action:'Create account'},
    forgot:{title:'Reset your password',lead:'We’ll email you a link. Open it in this browser.',action:'Send reset link'},
    recover:{title:'Choose a new password',lead:'Use at least 8 characters.',action:'Update password'},
    confirm:{title:'Check your inbox',lead:'Open the confirmation link in this browser to finish. Look in spam if it isn’t there in a few minutes.',action:'Email me another link'}
  };
  function landing(card) {
    return `<div class="landing"><section class="intro"><div class="auth-brand">${LOGO} AutoApply</div>
      <h2>Your whole job search, <em>powered by one profile</em></h2>
      <ul><li>${ICON.matches}<span><b>Jobs matched to you</b>From employers’ own career sites, checked every day.</span></li>
        <li>${ICON.pilot}<span><b>Autopilot applies for you</b>With the right résumé, your answers and a letter for that job.</span></li>
        <li>${ICON.bookmark}<span><b>Everything in one tracker</b>From saved to offer, without a spreadsheet.</span></li>
        <li>${ICON.lock}<span><b>Private by design</b>Your résumé and answers stay in your browser.</span></li></ul></section>${card}</div>`;
  }
  function show(mode = 'login', email = '', notice = '') {
    panel().hidden = false;
    if (mode === 'wait') {
      panel().innerHTML = `<section class="auth-card waiting"><div class="auth-brand">${LOGO} AutoApply</div><p class="muted" id="authStatus" role="status"></p></section>`;
      return message(notice);
    }
    const page = pages[mode];
    const typed = mode === 'recover' || mode === 'join';
    const asksPassword = mode === 'login' || typed;
    const links = {login:[['forgot','Forgot password?'],['join','Create an account']],join:[['login','I already have an account']],
      forgot:[['login','Back to sign in']],confirm:[['login','Back to sign in']],recover:[]}[mode];
    panel().innerHTML = landing(`<section class="card auth-card" aria-labelledby="authHeading">
      <h1 id="authHeading">${page.title}</h1><p class="muted">${page.lead}</p>
      <form id="authForm">
        ${mode === 'recover' ? '' : `<label class="f"><span>Email</span><input type="email" id="authEmail" autocomplete="username" value="${esc(email)}" required maxlength="254" ${mode === 'confirm' ? 'readonly' : ''}></label>`}
        ${asksPassword ? `<label class="f"><span>${mode === 'recover' ? 'New password' : 'Password'}</span><span class="pw"><input type="password" id="authPassword" autocomplete="${typed ? 'new-password' : 'current-password'}" ${typed ? 'minlength="8" maxlength="72"' : ''} required><button type="button" class="eye" id="authShow" aria-label="Show password" aria-pressed="false">${ICON.eye}</button></span>
          ${typed ? '<small>At least 8 characters</small>' : ''}</label>
        ${mode === 'recover' ? '' : `<label class="check"><input type="checkbox" id="authReuse" ${Vault.wanted() ? 'checked' : ''}><span>Use this password for new employer accounts too<small>Kept encrypted in this browser, so AutoApply can fill employer sign-up pages. Change it any time in setup.</small></span></label>`}` : ''}
        <button class="btn ${mode === 'confirm' ? '' : 'primary'}" id="authSubmit">${page.action}</button>
        <p id="authStatus" role="status" aria-live="polite"></p></form>
      <div class="auth-links">${links.map(([to,label])=>`<button type="button" class="auth-link" data-auth="${to}">${label}</button>`).join('')}</div></section>`);
    message(notice);
    panel().querySelectorAll('[data-auth]').forEach(item=>{ item.onclick = () => show(item.dataset.auth,$('#authEmail')?.value || email); });
    const field = $('#authPassword');
    if (field) $('#authShow').onclick = event => {
      const visible = field.type === 'password';
      field.type = visible ? 'text' : 'password';
      event.currentTarget.innerHTML = visible ? ICON.eyeOff : ICON.eye;
      event.currentTarget.setAttribute('aria-pressed',String(visible));
      event.currentTarget.setAttribute('aria-label',visible ? 'Hide password' : 'Show password');
    };
    $('#authForm').onsubmit = async event => {
      event.preventDefault();
      const btn = $('#authSubmit');
      const address = $('#authEmail')?.value.trim();
      const password = field?.value;
      if (!navigator.onLine) return message('Reconnect and try again.',true);
      btn.disabled = true;
      message('One moment…');
      try {
        if (['login','join'].includes(mode)) Vault.hold(address,password,!!$('#authReuse')?.checked);
        await run[mode](address,password);
      }
      catch (error) {
        Vault.drop();
        message(error.message,true);
      }
      finally {
        if (field) field.value = '';
        btn.disabled = false;
      }
    };
  }
  const busy = error => error?.status === 429 ? new Error('Too many requests. Wait a few minutes and try again.') : null;
  const run = {
    async login(email, password) {
      const {data,error} = await client.auth.signInWithPassword({email,password});
      if (error?.code === 'email_not_confirmed') return show('confirm',email,'Confirm your email before signing in.');
      if (error) {
        if (error.status >= 500 || !error.status) throw new Error('Sign-in is temporarily unavailable. Try again shortly.');
        throw busy(error) || new Error('Could not sign in. Check your email and password or use Forgot password.');
      }
      localStorage.removeItem(signedOutKey);
      dispatch('SIGNED_IN',data.session);
    },
    async join(email, password) {
      const {data,error} = await client.auth.signUp({email,password,options:{emailRedirectTo:siteLink()}});
      if (error) {
        if (error.code === 'weak_password') throw new Error('Choose a stronger password.');
        if (error.code === 'signup_disabled') throw new Error('New accounts are closed right now. Ask your administrator.');
        if (/already/.test(error.code || '')) throw new Error('That email already has an account. Sign in or reset your password.');
        throw busy(error) || new Error('Could not create the account right now. Try again later.');
      }
      localStorage.removeItem(signedOutKey);
      if (data.session) return dispatch('SIGNED_IN',data.session);
      // The service answers the same way for an address that is already registered.
      show('confirm',email,'If you already have an account with this email, sign in instead.');
    },
    async confirm(email) {
      const {error} = await client.auth.resend({type:'signup',email,options:{emailRedirectTo:siteLink()}});
      if (error) throw busy(error) || new Error('Could not send another link right now. Try again later.');
      message('Sent. Use the newest email.');
    },
    async forgot(email) {
      const {error} = await client.auth.resetPasswordForEmail(email,{redirectTo:siteLink()});
      if (error) throw busy(error) || new Error('Could not send a reset link right now. Try again later.');
      message('If that email has an account, a reset link is on its way.');
    },
    async recover(email, password) {
      const {error} = await client.auth.updateUser({password});
      if (error) throw new Error('Could not update that password. Use a new password or request a new link.');
      await signOut('Password updated. Sign in with your new password.');
    }
  };
  /** Offline, the last confirmed account on this browser can still open its own saved data. */
  function offlineIdentity() {
    try {
      const user = JSON.parse(localStorage.getItem(sessionKey))?.user;
      if (localStorage.getItem(signedOutKey) || !user || user.id !== localStorage.getItem(Desk.accountKey)) return null;
      const known = claims(user);
      return known && {...known,role:'member',offline:true};
    } catch { return null; }
  }
  async function openOffline() {
    const saved = !identity && !recovering && !working && offlineIdentity();
    if (!saved) return false;
    identity = saved;
    await ready(saved, () => active(saved.id));
    return true;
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
    // Losing the connection is not signing out. The account is checked again on return.
    if (!navigator.onLine && event !== 'SIGNED_OUT' && !recovering) {
      if (!identity && !await openOffline()) show('login','','Reconnect to sign in. Your queue is saved.');
      return;
    }
    if (!session) {
      if (identity) deactivate(event === 'SIGNED_OUT');
      if (!recovering) show('login','',notice);
      notice = '';
      return;
    }
    if (recovering && event !== 'PASSWORD_RECOVERY') return;
    const {data,error} = await client.auth.getUser(session.access_token);
    if (current !== version || working) return;
    const account = claims(data?.user);
    if (error || !account) {
      if (!error || [401,403].includes(error.status)) {
        await signOut('Sign in with a confirmed AutoApply account.');
      } else if (!identity && !await openOffline()) {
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
    notice = linkProblem();
    if (!navigator.onLine) await openOffline();
    else show('wait','','Checking sign-in…');
    let config;
    try {
      const response = await fetch('./config.json',{credentials:'omit',signal:AbortSignal.timeout(12000)});
      const all = await response.json();
      config = all.supabase;
      Plans.use(all.plans);
      if (config?.url !== project || !config.anonKey) throw new Error('Invalid sign-in configuration.');
    } catch {
      return identity || show('wait','','Reconnect and reload AutoApply to sign in. Your device data is unchanged.');
    }
    client = supabase.createClient(config.url,config.anonKey,{
      auth:{flowType:'pkce',storageKey:sessionKey,detectSessionInUrl:true},
      global:{fetch:(input,options = {}) => fetch(input,{...options, cache:'no-store',
        signal:AbortSignal.any([AbortSignal.timeout(16000),...(options.signal ? [options.signal] : [])])})}
    });
    client.auth.onAuthStateChange(dispatch);
    window.addEventListener('online',async () => {
      if (identity && !identity.offline || recovering || working) return;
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
  /** Leaves a report for the administrator. False when the database has no place for it yet. */
  async function report(entry) {
    if (!identity || identity.offline || !navigator.onLine) throw new Error('Reconnect to send the report.');
    const {error,status} = await client.from('autoapply_reports').insert(entry).abortSignal(AbortSignal.timeout(14000));
    if (!error) return true;
    if (status === 404 || ['42P01','PGRST205'].includes(error.code)) return false;
    throw new Error('Could not send the report right now. Try again later.');
  }
  /** The administrator's list. Null when the table is not there. Others get nothing from the database. */
  async function reports() {
    if (identity?.role !== 'admin') return null;
    const {data,error} = await client.from('autoapply_reports').select('id,created_at,email,topic,message,context,done').order('done').order('id',{ascending:false}).limit(100).abortSignal(AbortSignal.timeout(14000));
    return error ? null : data;
  }
  async function settle(id, done) {
    const {error} = await client.from('autoapply_reports').update({done}).eq('id',id).abortSignal(AbortSignal.timeout(14000));
    if (error) throw new Error('Could not save that. Try again later.');
  }
  return {start, signOut, copies, active, claims, dashboard, sql, report, reports, settle};
})();
actions.signOut = () => Account.signOut();
