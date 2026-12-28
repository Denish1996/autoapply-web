// Mock employers, applicants and responses only. Every request is intercepted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const kit = fetch => runInNewContext([
  'country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js', 'application-kit.js',
  'form-answers.js', 'direct-apply.js', 'letter-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js'
].map(load).join('\n') + '\n({ApplicationKit,DirectApply,FormAnswers,Bridge})', {
  URL, AbortSignal, Date, FormData, Blob, fetch,
  Desk: { key: () => 'mock-key', file: async () => new File(['mock resume'], 'Casey.pdf', { type: 'application/pdf' }) }
});
const signal = () => new AbortController().signal;
const applicant = (screening = {}) => ({
  id: 'mock', settingsRevision: 3, answers: [], jobs: [],
  resumes: [{ id: 'cv', name: 'Casey.pdf', size: 11, isDefault: true, targetTitles: [] }],
  profile: { firstName: 'Casey', lastName: 'Tester', email: 'casey@mock.invalid', phone: '+1 416 555 0100', currentTitle: 'Analyst',
    salaryExpectation: '90k', availability: '2 weeks', location: { city: 'Toronto', state: 'ON', country: 'Canada' },
    screening: { countryCode: 'CA', authorized: 'yes', sponsorship: 'no', ...screening } }
});
const offerUrl = 'https://mockco.recruitee.com/o/analyst';
const question = (id, body, kind, extra = {}) => ({ id, body, kind, required: true, position: id, ...extra });
const offer = (questions = [], extra = {}) => ({ offer: { id: 77, slug: 'analyst', title: 'Analyst', company_name: 'Mock Co', status: 'published',
  country_code: 'CA', city: 'Toronto', careers_url: offerUrl, careers_apply_url: `${offerUrl}/c/new`, description: '<p>Report on inventory.</p>',
  options_cv: 'required', options_phone: 'required', options_cover_letter: 'optional', open_questions: questions, ...extra } });
const entries = form => [...form.entries()].map(([name, value]) => [name, typeof value === 'string' ? value : value.name]);

test('a complete Recruitee form is filled and goes only to that offer', async () => {
  const sent = [];
  const api = kit(async (url, options = {}) => {
    if (options.method === 'POST') {
      sent.push({ url: String(url), options });
      return json({ candidate: { id: 5 } }, 201);
    }
    return json(offer([question(1, 'Are you legally authorized to work in Canada?', 'boolean'), question(2, 'Why do you want to join us?', 'text'),
      question(3, 'I agree to the privacy policy', 'legal')]));
  });
  const person = applicant({ consent: 'agree' });
  const item = api.ApplicationKit.job({ url: offerUrl, title: 'Analyst', company: 'Mock Co' });
  const ready = await api.DirectApply.prepare(person, item, signal());
  assert.equal(ready.state, 'review');
  assert.deepEqual([...ready.spec.answers].map(entry => entry.kind), ['yesno', 'textarea', 'agree']);
  const sending = { ...item, ...ready, state: 'sending', approval: JSON.stringify(ready.spec) };
  const body = await api.DirectApply.payload(person, sending, signal());
  const fields = entries(body);
  assert(fields.some(([name, value]) => name === 'candidate[cv]' && value === 'Casey.pdf'));
  assert(fields.some(([name, value]) => name.endsWith('[0][flag]') && value === 'true'));
  await assert.rejects(api.DirectApply.send({ ...sending, approval: null }, body, signal()), /Approval missing/);
  await assert.rejects(api.DirectApply.send({ ...sending, url: 'https://other.recruitee.com/o/analyst' }, body, signal()), /Approval missing/);
  assert.equal(sent.length, 0);
  const done = await api.DirectApply.send(sending, body, signal());
  assert.equal(done.state, 'submitted');
  assert.equal(sent[0].url, 'https://mockco.recruitee.com/api/offers/analyst/candidates');
  assert.equal(sent[0].options.credentials, 'omit');
});

