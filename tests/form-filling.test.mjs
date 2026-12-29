// Synthetic applicants, employers and forms only. No network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const { FormAnswers, Bridge, LetterFile, ApplicationKit, ApplicationMaterials } = runInNewContext([
  'country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js',
  'application-kit.js', 'form-answers.js', 'direct-apply.js', 'letter-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js'
].map(load).join('\n') + '\n({FormAnswers,Bridge,LetterFile,ApplicationKit,ApplicationMaterials})', {
  URL, AbortSignal, Date, Desk: { key: () => 'mock-key' }
});

const applicant = () => ({
  id: 'mock-person',
  profile: {
    firstName: 'Casey', lastName: 'Tester', preferredName: 'Case', email: 'casey@example.invalid', phone: '+1 416 555 0100',
    location: { city: 'Toronto', state: 'ON', country: 'Canada', display: 'Toronto, Ontario, Canada' },
    links: { linkedin: 'linkedin.com/in/mock-casey' }, education: { school: 'Mock University', degree: 'Bachelor of Commerce' },
    howDidYouHear: 'Company website', yearsExperience: '6', salaryExpectation: '90k',
    screening: { countryCode: 'CA', authorized: 'yes', sponsorship: 'no', over18: 'yes', onsite: 'yes', relocation: 'no' }
  },
  answers: [{ question: 'Do you have experience leading a retail inventory team?', answer: 'Yes' }],
  resumes: [],
  jobs: []
});
const canada = { url: 'https://jobs.lever.co/mock/1', company: 'Mock Co', title: 'Analyst', location: 'Toronto, ON' };
const usa = { ...canada, location: 'Austin, TX, United States' };
const ask = (label, extra = {}, job = canada) => FormAnswers.answer(applicant(), { kind: 'text', type: 'text', label, options: [], ...extra }, job);

test('contact and profile questions are recognized in the ways employers phrase them', () => {
  for (const [label, expected] of [
    ['First Name *', 'Casey'], ['Legal last name', 'Tester'], ['Your e-mail address', 'casey@example.invalid'],
    ['What would you like us to call you?', 'Case'], ['What is your current country of residence?', 'Canada'],
    ['Please tell us how you heard about Mock Co', 'Company website'], ['Which university did you attend?', 'Mock University'],
    ['LinkedIn Profile', 'https://linkedin.com/in/mock-casey'],
    ['Please select your current province of residence. Select “Not in Canada” if you live abroad.', 'ON']
  ]) assert.equal(ask(label).value, expected, label);
  assert(ask('Province', { kind: 'select', options: ['Ontario', 'Quebec'] }).wants.includes('Ontario'));
  assert.equal(ask('Expected salary', { type: 'number' }).value, '90000');
});

test('work authorization is answered only for the saved country and a clear question', () => {
  assert.equal(ask('Are you legally authorized to work in Canada?').value, 'Yes');
  assert.equal(ask('Will you now or in the future require sponsorship?').value, 'No');
  assert.equal(ask('Are you authorized to work without sponsorship in Canada?').value, 'Yes');
  for (const label of ['Are you legally authorized to work in the United States?', 'Are you authorized to work in the EU?',
    'If yes, please explain your sponsorship needs']) assert.equal(ask(label).value, undefined, label);
  assert.equal(ask('Are you legally authorized to work in the country for which you are applying?', {}, usa).value, undefined);
});

test('identity, consent, security and history questions are left to the applicant', () => {
  for (const label of ['Gender', 'Race / Ethnicity', 'Are you a protected veteran?', 'Do you have a disability?',
    'I agree to the privacy policy', 'I certify that this is accurate', 'Have you ever been convicted of a crime?', 'Date of birth'
  ]) assert.equal(ask(label).skip, 'yours', label);
});

test('screening answers need the matching city, age and direction', () => {
  const office = 'This role is hybrid, can you commit to being in-office three days a week?';
  assert.equal(ask(office).value, 'Yes');
  assert.equal(ask(office, {}, usa).value, undefined);
  assert.equal(ask('Are you at least 18 years old?').value, 'Yes');
  assert.equal(ask('Are you at least 21 years old?').value, undefined);
  assert.equal(ask('Are you under 18 years old?').value, undefined);
  assert.equal(ask('Are you willing to relocate?').value, 'No');
});

