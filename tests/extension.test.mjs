// The browser extension and the part of the site that answers it. Synthetic people, employers and emails only.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
function site(people = null) {
  const listeners = {}, answers = new Map();
  const window = {
    addEventListener: (type, callback) => { (listeners[type] ||= []).push(callback); },
    dispatchEvent: () => true,
    postMessage: message => { if (message.type === 'reply') answers.get(message.id)?.(message.data); }
  };
  const location = { origin: 'https://denish1996.github.io' };
  const document = { getElementById: () => null, addEventListener: () => {}, visibilityState: 'visible', hidden: false };
  const context = { document, URL, AbortSignal, Date, window, location, Event, CustomEvent, clearTimeout,
    setTimeout: (callback, ms) => setTimeout(callback, ms).unref(),
    navigator: { onLine: true }, Desk: { key: () => 'mock-key', current: () => null, permitted: () => !!people, get: async id => people?.[id], change: async () => ({}) }, Vault: {} };
  const api = runInNewContext(['country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js',
    'application-kit.js', 'form-answers.js', 'direct-apply.js', 'letter-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js', 'extension-link.js', 'device-queue.js'
  ].map(load).join('\n') + '\n({Extension,FormAnswers,Bridge,DeviceQueue})', context);
  const connect = origins => listeners.message.forEach(callback => callback({ source: window, origin: location.origin,
    data: { autoapplyExtension: 1, type: 'info', data: { version: '1.0.0', origins, gmail: false } } }));
  /** A question from an employer's page, the way the extension passes it on. */
  const ask = data => new Promise(done => {
    const id = `ask-${answers.size}`;
    answers.set(id, done);
    listeners.message.forEach(callback => callback({ source: window, origin: location.origin, data: { autoapplyExtension: 1, type: 'ask', id, data } }));
  });
  return { ...api, connect, ask };
}
const codes = runInNewContext(`${load('extension/codes.js')}\nCodes`, {});
const manifest = JSON.parse(load('extension/manifest.json'));
const person = (changes = {}) => ({ id: 'mock', stopped: false, oneClick: true, autoSubmit: true, search: { dailyCap: 10 }, jobs: [], resumes: [], answers: [], profile: {}, ...changes });
const job = (changes = {}) => ({ id: 'job', attempt: 'a', state: 'preparing', url: 'https://jobs.jobvite.com/mock/job/1', title: 'Analyst', company: 'Mock Co', ...changes });

