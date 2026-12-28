// What a posting says about itself. Invented postings only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const Facts = runInNewContext(['job-search-v1.js', 'job-facts.js'].map(load).join('\n') + '\nJobFacts', { URL });
const pay = raw => Facts.payText(Facts.pay(raw, raw.country));

test('levels come from the title, and a plain title is open to more than one', () => {
  const cases = { 'Business Analyst Intern': 'intern', 'Senior Data Analyst': 'senior', 'Director of Finance': 'lead', 'Staff Platform Engineer': 'lead', 'Principal Designer': 'lead',
    'Junior Accountant': 'entry junior', 'New Grad Software Engineer': 'entry junior', 'Data Analyst II': 'mid', 'Business Analyst': 'junior mid', 'Project Manager': 'mid senior',
    'HR Business Partner': 'junior mid', 'Lead Generation Specialist': 'junior mid', 'Staff Accountant': 'junior mid' };
  for (const [title, expected] of Object.entries(cases)) assert.equal(Facts.levels(title).join(' '), expected, title);
  assert.deepEqual([0, 2, 4, 6, 12].map(Facts.levelFor), ['entry', 'junior', 'mid', 'senior', 'lead']);
});

test('kinds of work, the most specific first', () => {
  const cases = { 'Machine Learning Engineer': 'ai', 'Data Analyst': 'data', 'Full Stack Developer': 'software', 'Registered Nurse': 'health', 'IT Project Manager': 'project', 'Payroll Specialist': 'finance',
    'Business Systems Analyst': 'business', 'Data Entry Clerk': 'admin', 'Truck Driver': 'transport', Cook: 'hospitality', 'Customer Service Representative': 'support' };
  for (const [title, expected] of Object.entries(cases)) assert.equal(Facts.categories(title)[0], expected, title);
});

test('pay is read from numbers, from a summary line and from the text, or not at all', () => {
  assert.equal(pay({ salary_min: 214000, salary_max: 336000, salary_currency: 'USD', salary_period: 'YEAR' }), '$214k – $336k/yr');
  assert.equal(pay({ salary_summary: '$21.25 to $23.50 hourly', salary_currency: 'CAD', salary_period: 'HOUR', country: 'CA' }), 'CA$21.25 – CA$23.50/hr');
  assert.equal(pay({ salary_summary: 'CA$102K – CA$143K • Offers Equity' }), 'CA$102k – CA$143k/yr');
  // Some boards leave the period out. Euros by the thousand are a month's pay.
  assert.equal(pay({ salary_min: 5500, salary_max: 7000, salary_currency: 'EUR' }), '€5,500 – €7,000/mo');
  assert.equal(pay({}), '');
  assert.equal(Facts.payText(Facts.payIn('The salary range for this role is $95,000 - $120,000 per year.', 'CA')), 'CA$95k – CA$120k/yr');
  assert.equal(Facts.payIn('We raised $20 million in funding and manage $3,000,000 in assets.', 'US'), null);
  assert(Facts.paysEnough({ min: 40, max: 50, per: 'HOUR' }, 90000, 'YEAR'));
  assert(!Facts.paysEnough({ min: 20, max: 25, per: 'HOUR' }, 90000, 'YEAR'));
  assert(!Facts.paysEnough(null, 1, 'YEAR'));
});

const posting = ['About us', 'Mock Co builds payment tools for shops.', 'What you will do', '• Gather requirements from the payments team', '• Build dashboards for stakeholders', 'Requirements',
  '• 5+ years of experience as a business analyst', '• Bachelor’s degree in business or equivalent experience', '• Strong SQL', 'Nice to have', '• Snowflake', 'Benefits', 'Health insurance, a pension plan and paid vacation.',
  'We are unable to sponsor visas for this role.', 'Applications close on January 15, 2027.'].join('\n');

test('the summary keeps duties, requirements and extras apart', () => {
  const { duties, must, nice, about, thin } = Facts.summary(posting);
  assert.equal(thin, undefined);
  assert.deepEqual(plain(duties), ['Gather requirements from the payments team', 'Build dashboards for stakeholders']);
  assert.equal(must.length, 3);
  assert.deepEqual(plain(nice), ['Snowflake']);
  assert.match(about, /payment tools/);
  assert.equal(Facts.summary('One long line that says very little about the job.').thin, true);
});

test('small headings, hashtags and broken lines do not become points', () => {
  const marked = ['## The Job', '• Own the backlog of the payments team', '• Work with vendors and', 'internal teams on releases', 'Delivery & Quality', '• Run UAT with testers',
    '*Basic Qualifications*', '• Experience with SQL', '• Knowledge of Jira', 'Technical Skills', '• Power BI', '• Education: a degree in business', 'Ideally, you will also have', '• Snowflake',
    'What this role is not', '• A people manager job', '#LI-Remote #LI-AB1'].join('\n');
  const first = Facts.summary(marked);
  assert.deepEqual(plain(first.duties), ['Own the backlog of the payments team', 'Work with vendors and internal teams on releases', 'Run UAT with testers']);
  assert.deepEqual(plain(first.must), ['Experience with SQL', 'Knowledge of Jira', 'Power BI', 'Education: a degree in business']);
  assert.deepEqual(plain(first.nice), ['Snowflake']);
  const bare = ['Job Description:', 'Greets every customer at the counter', 'KNOWLEDGE, SKILLS, AND ABILITIES REQUIRED', 'Knowledge of cash handling', 'Basic computer skills', 'Certification / Registration / License', 'None Required.',
    'Valid driver’s license', 'Preferred Job Requirements', 'Experience in retail', 'Time Type', 'Full time', 'About Mock Stores, Inc.', 'Mock Stores has forty shops.'].join('\n');
  const second = Facts.summary(bare);
  assert.deepEqual(plain(second.duties), ['Greets every customer at the counter']);
  assert.deepEqual(plain(second.must), ['Knowledge of cash handling', 'Basic computer skills', "Valid driver's license"]);
  assert.deepEqual(plain(second.nice), ['Experience in retail']);
  assert.match(second.about, /forty shops/);
});

