// Reading a résumé, comparing keywords and making a version for one job. Synthetic people and postings only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const api = runInNewContext(['country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'application-materials.js', 'application-kit.js', 'form-answers.js',
  'direct-apply.js', 'letter-file.js', 'skill-list-v1.js', 'job-keywords.js', 'resume-reader.js', 'resume-file.js', 'resume-tailor.js', 'work-history.js', 'bridge.js'
].map(load).join('\n') + '\n({JobKeywords,ResumeReader,ResumeFile,ResumeTailor,WorkHistory,FormAnswers,ApplicationKit,Bridge})', {
  URL, AbortSignal, Date, File, Blob, Uint8Array, TextDecoder, Desk: { key: () => 'mock-key' }
});
const { JobKeywords, ResumeReader, ResumeFile, ResumeTailor, WorkHistory, FormAnswers, ApplicationKit, Bridge } = api;

const history = () => ({
  at: 1, summary: '',
  work: [
    { title: 'Reporting Analyst', company: 'Example Bank', location: 'Toronto, ON', from: '2021-03', to: '', current: true, points: ['Built Power BI dashboards for 40 store managers', 'Wrote SQL queries that cut month-end work from 3 days to 1', 'Ordered lunch for the team on Fridays'] },
    { title: 'Inventory Analyst', company: 'Sample Foods', location: 'Ottawa, ON', from: '2018', to: '2021-02', current: false, points: ['Counted stock in 12 stores every quarter', 'Trained 6 people on the scanner system'] }
  ],
  schools: [{ school: 'Mock University', degree: 'Bachelor of Commerce', field: 'Finance', location: 'Toronto, ON', from: '2014-09', to: '2018-04', notes: [] }],
  projects: [], certificates: ['PL-300 Power BI Data Analyst (2022)'], languages: ['English', 'French (basic)'], groups: [], extras: []
});
const person = (changes = {}) => ({ id: 'mock', settingsRevision: 1, resumes: [], answers: [], jobs: [],
  profile: { firstName: 'Casey', lastName: 'Tester', email: 'casey@example.invalid', phone: '+1 416 555 0100', location: { city: 'Toronto', state: 'Ontario', country: 'Canada' }, skills: ['SQL', 'Excel', 'Stakeholder reporting'], links: {}, history: history() }, ...changes });
const posting = (lines, extra = {}) => ({ url: 'https://jobs.example.test/1', title: 'Data Analyst', company: 'Mock Co', countryCode: 'CA', description: lines.join('\n'), ...extra });
const analyst = posting(['About us', 'We use Kubernetes for our own platform and offer dental benefits.', 'What you will do', 'Build Power BI dashboards and write SQL queries against Snowflake', 'Requirements', 'Experience with SQL, Excel, Power BI and Tableau', 'Forecasting and inventory management', 'Benefits', 'Free Salesforce training and gym membership']);

test('keywords come from the work and the requirements, not from benefits or ordinary words', () => {
  const words = JobKeywords.forPosting(analyst).map(word => word.name);
  for (const name of ['SQL', 'Excel', 'Power BI', 'Tableau', 'Snowflake']) assert(words.includes(name), name);
  for (const name of ['Salesforce', 'Kubernetes']) assert(!words.includes(name), name);
  const ordinary = JobKeywords.find('You excel in a fast team, go to market quickly and never rest. In other words, take a swift look at the outlook.');
  for (const name of ['Excel', 'Go', 'REST', 'Word', 'Swift', 'Outlook']) assert(!ordinary.has(name), name);
  assert(JobKeywords.find('Python, Go and Rust').has('Go'));
});

test('a comparison counts what the résumé says and only suggests what usually comes with it', () => {
  const found = JobKeywords.compare(person(), analyst);
  const have = found.have.map(word => word.name);
  assert(have.includes('Power BI') && have.includes('SQL') && have.includes('Excel'));
  assert(found.missing.some(word => word.name === 'Snowflake' && !word.near));
  const visual = JobKeywords.compare(person({ profile: { ...person().profile, history: { ...history(), certificates: [], work: [{ ...history().work[0], points: ['Used Power BI'] }] } } }),
    posting(['Requirements', 'Data visualization, SQL, Excel and Power BI']));
  assert.deepEqual(plain(visual.missing.map(word => [word.name, word.near])), [['data visualization', 'Power BI']]);
  assert.equal(JobKeywords.compare(person(), posting(['Help in the shop.'])), null);
});

