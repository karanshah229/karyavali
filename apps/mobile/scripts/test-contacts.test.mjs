// Unit test of the test-contacts script (no phone): node --test scripts/test-contacts.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deleteOurs, inParallel, insertContact, insertDetails, OURS, parseRows, quote } from './test-contacts.mjs'; // prettier-ignore

test('every contact is written to the test account', () => {
  const line = insertContact({ id: 'c7' });
  assert.match(line, /raw_contacts/);
  assert.match(line, /account_type:s:com\.karyavali\.testcontacts/);
  assert.match(line, /account_name:s:karyavali-test/);
  assert.match(line, /sourceid:s:c7/);
});

test('names and numbers hang on the phone id of that contact', () => {
  const lines = insertDetails(
    { name: "O'Neil", phones: [{ number: '+44 7700 900001', label: 'home' }] },
    12,
  );
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.includes("'raw_contact_id:i:12'")));
  assert.ok(lines[0].includes(`'data1:s:O'\\''Neil'`));
  assert.ok(lines[1].includes("'data1:s:+44 7700 900001'") && lines[1].includes("'data2:i:1'"));
});

test('a delete always names the test account, in the address and in the condition', () => {
  const line = deleteOurs();
  assert.ok(line.includes('account_type=com.karyavali.testcontacts&account_name=karyavali-test'));
  assert.ok(line.endsWith(`--where ${quote(OURS)}`));
  assert.equal(OURS, "account_type='com.karyavali.testcontacts' AND account_name='karyavali-test'");
});

test('reads the ids the phone gave', () => {
  const out = 'Row: 0 _id=12, sourceid=c3\r\nRow: 1 _id=15, sourceid=c10\r\n';
  assert.deepEqual([...parseRows(out)], [['c3', 12], ['c10', 15]]); // prettier-ignore
  assert.equal(parseRows('No result found.\n').size, 0);
});

test('waits for every group of commands', () => {
  assert.equal(inParallel(['a', 'b', 'c'], 2), 'a &\nb &\nwait\nc &\nwait\n');
});
