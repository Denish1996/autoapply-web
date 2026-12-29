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
    blank: () => ({ profile: {}, answers: [], resumes: [], jobs: [], batch: [], search: { keywords: [], titleExclude: [], skipCompanies: [] } }),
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
    Blob, File, btoa, atob, location: { origin: 'https://denish1996.github.io' }, navigator: { onLine: true }, Desk, Vault: { has: async () => false }, FreshJobs: { inspect: job => ({ ...job, freshness: {} }) },
    // What the export needs from the pages of the site.
    actions: {}, profileKeys: [['firstName'], ['lastName'], ['email']], getPath: (record, path) => record?.[path], STAGES: [['applied']], ApplicantSetup: { savedScreening: () => ({}) } };
  const api = runInNewContext(['country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js', 'skill-list-v1.js', 'job-keywords.js', 'application-kit.js', 'form-answers.js', 'answer-book.js', 'direct-apply.js',
    'letter-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js', 'device-queue.js', 'copilot.js', 'extension-link.js', 'device-data.js'].map(load).join('\n') + '\n({DeviceQueue,Copilot,Extension,ApplicationKit,AnswerBook,FormAnswers,DeviceData})', context);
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

const typed = (q, a, more = {}) => ({ q, a, kind: 'select', by: 'you', ...more });
const shift = 'Which shift do you prefer?';

test('typed answers are kept for the next form, but never secret ones', async () => {
  const { Copilot, AnswerBook, person } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  const give = items => AnswerBook.keep('mock', run.job, { items });
  await give([typed(shift, 'Day'), typed('What is your date of birth?', '1990-01-01'), typed('Enter your social insurance number', '123', { kind: 'text' }), typed('Password for this site?', 'secret'), typed('Why do you want this role?', 'Because', { kind: 'text' }),
    typed('Do you work well under pressure?', 'Yes', { by: 'auto' }), typed('Which gender do you identify with?', 'Woman')]);
  // Personal answers are marked: they are repeated only for exactly the same question.
  assert.deepEqual(plain(person.answers), [{ question: shift, answer: 'Day' }, { question: 'Which gender do you identify with?', answer: 'Woman', own: true }]);
  person.learn = false;
  await give([typed('Do you have a driving licence class B?', 'Yes')]);
  assert.equal(person.answers.length, 2);
  // An extension from before 2.1 sends them in its own way.
  person.learn = true;
  await Copilot.reply({ what: 'learn', run, items: [{ label: 'Do you have a driving licence class B?', value: 'Yes', kind: 'select' }] });
  assert.equal(person.answers.at(-1).answer, 'Yes');
});

test('the newest answer goes first and other wordings stay behind it', () => {
  const { AnswerBook, FormAnswers, person } = site();
  const put = answer => AnswerBook.put(person, { question: shift, answer });
  for (const answer of ['Day', 'Daytime (8 to 4)', 'Morning']) assert.equal(put(answer), true);
  assert.equal(put('Morning'), false);
  assert.deepEqual(plain(person.answers), [{ question: shift, answer: 'Morning', also: ['Daytime (8 to 4)', 'Day'] }]);
  put('Day');
  assert.deepEqual(plain(person.answers[0]), { question: shift, answer: 'Day', also: ['Morning', 'Daytime (8 to 4)'] });
  assert.deepEqual(plain(FormAnswers.saved(person, shift)), ['Day', 'Morning', 'Daytime (8 to 4)']);
  // A change of mind is not another wording. The old answer must never come back by itself.
  const question = 'Are you open to weekend work in this role?';
  AnswerBook.put(person, { question, answer: 'No' });
  AnswerBook.put(person, { question, answer: 'Yes, every second weekend' });
  AnswerBook.put(person, { question, answer: 'Yes' });
  assert.deepEqual(plain(person.answers[1]), { question, answer: 'Yes', also: ['Yes, every second weekend'] });
  assert.equal(FormAnswers.opposite('I am a protected veteran', 'I am not a protected veteran'), true);
  assert.equal(FormAnswers.opposite('I don’t wish to answer', 'Prefer not to say'), false);
});