test('years, schooling, sponsorship, the last day and benefits are found only when they are stated', () => {
  const facts = Facts.read({ title: 'Business Analyst', url: 'https://jobs.lever.co/mock/1' }, posting);
  assert.equal(facts.years.min, 5);
  assert.deepEqual([facts.education.rank, facts.education.flexible], [3, true]);
  assert.equal(facts.sponsorship, 'no');
  assert.equal(new Date(facts.deadline).toISOString().slice(0, 10), '2027-01-15');
  assert.deepEqual(plain(facts.benefits), ['Health insurance', 'Retirement savings', 'Paid vacation']);
  const bare = Facts.read({ title: 'Cook', url: 'https://jobs.lever.co/mock/2' }, 'Our restaurant has served the city for over 25 years.');
  assert.deepEqual([bare.years, bare.education, bare.sponsorship, bare.deadline, bare.benefits.length, bare.clearance], [null, null, '', 0, 0, false]);
});

test('years of experience are the applicant’s, not the employer’s', () => {
  const years = text => plain(Facts.years(text));
  assert.deepEqual(years('Payments domain 4+ years'), { min: 4, max: 0 });
  assert.deepEqual(years('5+ years of hands-on experience in business analysis or technical consulting.'), { min: 5, max: 0 });
  assert.deepEqual(years('5-7 years of combined experience in finance and consulting.'), { min: 5, max: 7 });
  assert.equal(years('With 40 years in business, our people have deep experience.'), null);
  assert.equal(years('A startup spirit backed by 15+ years of experience.'), null);
  assert.equal(years('Our firm brings over 100 years of experience to every client.'), null);
});

test('postings without marks: topics, header fields and work that has no heading', () => {
  // The work comes first and only what follows it is named.
  const first = Facts.summary(['Address:', '50 Mock Drive', 'Job Family Group:', 'Real Estate', 'Our purpose is simple: good buildings for everyone who uses them.', 'Monitors and tracks the performance of each building.',
    'Plans the maintenance of heating and cooling systems.', 'Responds to requests of building occupants.', 'Qualifications:', 'Experience with building systems', 'Good understanding of safety rules'].join('\n'));
  assert.deepEqual(plain(first.duties), ['Monitors and tracks the performance of each building.', 'Plans the maintenance of heating and cooling systems.', 'Responds to requests of building occupants.']);
  assert.equal(first.must.length, 2);
  // "Stakeholder Management" names the lines under it. The degree is only nice to have here.
  const text = ['Job Description', 'What is the opportunity?', 'You join a team that builds the payment tools of the bank.', 'What will you do?', 'Stakeholder Management', 'Partner with business and technology teams to agree on priorities and dates.',
    'Requirements Gathering', 'Write down what the business needs in stories that developers can build from.', 'What do you need to succeed?', 'Must-have', 'Payments domain 5+ years', 'High level of attention to detail', 'Nice-to-have', 'Master’s degree in business',
    'What’s in it for you?', 'Paid vacation and a bonus program', 'Additional Job Details', 'City:', 'Toronto'].join('\n');
  const facts = Facts.read({ title: 'Business Analyst', url: 'https://jobs.lever.co/mock/3' }, text);
  assert.deepEqual(plain(facts.summary.duties), ['You join a team that builds the payment tools of the bank.', 'Partner with business and technology teams to agree on priorities and dates.', 'Write down what the business needs in stories that developers can build from.']);
  assert.deepEqual(plain(facts.summary.must), ['Payments domain 5+ years', 'High level of attention to detail']);
  assert.deepEqual(plain(facts.summary.nice), ["Master's degree in business"]);
  assert.deepEqual([facts.years.min, facts.education], [5, null]);
});

test('an employer’s site is used only when it is known for certain', () => {
  const domain = job => Facts.domain({ company: '', ...job });
  assert.equal(domain({ company: 'Royal Bank of Canada', url: 'https://rbc.wd3.myworkdayjobs.com/x/job/1' }), 'rbc.com');
  assert.equal(domain({ company: 'Mock Tools', site: 'https://www.mocktools.example/about', url: 'https://jobs.lever.co/mock/1' }), 'mocktools.example');
  assert.equal(domain({ company: 'Mock Tools', url: 'https://careers.mocktools.co.uk/job/1' }), 'mocktools.co.uk');
  assert.equal(domain({ company: 'Unknown Mock Ltd', url: 'https://job-boards.greenhouse.io/unknown/jobs/1' }), '');
});
