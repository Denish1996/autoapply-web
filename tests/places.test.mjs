// Places to search in. No network, no location permission.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const Places = runInNewContext(['country-index-v1.js', 'job-countries-v1.js', 'job-search-v1.js', 'places-v1.js'].map(load).join('\n') + '\nPlaces', { URL });
const inside = (job, ids) => Places.match(job, Places.compile(ids));

test('a posting matches a city by any of its names, but only in the right country', () => {
  for (const location of ['Toronto, ON', 'North York, Ontario, Canada', 'Hybrid - Toronto; Remote - US']) assert(inside({ location }, ['CA:Toronto']), location);
  assert(inside({ location: 'New York, NY' }, ['US:New York City']));
  assert(!inside({ location: 'London, UK' }, ['CA:London']));
  assert(!inside({ location: 'Vancouver, WA' }, ['CA:Vancouver']));
  assert(!inside({ location: 'Montreal, QC' }, ['CA:Toronto']));
  assert(inside({ location: 'Montreal, QC' }, ['CA:Toronto', 'CA:Montreal']));
});

test('whole countries, remote work and places typed by hand', () => {
  assert(inside({ location: 'Halifax, NS' }, ['CA']));
  assert(!inside({ location: 'Austin, TX' }, ['CA']));
  assert(inside({ location: 'Remote, Canada', workplace: 'remote' }, ['CA:remote']));
  assert(!inside({ location: 'Toronto, ON', workplace: 'hybrid' }, ['CA:remote']));
  assert(inside({ location: 'Kelowna, BC, Canada' }, ['CA:~Kelowna']));
  assert(!inside({ location: 'Kelowna, BC, Canada' }, ['CA:~Banff']));
  // Without a choice nothing is left out.
  assert(inside({ location: 'Anywhere at all' }, []));
  assert.deepEqual(plain(Places.codes(Places.compile(['CA:Toronto', 'CA:remote', 'US']))), ['CA', 'US']);
  assert.deepEqual(plain(Places.codes(Places.compile(['CA', '~Springfield']))), []);
});

test('only known places are kept, and the applicant’s own city is the start', () => {
  assert.deepEqual(plain(Places.clean(['CA:Toronto', 'CA:Toronto', 'ZZ', '<b>', '', null, 'CA:remote'])), ['CA:Toronto', 'CA:remote']);
  assert.deepEqual(plain(Places.home({ location: { city: 'North York', country: 'Canada' } })), ['CA:Toronto', 'CA:remote']);
  assert.deepEqual(plain(Places.home({ location: { country: 'India' } })), ['IN']);
  assert.deepEqual(plain(Places.home({})), []);
  assert.equal(Places.label('US:remote'), 'Remote in USA');
  assert.equal(Places.long('CA:Toronto'), 'Toronto, Canada');
});

test('typing finds cities by other names, countries, and otherwise takes the words', () => {
  assert.equal(Places.search('bangalore')[0].id, 'IN:Bengaluru');
  assert.equal(Places.search('canada')[0].id, 'CA');
  assert(Places.search('canada').some(item => item.id === 'CA:remote'));
  assert.equal(Places.search('Kelowna', 'CA').at(-1).id, 'CA:~Kelowna');
  assert.equal(Places.groups('CA')[0].code, 'CA');
});