test('missing required answers are asked for and then complete the form', async () => {
  const api = kit(async () => json(offer([question(4, 'Which tools have you used?', 'multi_choice', { open_question_options: [{ body: 'SQL' }, { body: 'Excel' }] })])));
  const item = api.ApplicationKit.job({ url: offerUrl, title: 'Analyst', company: 'Mock Co' });
  const first = await api.DirectApply.prepare(applicant(), item, signal());
  assert.equal(first.state, 'details');
  assert.deepEqual([...first.needs].map(need => [need.id, need.kind]), [['4', 'multi']]);
  const next = await api.DirectApply.prepare(applicant(), { ...item, replies: { 4: ['SQL', 'Excel'] } }, signal());
  assert.equal(next.state, 'review');
  assert.equal(next.spec.answers[0].answer, 'SQL; Excel');
});

test('refusals, closed jobs and unsupported forms never look like a sent application', async () => {
  let post = () => json({ error: { name: ['is invalid'] } }, 422);
  let listing = () => json(offer());
  const api = kit(async (url, options = {}) => options.method === 'POST' ? post() : listing());
  const person = applicant();
  const item = api.ApplicationKit.job({ url: offerUrl, title: 'Analyst', company: 'Mock Co' });
  const ready = await api.DirectApply.prepare(person, item, signal());
  const sending = { ...item, ...ready, state: 'sending', approval: JSON.stringify(ready.spec) };
  const body = await api.DirectApply.payload(person, sending, signal());
  assert.equal((await api.DirectApply.send(sending, body, signal())).state, 'ready');
  post = () => json({}, 429);
  assert.equal((await api.DirectApply.send(sending, body, signal())).state, 'review');
  for (const reply of [() => json({}, 500), () => json({}, 201)]) {
    post = reply;
    await assert.rejects(api.DirectApply.send(sending, body, signal()), /No reliable receipt/);
  }
  listing = () => json({}, 404);
  assert.equal((await api.DirectApply.prepare(person, item, signal())).state, 'closed');
  listing = () => json(offer([], { options_photo: 'required' }));
  assert.equal((await api.DirectApply.prepare(person, item, signal())).state, 'ready');
});

test('a custom careers domain is used only when the offer names the same address', async () => {
  const url = 'https://careers.mock-example.com/o/analyst';
  let named = url;
  const api = kit(async () => json(offer([], { careers_url: named, careers_apply_url: `${named}/c/new` })));
  const item = api.ApplicationKit.job({ url, title: 'Analyst', company: 'Mock Co', ats: 'recruitee', board: 'mockco', externalId: '77' });
  assert.equal((await api.DirectApply.prepare(applicant(), item, signal())).state, 'review');
  named = 'https://careers.other-example.com/o/analyst';
  assert.equal((await api.DirectApply.prepare(applicant(), item, signal())).state, 'ready');
  assert.equal(api.ApplicationKit.direct({ url: 'https://evil.example/o/analyst' }), null);
  assert.equal(api.ApplicationKit.direct({ url: 'https://mockco.recruitee.com.evil.example/o/analyst' }), null);
});

test('a Manatal form is mapped by field and needs its own success reply', async () => {
  const job = { id: 12, hash: 'ABC123', position_name: 'Analyst', country: 'Canada', city: 'Toronto' };
  const sent = [];
  let reply = { detail: 'success' };
  const api = kit(async (url, options = {}) => {
    if (options.method === 'POST') {
      sent.push([String(url), JSON.parse(options.body)]);
      return json(reply);
    }
    if (/application-form/.test(url)) return json([{ id: 1, slug: 'full_name', label: 'Name', is_required: true, type: 'char' },
      { id: 2, slug: 'email', label: 'Email', is_required: true, type: 'char' }, { id: 3, slug: 'phone_number', label: 'Phone', is_required: true, type: 'char' }]);
    return json({ results: [job], next: null });
  });
  const person = applicant();
  const item = api.ApplicationKit.job({ url: 'https://www.careers-page.com/mock-board/job/ABC123', title: 'Analyst', company: 'Mock Co' });
  const ready = await api.DirectApply.prepare(person, item, signal());
  assert.equal(ready.state, 'review');
  const sending = { ...item, ...ready, state: 'sending', approval: JSON.stringify(ready.spec) };
  const body = await api.DirectApply.payload(person, sending, signal());
  assert.equal((await api.DirectApply.send(sending, body, signal())).state, 'submitted');
  assert.deepEqual(sent[0], ['https://api.manatal.com/open/v3/career-page/mock-board/jobs/12/application-form/',
    { application_data: { 1: 'Casey Tester', 2: 'casey@mock.invalid', 3: '+1 416 555 0100' } }]);
  reply = { detail: 'pending' };
  await assert.rejects(api.DirectApply.send(sending, body, signal()), /No reliable receipt/);
});