test('an answer that belongs in the profile goes there while that place is empty', async () => {
  const { Copilot, AnswerBook, person } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  await AnswerBook.keep('mock', run.job, { items: [typed('City', 'Toronto', { kind: 'text' }), typed('First Name', 'Cassandra', { kind: 'text' })] });
  assert.equal(person.profile.location.city, 'Toronto');
  // What is there already is not changed. The form's own question keeps the other answer.
  assert.equal(person.profile.firstName, 'Casey');
  assert.deepEqual(plain(person.answers), [{ question: 'First Name', answer: 'Cassandra' }]);
});

test('a work permit answer counts only in the country it was given for', async () => {
  const { Copilot, AnswerBook, FormAnswers, person } = site();
  const question = 'Are you legally authorized to work in the country where this job is located?';
  const nowhere = await Copilot.reply({ what: 'begin', page, origin });
  await AnswerBook.keep('mock', nowhere.run.job, { items: [typed(question, 'Yes')] });
  assert.equal(person.answers.length, 0);
  const { run } = await Copilot.reply({ what: 'begin', page: { ...page, url: page.url.replace('/12', '/13'), location: 'Toronto, ON' }, origin });
  await AnswerBook.keep('mock', run.job, { items: [typed(question, 'Yes')] });
  assert.equal(person.answers[0].country, 'CA');
  const ask = location => FormAnswers.saved(person, question, posting({ location }), false);
  assert.deepEqual(plain(ask('Montreal, QC')), ['Yes']);
  assert.equal(ask('Austin, TX, United States'), null);
});

test('every application keeps what was on its form, page by page, until it is removed', async () => {
  const { Copilot, DeviceQueue, AnswerBook, person, files } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  await AnswerBook.keep('mock', run.job, { step: 'My Information', items: [typed('First Name', 'Casey', { kind: 'text', by: 'auto' }), typed('Password', 'secret')] });
  await AnswerBook.keep('mock', run.job, { step: 'My Experience', items: [typed('Job Title (Analyst, Example Bank)', 'Analyst', { part: 'work', by: 'auto' }), typed('Job Title (Clerk, Mock Market)', 'Clerk', { part: 'work', by: 'auto' })] });
  await AnswerBook.keep('mock', run.job, { step: 'Questions', items: [typed(shift, 'Day')] });
  // Back on the same page: the later answer counts, for this job and for the next one.
  await AnswerBook.keep('mock', run.job, { step: 'Questions', items: [typed(shift, 'Night')] });
  const kept = await AnswerBook.read('mock', run.job);
  assert.deepEqual(plain(kept.map(item => [item.step, item.a, item.by])), [['My Information', 'Casey', 'auto'], ['My Experience', 'Analyst', 'auto'], ['My Experience', 'Clerk', 'auto'], ['Questions', 'Night', 'you']]);
  assert.equal(person.jobs[0].given.count, 4);
  assert.deepEqual(plain(person.answers), [{ question: shift, answer: 'Night' }]);
  assert(!JSON.stringify(kept).includes('secret'));
  await DeviceQueue.remove(run.job);
  assert.equal(files.size, 0);
});

test('an export takes the answers along, and an import checks them', async () => {
  const { Copilot, AnswerBook, DeviceData, person } = site();
  const { run } = await Copilot.reply({ what: 'begin', page, origin });
  await AnswerBook.keep('mock', run.job, { step: 'Questions', items: [typed(shift, 'Day')] });
  await AnswerBook.keep('mock', run.job, { step: 'Questions', items: [typed(shift, 'Days'), typed('Which gender do you identify with?', 'Woman')] });
  const copy = plain(await DeviceData.backup(person));
  copy.answers.push({ question: 'Passport number', answer: 'X1' });
  copy.jobs[0].given.push({ q: 'Verification code', a: '123456' }, { q: 'Shoe size', a: 7 });
  const given = new Map(), next = DeviceData.fromRecord(copy, given);
  assert.deepEqual(plain(next.answers), [{ question: shift, answer: 'Days' }, { question: 'Which gender do you identify with?', answer: 'Woman', own: true }]);
  assert.deepEqual(plain([...given.values()][0].map(item => [item.q, item.a])), [[shift, 'Days'], ['Which gender do you identify with?', 'Woman']]);
  assert.equal(next.jobs[0].given.count, 2);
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
