// Node built-in test runner. Synthetic job postings only; no accounts or network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = file => readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const logic = read('job-search-v1.js');
const api = runInNewContext(logic + '\nJobSearch',{URL});
const find = (query, title, extra = {}, settings = {}) => api.evidence({title,...extra},api.compile(query),settings);

test('rank exact titles above title phrases, nearby terms and weaker evidence', () => {
  const titles = ['Analyst, Business Operations','Business Systems Analyst','Senior Business Analyst','Business Analyst'];
  const ranked = titles.map(title => ({title,evidence:find('business analyst',title)})).sort(api.compare('relevance'));
  assert.deepEqual(ranked.map(job => job.title),[...titles].reverse());
  assert(!find('business analyst','Account Manager',{searchHit:'business analyst',matched:['analyst']}));
  assert(!find('business analyst','Business Development Analyst'));
  assert(!find('data analyst','Data Center Security Analyst'));
  assert(!find('"data analyst"','Analyst, Data'));
  assert(find('"data analyst"','Senior Data Analyst'));
  assert(find('Analyst','Analysts'));
  assert(!find('Analyst','Psychoanalyst'));
});

test('punctuation, aliases, alternatives, and company searches', () => {
  for (const [query,title] of [
    ['C++ Developer','C++ Developer II'], ['C#','C# Programmer'], ['.NET','ASP.NET Developer'],
    ['QA','Quality Assurance Analyst'], ['Software Engineer','Senior Software Developer'],
    ['Senior Engineer','Sr. Engineer'],['front end','Front-End Developer'],['Power BI','PowerBI Consultant'],
    ['accountant, nurse','Registered Nurse'], ['data analyst OR project manager','IT Project Manager'],
    ['développeur','Developpeur web']
  ]) assert(find(query,title), `${query} => ${title}`);
  assert(!find('C++','C# Developer'));
  assert(!find('Java','JavaScript Engineer'));
  assert(find('RBC','Client Advisor',{company:'Royal Bank of Canada'}));
  assert(!find('RBC','Client Advisor',{company:'RBC'},{titleOnly:true}));
  assert(api.compile('Business Analyst').anchors.includes('analyst'));
  assert.equal(api.compile('"Business Analyst"').anchors.length,0);
});

test('description evidence is explicit, not a historic search hit or automatic application permission', () => {
  const job = {matched:['Business Analyst'],searchHit:'Sales',autoApply:true,score:95,status:'matched'};
  assert(!find('business analyst','Sales Director',job));
  const evidence = find('business analyst','Sales Director',job,{descriptions:true});
  assert.equal(evidence.reason,'Description');
  assert.equal(find('SQL','Reporting Specialist',{matched:['SQL']}).reason,'Description');
  assert(!find('SQL','Reporting Specialist',{matched:['SQL'],freshness:{changed:true}}));
  assert(!find('SQL','Reporting Specialist',{searchHit:'SQL'}));
  assert(!api.canBatch({...job,evidence},70));
  assert(!api.canBatch({...job,catalog:'workday'},70));
  assert(!api.canBatch({...job,autoApply:false},70));
  assert(!api.canBatch({...job,freshness:{changed:true}},70));
  assert(!api.canBatch({...job,status:'submitted'},70));
  assert(api.canBatch(job,70));
  assert(!api.queueReady({...job,autoApply:false}));
  assert(!api.queueReady({...job,freshness:{closed:true}}));
  assert(!api.queueReady({...job,status:'needs_input'}));
  assert(api.queueReady(job));
});

test('deduplicate public mirrors while retaining the account record and its actions', () => {
  const account = {id:'saved-in-account',title:'Systems Analyst',company:'Example',location:'Toronto, ON',url:'https://job-boards.greenhouse.io/example/jobs/12'};
  const mirror = {...account,catalog:'greenhouse',url:'https://boards.greenhouse.io/example/jobs/12?gh_src=external'};
  const other = {...mirror,url:'https://example.org/other',location:'Toronto'};
  const hidden = {...other,url:'https://example.org/third',location:'Chicago'};
  const result = api.combine([account],[mirror,other,hidden],'relevance',new Set([api.identity(hidden)]));
  assert.equal(result.length,1);
  assert.equal(result[0],account);
  assert(api.safeListing('workday','https://example.wd3.myworkdayjobs.com/external/job/X/Role_ID'));
  assert(!api.safeListing('workday','https://notmyworkdayjobs.com/external/job/X/Role_ID'));
  assert(!api.safeListing('workday','javascript:alert(1)'));
  assert(!api.safeListing('ashby','https://jobs.ashbyhq.com@other.example/company/abc'));
});

test('public results must meet date, country, workplace, employment and exclusion filters', () => {
  const exposed = runInNewContext([
    read('country-index-v1.js'),read('job-countries-v1.js'),logic,read('places-v1.js'),read('job-facts.js'),read('career-index-v1.js'),
    '({select,JobSearch,Places})'
  ].join('\n'),{URL,importScripts(){},self:{}});
  const now = Date.parse('2026-12-19T00:00:00Z');
  const example = {
    company:'Example',title:'Business Analyst',country_iso:'CA',location:'Toronto, ON',is_stale:false,
    url:'https://job-boards.greenhouse.io/example/jobs/123',employment_type:'FULL_TIME',
    workplace_type:'hybrid',posted_at:'2026-12-16T00:00:00Z'
  };
  const query = exposed.JobSearch.compile('Business Analyst');
  const run = (data={},{places = ['CA'],...filters}={})=>{
    const chosen = exposed.Places.compile(places);
    return exposed.select({...example,...data}, {source:'greenhouse',updated:now}, {places:chosen,codes:exposed.Places.codes(chosen),...filters},query,now);
  };
  const paid = {salary_min:90000,salary_max:110000,salary_currency:'CAD',salary_period:'YEAR'};
  assert(run({}, {emp:['fulltime'],workplace:['hybrid'],places:['CA:Toronto']}));
  assert.equal(run(paid).pay.max,110000);
  assert(!run({is_stale:true}));
  assert(!run({application_deadline:'2026-12-17T00:00:00Z'}));
  assert(!run({posted_at:'2027-01-01T00:00:00Z'}));
  assert(!run({posted_at:'2026-10-10T00:00:00Z'}));
  assert(!run({posted_at:null}));
  assert(!run({company:'Example (Nonpublic Postings)'}));
  assert(!run({}, {days:1}));
  assert(!run({}, {skip:['Example']}));
  assert(!run({}, {exclude:['analyst']}));
  assert(!run({}, {places:['US']}));
  assert(run({}, {places:['US','CA:Toronto']}));
  assert(run({}, {places:[]}));
  assert(!run({}, {places:['CA:Montreal']}));
  assert(!run({}, {emp:['internship']}));
  assert(!run({}, {workplace:['remote']}));
  assert(run({}, {levels:['mid'],cats:['business']}));
  assert(!run({}, {levels:['lead']}));
  assert(!run({}, {cats:['health']}));
  // A minimum counts only for postings that state their pay.
  assert(!run({}, {pay:50000}));
  assert(run(paid, {pay:100000}));
  assert(!run(paid, {pay:200000}));
});
