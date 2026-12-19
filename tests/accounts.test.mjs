
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const getSource = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const exampleId = '640559ce-4f51-467f-b455-a1ab3ee0363a';

test('an account must be confirmed, and editable user data never grants admin', () => {
  const account = runInNewContext(getSource('accounts.js') + '\nAccount', {URL,actions:{}});
  const user = {id:exampleId,email:'someone@example.invalid',user_metadata:{autoapply_role:'admin'}, role:'admin'};
  assert.equal(account.claims(user), null);
  user.email_confirmed_at = '2025-01-01';
  assert.equal(account.claims(user).role, 'member');
  user.app_metadata = {autoapply_role:'admin'};
  assert.equal(account.claims(user).role, 'admin');
  user.banned_until = '2099-01-01';
  assert.equal(account.claims(user), null);
});

test('device data is inaccessible before validation and on another account’s sign-in', () => {
  const memory = new Map();
  const desk = runInNewContext(getSource('local-store.js') + '\nDesk', {localStorage:{
    getItem:name => memory.get(name) ?? null,
    setItem:(name,value) => memory.set(name,value),
    removeItem:name => memory.delete(name),
  }});
  assert.equal(desk.current(), null);
  assert.throws(() => desk.select('private'), /Sign in/);
  desk.bind(exampleId);
  desk.select('private');
  assert.equal(desk.current(), 'private');
  const another = '0f96e3a8-4a2d-4d9b-9414-b3b04c9049bb';
  memory.set(desk.accountKey, another);
  assert.equal(desk.current(), null);
  assert.throws(() => desk.bind(another), /change accounts/);
  desk.close(true);
  assert.equal(memory.get(desk.accountKey),another);
});