test('dates are read in the ways people write them', () => {
  for (const [text, expected] of [['Jan 2020', '2020-01'], ['September 2019', '2019-09'], ['03/2021', '2021-03'], ['2021-03', '2021-03'], ['2018', '2018'], ['June ’17', '2017-06'], ['soon', '']]) assert.equal(ResumeReader.when(text), expected, text);
  assert.deepEqual(plain(ResumeReader.span('Analyst, Example Bank  Mar 2021 – Present')), { from: '2021-03', to: '', current: true, rest: 'Analyst, Example Bank' });
  assert.deepEqual(plain(ResumeReader.span('2016 - 2018')), { from: '2016', to: '2018', current: false, rest: '' });
  assert.equal(ResumeReader.span('Grew sales from 2000 units'), null);
});

test('jobs, schools and certificates are told apart', () => {
  const line = text => text.startsWith('• ') ? { text: text.slice(2), bullet: true } : { text };
  const { history: read, skills } = ResumeReader.parse(['Casey Tester', 'casey@example.invalid', 'WORK EXPERIENCE', 'Reporting Analyst\tMar 2021 – Present', 'Example Bank, Toronto, ON', '• Built Power BI dashboards', '• Wrote SQL queries',
    'Inventory Analyst\tJun 2018 – Feb 2021', 'Sample Foods, Ottawa, ON', '• Counted stock in 12 stores', 'EDUCATION', 'Bachelor of Commerce\t2014 – 2018', 'Mock University, Toronto, ON', 'SKILLS', 'SQL, Excel, Power BI', 'CERTIFICATIONS', 'PL-300 Power BI Data Analyst (2022)'].map(line));
  assert.deepEqual(plain(read.work.map(job => [job.title, job.company, job.from, job.to, job.current, job.points.length])),
    [['Reporting Analyst', 'Example Bank', '2021-03', '', true, 2], ['Inventory Analyst', 'Sample Foods', '2018-06', '2021-02', false, 1]]);
  assert.deepEqual(plain(read.schools.map(study => [study.degree, study.school, study.to])), [['Bachelor of Commerce', 'Mock University', '2018']]);
  assert.equal(read.certificates.length, 1);
  assert(skills.includes('Excel'));
});

test('a saved work history keeps only what belongs in it', () => {
  const clean = WorkHistory.clean({ at: 5, work: [{ title: 'Analyst', company: 7, from: '2021-13', to: '2022-01', current: true, points: ['One', '', 4], extra: 'x' }, {}], schools: 'no', projects: [{ name: 'Site', link: 'javascript:alert(1)' }], unknown: true });
  assert.deepEqual(plain(clean.work), [{ title: 'Analyst', company: '', location: '', from: '', to: '', current: true, points: ['One'] }]);
  assert.equal(clean.projects[0].link, '');
  assert.equal('unknown' in clean, false);
  assert.deepEqual(plain(WorkHistory.clean(null).schools), []);
});

test('a second résumé adds to the work history and never replaces anything', () => {
  const next = { work: [{ title: 'Reporting Analyst', company: 'Example Bank Inc.', from: '2020-01', current: true, points: ['Built Power BI dashboards for 40 store managers', 'Led a team of 3'] }, { title: 'Cashier', company: 'Mock Market', from: '2016', to: '2018', points: [] }] };
  const merged = WorkHistory.merge(history(), next);
  assert.equal(merged.work.length, 3);
  assert.equal(merged.work[0].from, '2021-03');
  assert.equal(merged.work[0].points.length, 4);
  assert.equal(merged.work[0].company, 'Example Bank');
});

test('past jobs nobody has checked yet say so, because Autopilot waits for that', () => {
  assert.deepEqual(plain(WorkHistory.entries({ profile: {} })), { work: [], schools: [], checked: true });
  const unchecked = WorkHistory.entries(person({ profile: { history: { ...history(), at: 0 } } }));
  assert.deepEqual([unchecked.checked, unchecked.work.length, unchecked.schools.length], [false, 2, 1]);
  const { work, schools, checked } = WorkHistory.entries(person());
  assert.equal(checked, true);
  assert.deepEqual(plain(work.map(job => [job.title, job.from, job.current])), [['Reporting Analyst', '2021-03', true], ['Inventory Analyst', '2018', false]]);
  assert(work[0].text.startsWith('• Built Power BI'));
  assert(schools[0].levels.includes("Bachelor's Degree"));
  for (const [degree, level] of [['B.Sc. Computer Science', "Bachelor's Degree"], ['MBA', 'MBA'], ['Business Analysis Graduate Certificate', 'Graduate Certificate'], ['Ontario College Diploma', 'College Diploma'], ['Ph.D. in Physics', 'Doctorate'], ['High School Diploma', 'High School Diploma']]) assert(WorkHistory.levels(degree).includes(level), degree);
  assert(!WorkHistory.levels('Ontario College Diploma').includes("Bachelor's Degree"));
  assert.equal(WorkHistory.levels('Something else').length, 0);
});