test('a saved answer is reused for the same question but not for its opposite', () => {
  assert.equal(ask('Do you have experience leading a retail inventory team').value, 'Yes');
  assert.equal(ask('Do you not have experience leading a retail inventory team?').value, undefined);
});

test('the newest answer is tried first, then the others that were given to the same question', () => {
  const person = applicant();
  person.answers.push({ question: 'How did you hear about this job?', answer: 'LinkedIn', also: ['Job board', 'Social media'] });
  const ask = options => FormAnswers.answer(person, { kind: 'select', type: '', label: 'How did you hear about this job? *', options }, canada);
  const { value, wants } = ask(['Social Media', 'Company website', 'Other']);
  assert.equal(value, 'LinkedIn');
  assert.deepEqual([...wants].slice(0, 3), ['LinkedIn', 'Job board', 'Social media']);
  assert.equal(FormAnswers.pick(['Social Media', 'Company website', 'Other'], wants), 0);
  // What the profile says is the last thing to try.
  assert.equal(FormAnswers.pick(['Newspaper', 'Company website', 'Other'], wants), 1);
});

test('an answer about one employer or number is not used for another', () => {
  const person = applicant();
  person.answers = [{ question: 'Have you ever worked for Mockco in any country before?', answer: 'Yes' }, { question: 'Do you have 5 years of experience with inventory systems?', answer: 'Yes' }];
  const ask = label => FormAnswers.answer(person, { kind: 'text', type: 'text', label, options: [] }, canada).value;
  assert.equal(ask('Have you ever worked for Mockco in any country before'), 'Yes');
  assert.equal(ask('Have you ever worked for Acme in any country before?'), undefined);
  assert.equal(ask('Do you have 10 years of experience with inventory systems?'), undefined);
});

test('a personal answer counts only for exactly the same question, a secret one never', () => {
  const person = applicant();
  person.answers = [{ question: 'Do you identify as a member of a visible minority group?', answer: 'No', own: true }, { question: 'Enter your social insurance number', answer: '000' }];
  const ask = label => FormAnswers.answer(person, { kind: 'radio', type: '', label, options: ['Yes', 'No'] }, canada);
  assert.equal(ask('Do you identify as a member of a visible minority group?').value, 'No');
  assert.equal(ask('Do you identify as a member of a visible minority group in Canada?').skip, 'yours');
  assert.equal(FormAnswers.answer(person, { kind: 'text', type: 'text', label: 'Enter your social insurance number', options: [] }, canada).value, undefined);
});

test('a number finds its range, and never one that claims more', () => {
  assert.equal(FormAnswers.pick(['Less than 2 years', '2 - 4 years', '5 - 7 years', '8 or more years'], ['6']), 2);
  assert.equal(FormAnswers.pick(['$60,000 - $79,999', '$80,000 - $99,999', '$100,000+'], ['90k']), 1);
  assert.equal(FormAnswers.pick(['5 - 7 years', '8 or more years'], ['3']), -1);
});

test('what is worth keeping, and what belongs to one employer only', () => {
  const lasting = (label, kind = 'select') => FormAnswers.lasting({ label, kind });
  for (const label of ['Do you have or are you pursuing the CPA designation?', 'How did you hear about us?', 'Which shift do you prefer?']) assert.equal(lasting(label), true, label);
  for (const label of ['Password', 'Enter the verification code', 'Social Insurance Number', 'Date of birth', 'Please explain', 'If yes, please specify', 'Other']) assert.equal(lasting(label), false, label);
  assert.equal(lasting('Why do you want to work here?', 'textarea'), false);
});

test('the bridge trusts a page address only when the browser confirms its origin', () => {
  const person = applicant();
  person.jobs = [{ ...canada, id: 'job-1', state: 'opened', openedAt: 1000 }];
  const find = (url, origin) => Bridge.locate([person], person.id, url, origin, 2000);
  const own = find('https://jobs.lever.co/mock/1/apply', 'https://jobs.lever.co');
  assert.equal(own.job.id, 'job-1');
  assert.equal(own.sure, true);
  assert.equal(find('https://jobs.lever.co/mock/1/apply', 'https://evil.example').sure, false);
  assert.equal(find('https://evil.example/form', 'https://evil.example').sure, false);
  assert.equal(Bridge.posting('https://boards.greenhouse.io/embed/job_app?for=mock&token=123'), 'https://job-boards.greenhouse.io/mock/jobs/123');
});

