// Run from the web repository with Node's built-in test runner. No network or location permission required.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { api, countries } = runInNewContext([
  read('country-index-v1.js'),
  read('job-countries-v1.js'),
  '({ api: JobCountries, countries: COUNTRY_INDEX.countries })'
].join('\n'));
const map = JSON.parse(read('country-map-v1.json'));

test('every listed country has a map entry and matches by name and ISO code', () => {
  const codes = new Set(countries.map(([id]) => id));
  assert.equal(codes.size, 250);
  assert.deepEqual(new Set(map.map(row => row[0])), codes);
  for (const [id, three, name] of countries) {
    for (const location of [id, three, name, `Remote · ${name}`, `City, ${name}`]) {
      assert.deepEqual([...api.jobCodes({location})], [id], location);
    }
  }
});

test('addresses, multi-location postings and verified employer fields', () => {
  const cases = [
    ['San Jose, CA', 'US'], ['Toronto, ON', 'CA'], ['London, ON (Hybrid)', 'CA'],
    ['London, UK', 'GB'], ['Indianapolis, IN', 'US'], ['Bengaluru, IN', 'IN'],
    ['Vancouver, WA', 'US'], ['Sydney, NSW', 'AU'], ['São Paulo', 'BR'],
    ['Remote - UAE', 'AE'], ['Remote', ''], ['New York, NY · Toronto, ON', 'CA US'],
    ['Remote (US/Canada)', 'CA US'], ['United States, Georgia', 'US']
  ];
  for (const [location, expected] of cases) {
    assert.equal([...api.jobCodes({location})].sort().join(' '), expected, location);
  }
  const changed = {location:'Berlin', places:['United States'], freshness:{changed:true}};
  assert.equal(api.matches(changed, 'US'), false);
  assert.equal(api.matches(changed, 'DE'), true);
  assert.equal(api.matches({location:'Remote', freshness:{countries:['ES']}}, 'ES'), true);
  assert.equal(api.matches({location:'Remote'}, ''), true);
  assert.equal(api.matches({location:'North America', places:['United States']}, 'US'), false);
});

test('country lookup handles cities, small enclaves, coasts and points outside land', () => {
  for (const [x, y, expected] of [
    [-79.38,43.65,'CA'], [-122.42,37.77,'US'], [-0.13,51.51,'GB'], [77.59,12.97,'IN'],
    [151.21,-33.87,'AU'], [12.4534,41.9029,'VA'], [103.82,1.35,'SG'], [0,0,'']
  ]) assert.equal(api.findCountry(map, x, y), expected);
});

test('preserve manual overrides and use a profile only as a default', () => {
  const user = {profile:{location:{country:'Canada'}}};
  const fresh = {};
  api.initialize(fresh, user);
  assert.equal(fresh.country, 'CA');
  assert.equal(fresh.countryMode, 'auto');
  const previous = {where:'UK'};
  api.initialize(previous, user);
  assert.equal(previous.country, 'GB');
  assert.equal(previous.countryMode, 'manual');
  const all = {country:'',countryMode:'manual'};
  api.initialize(all, user);
  assert.equal(all.country, '');
});
