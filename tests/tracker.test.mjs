// Saved jobs, the side panel's answers and exports. Synthetic people and postings only; nothing is sent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const long = 'Requirements\nSQL, Power BI, Jira and Agile. Requirements gathering and user acceptance testing with stakeholders.\n'.repeat(6);

/** The parts of the site that work without a page, with one person in memory instead of a database. */
function site(changes = {}) {
  let count = 0;
  const person = { id: 'mock', revision: 1, settingsRevision: 0, profile: { firstName: 'Casey', lastName: 'Tester', email: 'casey@example.invalid', skills: ['SQL'], location: {}, links: {} }, answers: [], resumes: [],
    search: { keywords: [], titleExclude: [], skipCompanies: [], minScore: 70, dailyCap: 10 }, jobs: [], hidden: [], batch: [], stopped: true, ...changes };
  const files = new Map();
  const Desk = {
    key: () => `mock-${++count}`, permitted: () => true, current: () => 'mock', accountKey: 'account', bind: () => {},
    list: async () => [structuredClone(person)], get: async () => structuredClone(person), file: async (id, key) => files.get(key),
    change: async (id, update) => {
      const storage = { put: (key, blob) => files.set(key, blob), remove: key => files.delete(key) };
      if (update(person, storage) === false) return undefined;
      person.revision++;
      return structuredClone(person);
    }
  };
  const window = { addEventListener: () => {}, dispatchEvent: () => true, postMessage: () => {} };
  const document = { getElementById: () => null, addEventListener: () => {}, visibilityState: 'visible', hidden: false };
  const context = { document, window, URL, AbortSignal, Date, Event, CustomEvent, structuredClone, setTimeout: (callback, ms) => setTimeout(callback, ms).unref(), clearTimeout, crypto,
    location: { origin: 'https://denish1996.github.io' }, navigator: { onLine: true }, Desk, Vault: { has: async () => false }, FreshJobs: { inspect: job => ({ ...job, freshness: {} }) } };
  const api = runInNewContext(['country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js', 'skill-list-v1.js', 'job-keywords.js', 'application-kit.js', 'form-answers.js', 'direct-apply.js',
    'letter-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js', 'device-queue.js', 'copilot.js', 'extension-link.js'].map(load).join('\n') + '\n({DeviceQueue,Copilot,Extension,ApplicationKit})', context);
  api.DeviceQueue.attach('mock');
  return { ...api, person, files };
}
const posting = (changes = {}) => ({ url: 'https://job-boards.greenhouse.io/mock/jobs/12', title: 'Business Analyst', company: 'Mock Co', location: 'Toronto, ON', ...changes });

test('a saved job is kept once, waits, and joins the line only when the applicant applies', async () => {
  const { DeviceQueue, person } = site();
  const id = await DeviceQueue.save(posting(), { description: long });
  assert.equal(await DeviceQueue.save(posting()), id);
  assert.equal(person.jobs.length, 1);
  assert.deepEqual([person.jobs[0].state, DeviceQueue.counts(person).all.length], ['saved', 0]);
  await DeviceQueue.add([posting()]);
  assert.equal(person.jobs.length, 1);
  assert.deepEqual([person.jobs[0].state, person.batch.length], ['queued', 1]);
});

test('removing an application also removes its files, and it is not offered again', async () => {
  const { DeviceQueue, person, files } = site();
  const id = await DeviceQueue.save(posting());
  Object.assign(person.jobs[0], { state: 'submitted', cv: { key: 'cv-1' }, sent: { key: 'cv-1' } });
  files.set('cv-1', 'file');
  await DeviceQueue.remove(id);
  assert.deepEqual([person.jobs.length, files.size, person.hidden.length], [0, 0, 1]);
  const next = await DeviceQueue.save(posting({ url: 'https://job-boards.greenhouse.io/mock/jobs/13' }));
  person.jobs[0].state = 'sending';
  await assert.rejects(DeviceQueue.remove(next), /being sent/);
});

const page = { url: 'https://job-boards.greenhouse.io/mock/jobs/12', title: 'Business Analyst', company: 'Mock Co', text: long };
const origin = 'https://job-boards.greenhouse.io';

test('the side panel looks without changing anything, and starts only on a press', async () => {
  const { Copilot, person } = site();
  const seen = await Copilot.reply({ what: 'look', page, origin });
  assert.deepEqual([seen.job.title, seen.job.saved, person.jobs.length], ['Business Analyst', false, 0]);
  assert(seen.fit.have.includes('SQL'));
  assert(seen.fit.missing.some(word => word.name === 'Jira'));
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  assert.deepEqual([person.jobs.length, person.jobs[0].state, person.jobs[0].guided, run.job], [1, 'opened', true, person.jobs[0].id]);
  // A page that says it is somewhere else is not taken for that job.
  assert.equal((await Copilot.reply({ what: 'look', page, origin: 'https://evil.example' })).job.saved, false);
});

test('the side panel leaves a job alone while Autopilot works on it', async () => {
  const { Copilot, DeviceQueue, person } = site();
  await DeviceQueue.add([posting()]);
  assert.equal((await Copilot.reply({ what: 'begin', page, origin })).busy, true);
  assert.equal(person.jobs[0].state, 'queued');
});

test('typed answers are kept for the next form, but never personal or secret ones', async () => {
  const { Copilot, person } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  const typed = (label, value, kind = 'text') => ({ label, value, kind });
  await Copilot.reply({ what: 'learn', run, items: [typed('Which shift do you prefer?', 'Day', 'select'), typed('What is your date of birth?', '1990-01-01'), typed('Enter your social insurance number', '123'), typed('Password for this site?', 'secret'), typed('Why do you want this role?', 'Because')] });
  assert.deepEqual(plain(person.answers), [{ question: 'Which shift do you prefer?', answer: 'Day' }]);
  person.learn = false;
  await Copilot.reply({ what: 'learn', run, items: [typed('Do you have a driving licence class B?', 'Yes')] });
  assert.equal(person.answers.length, 1);
});

test('a form filled in with the panel becomes a receipt, also while the queue is stopped', async () => {
  const { Copilot, Extension, person } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  assert.equal(person.stopped, true);
  Extension.record(person, person.jobs[0], { state: 'sent', host: 'job-boards.greenhouse.io' });
  assert.equal(person.jobs[0].state, 'submitted');
  assert.match(person.jobs[0].receipt, /greenhouse/);
  assert.equal(run.email, 'casey@example.invalid');
});

test('a problem report waits on this device and holds no profile', async () => {
  const { Copilot, person } = site();
  await Copilot.reply({ what: 'report', page, origin, text: 'A field was skipped.', version: '2.0.0' });
  assert.equal(person.outbox.length, 1);
  assert(!/casey/i.test(JSON.stringify(person.outbox)));
});