test('a résumé is read once, and never over a work history somebody has checked', () => {
  const file = { id: 'resume-file-1', name: 'Casey.pdf', isDefault: true };
  const fresh = person({ resumes: [file], profile: {} });
  assert.equal(WorkHistory.unread(fresh), file);
  assert.equal(WorkHistory.note(fresh, file.id, history()), true);
  assert.equal(WorkHistory.unread(fresh), null);
  assert.deepEqual([fresh.profile.history.work.length, 'at' in fresh.profile.history, WorkHistory.entries(fresh).checked], [2, false, false]);
  // Nothing is made for an employer from it before somebody has looked.
  assert.equal(ResumeTailor.ready(fresh), false);
  const checked = person({ resumes: [file] });
  assert.equal(WorkHistory.unread(checked), null);
  assert.equal(WorkHistory.note(checked, file.id, { work: [] }), false);
  assert.equal(checked.profile.history.work.length, 2);
});

test('a college diploma is never matched to a high school diploma', () => {
  assert.equal(FormAnswers.pick(['High School Diploma', "Bachelor's Degree"], ['College Diploma', 'Diploma']), -1);
  assert.equal(FormAnswers.pick(['High School Diploma', "Bachelor's Degree"], ['High School']), 0);
  assert.equal(FormAnswers.pick(['Diploma or certificate', "Bachelor's Degree"], ['Diploma']), 0);
});

test('past jobs on a form are left to the work history and never take general answers', () => {
  const field = (label, extra = {}) => ({ kind: 'text', type: 'text', label, required: true, ...extra });
  const fields = Bridge.checked([field('Company', { part: 'work', row: 1 }), field('Company', { part: 'work', row: 2 }), field('Email'), field('From (Inventory Analyst, Sample Foods)', { part: 'work', row: 2 })]);
  assert.deepEqual(plain(fields.map(item => [item.part, item.row])), [['work', 1], ['work', 2], ['', 0], ['work', 2]]);
  const applicant = person({ answers: [{ question: 'From (Inventory Analyst, Sample Foods)', answer: '06/2018' }] });
  applicant.profile.currentCompany = 'Example Bank';
  const checked = Bridge.reply(applicant, posting([]), fields);
  assert.deepEqual(plain(checked.fills.map(item => [item.i, item.value])), [[2, 'casey@example.invalid'], [3, '06/2018']]);
  assert.equal(checked.asked.length, 0);
  // Without a checked work history the first entry is the current job, as before.
  applicant.profile.history = null;
  applicant.answers = [];
  assert.deepEqual(plain(Bridge.reply(applicant, posting([]), fields).fills.map(item => [item.i, item.value])), [[0, 'Example Bank'], [2, 'casey@example.invalid']]);
  // The engine adds the entry to the label. The question is what stands before it.
  const numbered = Bridge.checked([1, 2].map(row => field(`Company (job ${row})`, { base: 'Company', part: 'work', row })));
  assert.deepEqual(plain(Bridge.reply(applicant, posting([]), numbered).fills.map(item => [item.i, item.value])), [[0, 'Example Bank']]);
});

test('a job in the work history answers "Have you worked for us?", its absence does not', () => {
  const ask = company => FormAnswers.answer(person(), { kind: 'select', type: '', label: `Have you ever worked for ${company}?`, options: ['Yes', 'No'] }, { company, url: 'https://jobs.example.test/1' });
  assert.equal(ask('Example Bank').value, 'Yes');
  assert.equal(ask('Other Bank').value, undefined);
});

