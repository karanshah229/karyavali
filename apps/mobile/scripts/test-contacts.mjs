#!/usr/bin/env node
/**
 * Puts generated contacts on a development phone, and takes exactly those off again (KD-97, large
 * contact lists). For the development phone only: the names and numbers belong to nobody.
 *
 *   node scripts/test-contacts.mjs add 2000 [--serial <id>]
 *   node scripts/test-contacts.mjs status   [--serial <id>]
 *   node scripts/test-contacts.mjs remove   [--serial <id>]
 *
 * Every test contact is in an account of its own (ACCOUNT below), which no app or person uses.
 * Adding only writes to that account, removing only deletes from it, and both check that the number
 * of other contacts stayed the same. `add` first removes test contacts that are still there.
 * Android may drop the test contacts by itself when an account on the phone is added or removed.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { listDevices, makeAdb, takeOpt } from './test-tools/adb.mjs';
import { readLock, tryAcquire, withPhoneLock } from '../../../scripts/phone-lock.mjs';
import { addressBook } from '../src/test/address-book.ts';

export const ACCOUNT = { type: 'com.karyavali.testcontacts', name: 'karyavali-test' };
const MAX = 5000;
const RAW = 'content://com.android.contacts/raw_contacts';
const DATA = 'content://com.android.contacts/data';
export const OURS = `account_type='${ACCOUNT.type}' AND account_name='${ACCOUNT.name}'`;
/** Deleted for good, not kept as "deleted, to sync". Only our account can match. */
const AS_SYNC = `${RAW}?caller_is_syncadapter=true&account_type=${ACCOUNT.type}&account_name=${ACCOUNT.name}`;
/** Android's numbers for the label of a phone number. */
const PHONE_TYPE = { home: 1, mobile: 2, work: 3, other: 7 };

/** One word for the phone's shell. */
export const quote = (value) => `'${String(value).replaceAll("'", `'\\''`)}'`;

const insert = (uri, values) =>
  ['content', 'insert', '--uri', quote(uri)]
    .concat(
      Object.entries(values).flatMap(([k, v]) => [
        '--bind',
        quote(`${k}:${typeof v === 'number' ? 'i' : 's'}:${v}`),
      ]),
    ) // prettier-ignore
    .join(' ');

export const insertContact = (contact) =>
  insert(RAW, { account_type: ACCOUNT.type, account_name: ACCOUNT.name, sourceid: contact.id });

/** The name and numbers of a contact that is on the phone as `rawId`. */
export const insertDetails = (contact, rawId) => [
  insert(DATA, {
    raw_contact_id: rawId,
    mimetype: 'vnd.android.cursor.item/name',
    data1: contact.name,
  }),
  ...contact.phones.map((p) =>
    insert(DATA, {
      raw_contact_id: rawId,
      mimetype: 'vnd.android.cursor.item/phone_v2',
      data1: p.number,
      data2: PHONE_TYPE[p.label] ?? 7,
    }),
  ),
];

export const deleteOurs = () => `content delete --uri ${quote(AS_SYNC)} --where ${quote(OURS)}`;

/** "Row: 0 _id=12, sourceid=c3" lines to a map from our id to the phone's. */
export function parseRows(out) {
  return new Map(
    [...out.matchAll(/^Row: \d+ _id=(\d+), sourceid=(.*?)\s*$/gm)].map((m) => [m[2], Number(m[1])]),
  );
}

/** Commands as one script that runs `lanes` of them at a time (each takes about half a second). */
export const inParallel = (commands, lanes = 8) =>
  commands.map((c, i) => `${c} &${(i + 1) % lanes === 0 ? '\nwait' : ''}`).join('\n') + '\nwait\n';

function phone(serial) {
  const adb = makeAdb(serial);
  const dir = mkdtempSync(join(tmpdir(), 'kv-contacts-'));
  const local = join(dir, 'run.sh');
  const remote = '/data/local/tmp/kv-test-contacts.sh';
  /** Runs a script on the phone; a file, so names and quotes arrive as they are. */
  const sh = (script) => {
    writeFileSync(local, script);
    const push = adb.run(['push', local, remote]);
    if (push.status !== 0) throw new Error(`adb push failed: ${push.stderr}`);
    const r = adb.run(['shell', 'sh', remote], { timeout: 600_000 });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    if (r.status !== 0 || /^Error|Exception/m.test(out))
      throw new Error(`The phone refused: ${out.trim().slice(0, 600) || r.error}`);
    return out;
  };
  const query = (where) =>
    sh(`content query --uri ${quote(RAW)} --projection _id:sourceid --where ${quote(where)}\n`);
  return {
    sh,
    ours: () => parseRows(query(`${OURS} AND deleted=0`)),
    others: () =>
      (query(`deleted=0 AND (account_type IS NULL OR NOT (${OURS}))`).match(/^Row: /gm) ?? [])
        .length,
    close: () => {
      adb.run(['shell', 'rm', '-f', remote]);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function remove(p) {
  const before = p.ours().size;
  if (before > 0) p.sh(`${deleteOurs()}\n`);
  const left = p.ours().size;
  if (left > 0) throw new Error(`${left} test contacts are still on the phone.`);
  return before;
}

function add(p, count) {
  remove(p);
  const book = addressBook(count);
  // One first: if this phone does not take contacts this way, stop before writing thousands.
  p.sh(`${insertContact(book[0])}\n`);
  if (p.ours().size !== 1) throw new Error('The phone did not keep the first test contact.');
  p.sh(inParallel(book.slice(1).map(insertContact)));
  const ids = p.ours();
  const size = 250;
  for (let at = 0; at < book.length; at += size) {
    const part = book.slice(at, at + size).filter((c) => ids.has(c.id));
    p.sh(inParallel(part.flatMap((c) => insertDetails(c, ids.get(c.id)))));
    console.log(`${Math.min(at + size, book.length)} of ${count}`);
  }
  return ids.size;
}

async function main() {
  const args = process.argv.slice(2);
  const wanted = takeOpt(args, '--serial');
  const [cmd, n] = args;
  const count = Number(n);
  if (
    !['add', 'remove', 'status'].includes(cmd) ||
    (cmd === 'add' && !(Number.isInteger(count) && count > 0 && count <= MAX))
  ) {
    console.error(`Usage: node scripts/test-contacts.mjs add <1-${MAX}> | remove | status [--serial <id>]`); // prettier-ignore
    process.exit(1);
  }
  const devices = listDevices();
  const serial = wanted ?? (devices.length === 1 ? devices[0] : null);
  if (!serial || !devices.includes(serial))
    throw new Error(`Choose a phone with --serial. Attached: ${devices.join(', ') || 'none'}`);

  const run = () => {
    const p = phone(serial);
    try {
      const others = p.others();
      if (cmd === 'add') console.log(`Added ${add(p, count)} test contacts.`);
      if (cmd === 'remove') console.log(`Removed ${remove(p)} test contacts.`);
      const now = p.others();
      console.log(`On the phone: ${p.ours().size} test contacts, ${now} others.`);
      if (now !== others) throw new Error(`Other contacts changed: ${others} before, ${now} now.`);
    } finally {
      p.close();
    }
  };
  // Under a phone lock this checkout already holds, keep it; otherwise hold one for this run.
  const held = readLock();
  if (held && !held.stale && tryAcquire(held.purpose).ok) run();
  else await withPhoneLock('test contacts', run, { wait: false });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