test('the extension ships the same form engine as the site and only files that exist', () => {
  assert.equal(load('extension/engine.js'), load('autofill-engine.js'));
  assert.equal(manifest.manifest_version, 3);
  const files = [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons), ...manifest.content_scripts.flatMap(entry => entry.js), 'codes.js', 'runner.js', 'panel.js', 'offscreen.html'];
  for (const name of files) assert(existsSync(new URL(`../extension/${name}`, import.meta.url)), name);
  // The store does not accept code that is fetched or built at run time.
  for (const name of ['background.js', 'runner.js', 'panel.js', 'guide.js', 'engine.js', 'page.js', 'popup.js', 'codes.js']) {
    assert(!/\beval\(|new Function\(|import\(|createElement\(['"]script/.test(load(`extension/${name}`)), name);
  }
  assert(!manifest.host_permissions.some(origin => /^\*|<all_urls>|https:\/\/\*\/|mail\.google/.test(origin)));
});

test('the panel hides from the page, looks only at hiring systems, and answers without a network', () => {
  // An open root would let the employer's page read what the panel shows.
  assert.match(load('extension/panel.js'), /attachShadow\(\{mode:'closed'\}\)/);
  assert(!/innerHTML|insertAdjacentHTML/.test(load('extension/panel.js') + load('extension/runner.js')));
  const guide = manifest.content_scripts.find(entry => entry.js.includes('guide.js'));
  assert(guide.matches.every(pattern => manifest.host_permissions.includes(pattern)));
  assert(!guide.matches.some(pattern => pattern.includes('denish1996')));
  // The hidden page that reads the saved profile while the website is closed.
  assert.match(load('copilot.html'), /default-src 'none'; script-src 'self'; connect-src 'none'/);
  assert.match(load('extension/offscreen.html'), /autoapply-web\/copilot\.html/);
});

test('the download holds exactly the extension in this repository', async () => {
  const JSZip = createRequire(import.meta.url)('../vendor/jszip.min.js');
  const folder = new URL('../extension/', import.meta.url);
  const zip = await JSZip.loadAsync(readFileSync(new URL('../downloads/autoapply-extension.zip', import.meta.url)));
  const files = readdirSync(folder, { recursive: true }).map(name => name.replaceAll('\\', '/')).filter(name => /\.\w+$/.test(name)).sort();
  assert.deepEqual(Object.values(zip.files).filter(entry => !entry.dir).map(entry => entry.name).sort(), files);
  // A checkout on Windows may have other line endings.
  const text = data => data.toString('latin1').replaceAll('\r\n', '\n');
  for (const name of files) assert(text(await zip.file(name).async('nodebuffer')) === text(readFileSync(new URL(name, folder))), name);
  assert(load('extension-page.js').includes(`const EXTENSION_VERSION = '${manifest.version}';`));
});

test('nothing changes for people without the extension', () => {
  const { Extension } = site();
  assert.equal(Extension.connected(), false);
  assert.equal(Extension.covers(job()), false);
});

test('it covers permitted employer sites and never job boards', () => {
  const { Extension, connect } = site();
  connect(manifest.host_permissions);
  assert.equal(Extension.covers(job()), true);
  assert.equal(Extension.covers(job({ url: 'https://careers.mock.example/job/1' })), false);
  connect([...manifest.host_permissions, 'https://*/*']);
  assert.equal(Extension.covers(job({ url: 'https://careers.mock.example/job/1' })), true);
  assert.equal(Extension.covers(job({ url: 'https://www.linkedin.com/jobs/view/1' })), false);
  assert.equal(Extension.matches(['https://*.lever.co/*'], 'https://lever.co.evil.example/x'), false);
  assert.equal(Extension.matches(['https://*.lever.co/*'], 'http://jobs.lever.co/x'), false);
});

test('sending needs the applicant’s standing permission, a running queue and room under the limit', () => {
  const { Extension } = site();
  const item = job();
  assert.equal(Extension.gate(person({ jobs: [item], stopped: true }), item).hold, 'stopped');
  assert.equal(Extension.gate(person({ jobs: [item], autoSubmit: false }), item).hold, 'submit');
  assert.equal(Extension.gate(person({ jobs: [item], oneClick: false }), item).hold, 'submit');
  assert.equal(Extension.gate(person({ jobs: [item], search: { dailyCap: 0 } }), item).hold, 'cap');
  assert.equal(item.state, 'preparing');
  assert.equal(Extension.gate(person({ jobs: [item] }), item).ok, true);
  assert.equal(item.state, 'sending');
});

test('a result becomes a receipt, a question or a check, and never a second send', () => {
  const { Extension } = site();
  const record = (item, result, who = person()) => Extension.record(who, item, result);
  const sent = record(job({ state: 'sending' }), { state: 'sent', host: 'jobs.jobvite.com' });
  assert.equal(sent.state, 'submitted');
  assert.match(sent.receipt, /jobs\.jobvite\.com/);
  // Anything unclear after the last press must be checked by a person.
  for (const state of ['unsure', 'halted', 'gone', 'failed', 'elsewhere']) assert.equal(record(job({ state: 'sending' }), { state }).state, 'check', state);
  for (const state of ['gone', 'failed', 'elsewhere']) {
    const back = record(job(), { state });
    assert.deepEqual([back.state, back.refused], ['ready', true], state);
  }
  assert.equal(record(job({ state: 'verify', parked: 'challenge' }), { state: 'gone' }).parked, null);
  assert.equal(record(job(), { state: 'duplicate' }).state, 'check');
  assert.equal(record(job(), { state: 'closed' }).state, 'closed');
  assert.equal(record(job(), { state: 'cap' }).capped, true);
  for (const [why, state] of [['challenge', 'verify'], ['code', 'verify'], ['mail', 'verify'], ['login', 'signin'], ['submit', 'opened']]) {
    assert.equal(record(job(), { state: 'parked', why, text: 'Mock' }).state, state);
  }
});

test('missing answers are asked once each and not in circles', () => {
  const { Extension } = site();
  const need = (label, extra = {}) => ({ label, kind: 'text', type: 'text', options: [], ...extra });
  const asked = Extension.record(person(), job(), { state: 'missing', needs: [need('Favourite tool?'), need('Favourite tool?'), need('Which office?', { kind: 'select', options: ['A', 'B'] }), need('Resume', { kind: 'file' })] });
  assert.equal(asked.state, 'details');
  assert.deepEqual(plain(asked.needs.map(item => item.kind)), ['text', 'choice', 'resume']);
  const id = asked.needs[0].id;
  assert.equal(Extension.record(person(), job({ replies: { [id]: 'Excel' } }), { state: 'missing', needs: [need('Favourite tool?')] }).state, 'opened');
  assert.equal(Extension.record(person(), job(), { state: 'missing', needs: [need('Transcript', { kind: 'file' })] }).state, 'opened');
});

test('all open questions are asked together, with their whole text, and past jobs are checked once', () => {
  const { Extension } = site();
  const need = (label, extra = {}) => ({ label, kind: 'text', type: 'text', options: [], ...extra });
  const policy = 'Mock Co welcomes everyone. '.repeat(20);
  const asked = Extension.record(person(), job(), { state: 'missing', needs: [need('Do you need an adjustment?', { kind: 'combo', options: ['Yes', 'No'], about: `${policy}Do you need an adjustment?` }), need('Which office?'), need('Which team?')] });
  assert.deepEqual([asked.needs.length, asked.note], [3, '3 answers are missing.']);
  assert(asked.needs[0].about.startsWith('Mock Co welcomes') && !('about' in asked.needs[1]));
  const refused = Extension.record(person(), job(), { state: 'missing', needs: [need('Phone', { wrong: true })] });
  assert.equal(refused.note, 'The form did not accept: Phone');
  const history = Extension.record(person(), job(), { state: 'missing', needs: [{ label: '', kind: 'history' }] });
  assert.deepEqual([history.state, history.needs[0].id], ['details', '$history']);
  // A field whose question could not be read is not asked as “Required”.
  assert.equal(Extension.record(person(), job(), { state: 'missing', needs: [need('')] }).state, 'opened');
});

test('Autopilot never sends past jobs that nobody has checked, whatever the version of the extension', async () => {
  const work = [{ title: 'Analyst', company: 'Example Bank', location: '', from: '2021-03', to: '', current: true, points: [] }];
  const people = { mock: person({ jobs: [job(), job({ id: 'beside', attempt: 'b', state: 'opened', guided: true })], profile: { history: { work, schools: [] } } }) };
  const { Extension, ask } = site(people);
  const history = async (version, id = 'job', attempt = 'a') => (await ask({ what: 'history', version, run: { person: 'mock', job: id, attempt } })).history;
  // From 2.1 the extension asks for the check first. Before that it could not, so it gets nothing.
  assert.deepEqual([(await history('2.1.0')).checked, (await history('2.1.0')).work.length], [false, 1]);
  assert.equal((await history('2.0.1')).work.length, 0);
  assert.equal((await history('2.0.1', 'beside', 'b')).work.length, 1);
  people.mock.profile.history.at = 1;
  assert.equal((await history('2.0.1')).work.length, 1);
  assert.deepEqual([['2.0.1', '2.1.0'], ['2.1.0', '2.1.0'], ['2.10.0', '2.9.0'], ['1.9.9', '2.0.0']].map(([a, b]) => Extension.older(a, b)), [true, false, false, true]);
});

test('the panel learns why there are no past jobs to fill in', async () => {
  const file = { id: 'resume-file-1', name: 'Casey.pdf', isDefault: true };
  const people = { unread: person({ jobs: [job({ guided: true, state: 'opened' })], resumes: [file] }), none: person({ jobs: [job({ guided: true, state: 'opened' })] }) };
  const { ask } = site(people);
  const reply = name => ask({ what: 'history', version: '2.1.0', run: { person: name, job: 'job', attempt: 'a' } });
  // Only the open website can read a résumé.
  assert.deepEqual([(await reply('unread')).tip, (await reply('none')).tip], ['unread', 'none']);
});

test('answers given for one application come first and only fill the matching question', () => {
  const { Bridge, FormAnswers } = site();
  const fields = Bridge.checked([{ kind: 'text', type: 'text', label: 'Favourite tool?', required: true }, { kind: 'text', type: 'text', label: 'Given Name(s)', required: true }]);
  const applicant = person({ profile: { firstName: 'Casey', lastName: 'Tester', email: 'casey@example.invalid' } });
  const reply = Bridge.reply(applicant, job({ replies: { [`q:${FormAnswers.key('Favourite tool?')}`]: 'Excel' } }), fields);
  assert.deepEqual(plain(reply.fills.map(item => [item.i, item.value])), [[0, 'Excel'], [1, 'Casey']]);
});

test('an emailed code counts only for this address, this employer and this moment', () => {
  const since = Date.parse('2026-01-01T10:00:00Z');
  const entry = (title, summary, at = '2026-01-01T10:01:00Z', name = 'Mock Co') => `<entry><title>${title}</title><summary>${summary}</summary><issued>${at}</issued><author><name>${name}</name><email>no-reply@mail.example</email></author></entry>`;
  const feed = (...entries) => `<feed><title>Gmail - Inbox for casey@example.invalid</title>${entries.join('')}</feed>`;
  const find = (xml, extra = {}) => codes.find(xml, { email: 'casey@example.invalid', company: 'Mock Co', hosts: ['greenhouse'], since, ...extra });
  assert.equal(find(feed(entry('Your verification code', 'Your code is 482913.'))), '482913');
  assert.equal(find(feed(entry('Security code', 'Your security code is A1b2C3d4')), { length: 8 }), 'A1b2C3d4');
  assert.equal(find(feed(entry('Your verification code', 'Your code is 482913.', '2026-01-01T09:00:00Z'))), '');
  assert.equal(find(feed(entry('Your bank code', 'Your code is 111222.', undefined, 'Mock Bank'))), '');
  assert.equal(find(feed(entry('Your verification code', 'Your code is 482913.')), { email: 'other@example.invalid' }), '');
});