test('a form belongs to its own posting, never to another one at the same employer', () => {
  const person = applicant(), base = 'https://mockco.wd3.myworkdayjobs.com';
  person.jobs = [{ url: `${base}/en-US/Careers/job/Toronto/Analyst_R1`, title: 'Analyst', id: 'job-1', state: 'opened', openedAt: 1000, formOrigin: base }];
  const find = path => Bridge.locate([person], person.id, `${base}${path}`, base, 2000);
  // Workday keeps the pages of its form below the posting, in any language.
  for (const path of ['/en-US/Careers/job/Toronto/Analyst_R1/apply/applyManually', '/fr-CA/Careers/job/Toronto/Analyst_R1/apply', '/Careers/job/Toronto/Analyst_R1']) {
    const found = find(path);
    assert.deepEqual([found.job?.id, found.sure], ['job-1', true], path);
  }
  const other = find('/en-US/Careers/job/Toronto/Planner_R2/apply/applyManually');
  assert.deepEqual([other.job, other.sure], [undefined, false]);
});

test('the bridge returns only what the form asked for and keeps required questions', () => {
  const field = (label, extra = {}) => ({ kind: 'text', type: 'text', label, hint: '', placeholder: '', autocomplete: '', accept: '', max: 0, required: false, options: [], ...extra });
  const fields = [field('Email'), field('Resume', { kind: 'file' }), field('Autofill from resume', { kind: 'file' }),
    field('Gender', { required: true }), field('Which spreadsheet tools have you used?', { required: true }), field('Which planning tools have you used?')];
  const person = applicant();
  const reply = Bridge.reply(person, canada, fields);
  assert.deepEqual([...reply.fills].map(item => item.value), ['casey@example.invalid']);
  assert.deepEqual([...reply.files].map(item => item.i), [1]);
  assert.deepEqual([...reply.asked].map(item => item.question), ['Which spreadsheet tools have you used?']);
  Bridge.remember(person, reply.asked, 'Mock Co');
  Bridge.remember(person, reply.asked, 'Mock Co');
  assert.equal(person.asked.length, 1);
  assert.equal(Bridge.checked('not a list').length, 0);
  assert.equal(Bridge.checked([{ label: 5, max: -1, options: [null, 'Yes'] }])[0].label, '');
});

test('letters change with the employer, role and description, and file names are safe', () => {
  const person = applicant();
  person.profile.skills = ['SQL', 'Forecasting'];
  const first = ApplicationKit.letter(person, { ...canada, description: 'You will use SQL to report on inventory. Requirements: SQL and reporting.' });
  const second = ApplicationKit.letter(person, { ...canada, company: 'Other Ltd', title: 'Planner', description: 'You will own forecasting for our stores. Requirements: forecasting.' });
  assert(first.includes('Mock Co') && first.includes('Analyst'));
  assert(second.includes('Other Ltd') && second.includes('Planner') && !second.includes('Mock Co'));
  assert.notEqual(first, second);
  assert(!/RBC|autoapply/i.test(first + second));
  assert.equal(LetterFile.name(person, { company: 'A/B: <Mock>' }), 'Cover letter - Casey Tester - A B Mock.docx');
});

test('the bookmark carries the current form engine and is short enough for every browser', () => {
  const engine = load('autofill-engine.js').replaceAll('\r\n', '\n'), button = load('autofill-button.js');
  assert.equal(/^\/\/ engine (\w{64})$/m.exec(button)[1], createHash('sha256').update(engine).digest('hex'), 'Run make-button.mjs after changing autofill-engine.js');
  const Autofill = runInNewContext(`${button}\n${load('autofill.js')}\nAutofill`, { URL, VIEWS: {}, document: { addEventListener: () => {} }, location: { href: 'https://denish1996.github.io/autoapply-web/#autofill' } });
  const code = Autofill.code();
  // Safari and Firefox do nothing with a longer one.
  assert(code.length < 65536, `${code.length} characters`);
  // Nothing in it that a browser or a keyboard would write in another way.
  assert.match(code, /^javascript:[\w%.!*();,/?:@&=+$-]+$/);
  const program = decodeURIComponent(code.slice('javascript:'.length));
  assert(program.endsWith(')("https://denish1996.github.io/autoapply-web/bridge.html")'));
  assert.doesNotThrow(() => new Function(program));
  assert(!/\beval\(|new Function\(|import\(/.test(program));
});
