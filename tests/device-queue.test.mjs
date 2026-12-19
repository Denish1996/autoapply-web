
// Synthetic postings only. No accounts, provider requests or real submissions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const endpoint = 'https://api.worklittle.com/job-boards/mock-board/jobs/mock-role';
const ref = { board:'mock-board', externalId:'mock-role' };
const person = {
  profile:{ firstName:'Casey', lastName:'Tester', email:'casey@example.invalid' },
  settingsRevision:8, answers:[{question:'CAPTCHA code', answer:'not permitted'}],
};
const visibleJob = () => ({
  organization:{ slug:'mock-board', name:'Mock Employer' },
  job:{ id:'mock-role', title:'Analyst', accepting_applicants:true,
    application_fields:[{kind:'builtin', id:'name', required:true}, {kind:'builtin', id:'email', required:true}] },
});
const kit = fetch => runInNewContext(load('application-kit.js') + '\nApplicationKit', {
  URL, fetch, AbortSignal, Date,
});

test('links restrict direct submission to a documented public employer route', () => {
  const api = kit();
  assert.equal(api.provider(endpoint).endpoint, endpoint);
  assert.equal(api.provider('https://api.worklittle.com.evil.example/job-boards/mock-board/jobs/mock-role').endpoint, undefined);
  assert.equal(api.provider(endpoint + '/something-else').endpoint, undefined);
  for (const url of [
    'http://api.worklittle.com/job-boards/mock-board/jobs/mock-role',
    'https://login@example.org/job', 'https://127.0.0.1/job', `${endpoint}?code=123`,
  ]) assert.equal(api.safeLink(url), '');
  assert.equal(api.known(person, 'CAPTCHA code'), '');
});

test('gated, changed and incompatible employer forms do not acquire a send spec', () => {
  const api = kit();
  const item = {url:endpoint};
  const valid = visibleJob();
  assert.equal(api.assess(valid,ref,person,item).state, 'review');
  assert.equal(api.assess(valid,ref,{...person,profile:{}},item).state, 'details');
  for (const flag of ['requires_login','requires_consent','captcha_required','email_verification_required']) {
    const gated = {...valid,features:{[flag]:true}};
    assert.equal(api.assess(gated,ref,person,item).state, 'ready');
  }
  valid.job.application_fields.push({kind:'custom',id:'how-did-you-hear'});
  assert.equal(api.assess(valid,ref,person,item).spec, undefined);
  valid.job.accepting_applicants = false;
  assert.equal(api.assess(valid,ref,person,item).state, 'closed');
});

test('direct submission needs the exact approval, a scoped payload and a matching receipt', async () => {
  const requests = [];
  let receipt = {application:{id:'mock-receipt', job_id:'mock-role'}};
  const api = kit(async (url, options) => {
    requests.push({url, options});
    return new Response(JSON.stringify(receipt), {status:201});
  });
  const listing = visibleJob();
  listing.job.job_id = 'mock-role';
  const {spec} = api.assess(listing,ref,person,{url:endpoint});
  const controller = new AbortController();
  const item = {url:endpoint,state:'sending',spec,approval:JSON.stringify(spec)};
  const payload = await api.payload(person,item,controller.signal);
  await assert.rejects(api.sendApproved({...item,approval:null},payload,controller.signal), /Approval missing/);
  assert.equal(requests.length, 0);
  assert.equal((await api.sendApproved(item,payload,controller.signal)).receipt, 'mock-receipt');
  assert.deepEqual(JSON.parse(requests[0].options.body), {similar_job_alerts:false, email:person.profile.email, name:'Casey Tester'});
  assert.equal(requests[0].url, `${endpoint}/apply`);
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(requests[0].options.credentials, 'omit');
  receipt = {application:{id:'mock-receipt', job_id:'other-role'}};
  await assert.rejects(api.sendApproved(item,payload,controller.signal), /No reliable receipt/);
  controller.abort();
  await assert.rejects(api.sendApproved(item,payload,controller.signal), {name:'AbortError'});
  assert.equal(requests.length, 2);
});

test('interrupted preparation can resume but an interrupted send cannot', () => {
  const queue = runInNewContext(load('device-queue.js') + '\nDeviceQueue', {
    window:{ addEventListener() {} }, document:{ addEventListener() {} }, Date,
  });
  const profile = {jobs:[
    {state:'preparing',attempt:'p'}, {state:'sending',attempt:'s',approval:'old'},
    {state:'submitted',receipt:'r'}, {state:'verify',verifyAt:123},
  ]};
  assert.equal(queue.recover(profile), true);
  assert.deepEqual(profile.jobs.map(job => job.state), ['queued','check','submitted','verify']);
  assert.equal(profile.jobs[1].approval, null);
  assert.equal(profile.jobs[2].receipt, 'r');
  assert.equal(profile.jobs[3].verifyAt, 123);
  assert.equal(queue.recover(profile), false);
});