test('a tailored résumé holds only the applicant’s own words, in a better order', () => {
  const applicant = person();
  const own = [...applicant.profile.skills, ...history().work.flatMap(job => [job.title, `${job.company}, ${job.location}`, ...job.points]), ...history().certificates, ...history().languages, 'Bachelor of Commerce, Finance', 'Mock University, Toronto, ON',
    'Mar 2021 – Present', '2018 – Feb 2021', 'Sep 2014 – Apr 2018'].join('\n').toLowerCase();
  const headings = ['Skills', 'Experience', 'Relevant experience', 'Other experience', 'Education', 'Certifications', 'Languages'];
  for (const job of [analyst, posting(['Requirements', 'Inventory control, stock counts, training new staff', 'Scanner systems, forklift and Kubernetes', 'SAP and warehouse management']), posting(['Requirements', 'Nursing, patient care, CPR and first aid', 'Charting in Epic EHR'])]) {
    const lines = ResumeTailor.textOf(ResumeTailor.build(applicant, job)).split('\n');
    for (const line of lines) assert(own.includes(line.toLowerCase()) || headings.includes(line), line);
    assert(!lines.includes('Inventory'));
  }
  const version = ResumeTailor.build(applicant, analyst);
  const points = version.sections.find(section => section.id === 'work').entries[0].points;
  assert.match(points[0].text, /Power BI|SQL/);
  assert.match(points.at(-1).text, /lunch/);
  assert.equal(version.sections.find(section => section.id === 'skills').points[0].asked, true);
  // A line the applicant switched off stays off. One switched on stays on.
  const hidden = ResumeTailor.build(applicant, { ...analyst, cv: { hide: [points[0].id], show: [points.at(-1).id] } }).sections.find(section => section.id === 'work').entries[0].points;
  assert.equal(hidden.find(point => point.id === points[0].id).on, false);
  assert.equal(hidden.find(point => /lunch/.test(point.text)).on, true);
});

test('nothing is tailored without a checked work history, and review is on by default', () => {
  assert.equal(ResumeTailor.on(person()), true);
  assert.equal(ResumeTailor.on(person({ tailor: false })), false);
  assert.equal(ResumeTailor.on(person({ profile: { history: { ...history(), at: 0 } } })), false);
  assert.equal(ResumeTailor.reviewed(person()), true);
  assert.equal(ResumeTailor.reviewed(person({ checkResume: false })), false);
  assert.equal(WorkHistory.pending(person({ resumes: [{ id: 'r' }], profile: {} })), true);
});

test('an employer gets the tailored résumé only once it is approved', () => {
  const applicant = person({ resumes: [{ id: 'own', name: 'Casey.pdf', isDefault: true, targetTitles: [] }] });
  const cv = { key: 'cv-1', name: 'Resume - Casey Tester - Mock Co.pdf', ok: true, off: false };
  assert.equal(ApplicationKit.chooseResume(applicant, { ...analyst, cv }).id, 'cv-1');
  assert.equal(ApplicationKit.chooseResume(applicant, { ...analyst, cv: { ...cv, ok: false } }).id, 'own');
  assert.equal(ApplicationKit.chooseResume(applicant, { ...analyst, cv: { ...cv, off: true } }).id, 'own');
});

test('the PDF is well formed, holds real text and stays within two pages', () => {
  const applicant = person();
  applicant.profile.history.work = Array.from({ length: 9 }, (_, i) => ({ ...history().work[i % 2], company: `Sample Employer ${i}`, points: Array.from({ length: 9 }, (_, n) => `Point ${n} about SQL reporting (${i}) that is long enough to need more than one line on the page when it is printed in a normal size`) }));
  const { pages, version } = ResumeTailor.plan(applicant, analyst);
  assert(pages.length <= 2, `${pages.length} pages`);
  assert(pages.every(page => page.items.every(item => item.x >= 0 && item.x + item.width <= page.width && item.y < page.height)));
  const text = Buffer.from(ResumeFile.pdf(pages, { title: 'Casey Tester – Resume', author: 'Casey Tester' })).toString('latin1');
  assert(text.startsWith('%PDF-1.4') && text.trimEnd().endsWith('%%EOF'));
  const table = Number(text.slice(text.lastIndexOf('startxref') + 9).trim().split('\n')[0]);
  assert.equal(text.slice(table, table + 4), 'xref');
  const places = text.slice(table).split('\n').filter(line => line.endsWith(' 00000 n '));
  assert(places.length > 6);
  places.forEach((line, i) => assert(text.slice(Number(line.slice(0, 10))).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  assert(text.includes('(Casey Tester) Tj'));
  assert(text.includes('about SQL reporting'));
  assert.equal(ResumeFile.writable(ResumeTailor.shown(version)), true);
  assert.equal(ResumeFile.writable({ contact: { name: 'Иван Иванов', line: [] }, sections: [] }), false);
});