test('standing answers cover only what the applicant chose', () => {
  const { FormAnswers } = kit();
  const ask = (person, label, options = [], kind = 'radio') => FormAnswers.answer(person, { kind, label, options }, { company: 'Mock Co Ltd', location: 'Toronto, ON' });
  const open = applicant({ consent: 'agree', eeo: 'decline', pastEmployers: 'Northwind, Acme' });
  assert.equal(ask(open, 'I agree to the privacy policy', ['I agree'], 'agree').type, 'consent');
  assert.equal(ask(applicant(), 'I agree to the privacy policy', ['I agree'], 'agree').value, undefined);
  for (const label of ['I agree to receive marketing emails under the privacy policy', 'I consent to a background check', 'I agree to be kept on file for future opportunities']) {
    assert.equal(ask(open, label, ['I agree'], 'agree').value, undefined, label);
  }
  assert.equal(ask(open, 'Gender', ['Female', 'Male', 'Prefer not to say']).value, 'Prefer not to say');
  assert.equal(ask(open, 'Gender', ['Female', 'Male']).value, undefined);
  assert.equal(ask(open, 'Have you previously worked for Mock Co?', ['Yes', 'No']).value, 'No');
  assert.equal(ask(open, 'Have you ever worked for our company before?', ['Yes', 'No']).value, 'No');
  assert.equal(ask(applicant({ pastEmployers: 'Mock Co' }), 'Have you previously worked for Mock Co?', ['Yes', 'No']).value, 'Yes');
  assert.equal(ask(open, 'Have you ever worked for Other Corp?', ['Yes', 'No']).value, undefined);
  assert.equal(FormAnswers.dateFrom('2026-02-01'), '2026-02-01');
  assert.match(FormAnswers.dateFrom('2 weeks'), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(FormAnswers.dateFrom('it depends'), '');
  assert.equal(FormAnswers.numberFrom('$85,000 - $95,000'), null);
});

test('the bookmark ticks only agreed boxes, drafts motivation and finds the next job', () => {
  const { Bridge } = kit();
  const field = (kind, label, required = true) => ({ kind, type: '', label, hint: '', placeholder: '', autocomplete: '', accept: '', max: 0, required, options: kind === 'agree' ? [label] : [] });
  const fields = Bridge.checked([field('agree', 'I agree to the privacy notice *'), field('agree', 'Send me marketing emails', false), field('textarea', 'Why do you want to work here?')]);
  const job = { id: 'a', url: 'https://jobs.lever.co/mock/1', title: 'Analyst', company: 'Mock Co', description: 'Report on inventory.' };
  const on = Bridge.reply(applicant({ consent: 'agree' }), job, fields);
  assert.deepEqual([...on.fills].map(fill => fill.i), [0, 2]);
  assert.match(on.fills[1].value, /Mock Co/);
  assert.deepEqual([...Bridge.reply(applicant(), job, fields).fills].map(fill => fill.i), [2]);
  const person = { ...applicant(), jobs: [{ ...job, state: 'opened' }, { ...job, id: 'b', state: 'submitted' }, { ...job, id: 'c', state: 'ready' }] };
  assert.equal(Bridge.following(person, 'a').id, 'c');
  assert.equal(Bridge.following(person, 'c'), undefined);
  assert(Bridge.accountSites.test('mock.wd3.myworkdayjobs.com'));
  assert(!Bridge.accountSites.test('myworkdayjobs.com.evil.example') && !Bridge.accountSites.test('evilmyworkdayjobs.com'));
});
