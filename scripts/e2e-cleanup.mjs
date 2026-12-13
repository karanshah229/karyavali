#!/usr/bin/env node
/**
 * Dev-only cleanup of e2e test clutter on karyavali-dev (projects the Maestro flows create and
 * leave behind when a run fails before its archive step).
 *
 *   node scripts/e2e-cleanup.mjs --project karyavali-dev                 # dry run: lists only
 *   node scripts/e2e-cleanup.mjs --project karyavali-dev --delete        # deletes the listed ones
 *   [--min-age-hours 3]   skip projects updated more recently (a run may still be going)
 *
 * Refuses any other project. What is deleted (rules in e2e-cleanup-select.mjs): projects that are
 * not Personal, whose owner and members are all e2e test users (phones from KV_PHONE_<n>, default
 * +91 90000 0000<1-4>, as apps/mobile/scripts/test-tools/maestro.mjs) and whose name is
 * "<flow prefix> <RUN>"; each with all its subcollections (recursive delete) and its project card,
 * plus the test users' inbox rows, pins and saved filters that point at it. Functions triggered
 * by the deletes (attachments → Storage objects) clean up after them as usual.
 *
 * Credentials: Application Default Credentials (`gcloud auth application-default login`) for an
 * account with access to karyavali-dev. The project id is passed explicitly; no global gcloud or
 * firebase config is read or changed. Uses firebase-admin from functions/node_modules.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseArgs, runPrefixes, selectProjects, selectUserDocs } from './e2e-cleanup-select.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_USERS = [1, 2, 3, 4];
const USER_COLLECTIONS = ['inbox', 'pins', 'savedFilters'];

function yamlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return yamlFiles(p);
    return p.endsWith('.yaml') ? [p] : [];
  });
}

function testPhones() {
  const cc = process.env.KV_COUNTRY_CODE ?? '91';
  return TEST_USERS.map((n) => {
    const phone = (process.env[`KV_PHONE_${n}`] ?? `900000000${n}`).replace(/\D/g, '');
    return `+${cc}${phone}`;
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const require = createRequire(path.join(root, 'functions', 'package.json'));
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: opts.project });
  const auth = getAuth();
  const db = getFirestore();

  const testPids = [];
  for (const phone of testPhones()) {
    try {
      const user = await auth.getUserByPhoneNumber(phone);
      const pid = user.customClaims?.pid;
      if (typeof pid === 'string') testPids.push(pid);
    } catch {
      // never signed in: owns nothing
    }
  }
  if (testPids.length === 0) {
    console.log('No e2e test users found; nothing to do.');
    return;
  }
  const yaml = yamlFiles(path.join(root, 'apps', 'mobile', 'maestro')).map((f) =>
    readFileSync(f, 'utf8'),
  );
  const prefixes = runPrefixes(yaml);

  const seen = new Map();
  for (const pid of testPids) {
    const snap = await db.collection('projects').where('memberIds', 'array-contains', pid).get();
    for (const d of snap.docs) seen.set(d.id, { id: d.id, ...d.data() });
  }
  const { remove, keep } = selectProjects([...seen.values()], {
    testPids,
    prefixes,
    now: Date.now(),
    minAgeMs: opts.minAgeHours * 3_600_000,
  });

  const userDocs = [];
  for (const pid of testPids) {
    for (const col of USER_COLLECTIONS) {
      const snap = await db.collection(`people/${pid}/${col}`).get();
      for (const d of snap.docs) userDocs.push({ path: d.ref.path, ...d.data() });
    }
  }
  const rows = selectUserDocs(
    userDocs,
    remove.map((p) => p.id),
  );

  console.log(`Test users: ${testPids.length}. Projects seen: ${seen.size}.`);
  console.log(`Kept ${keep.length}:`);
  for (const k of keep) console.log(`  keep   ${k.id}  ${k.name ?? ''}  (${k.reason})`);
  console.log(`To delete ${remove.length} projects and ${rows.length} inbox / pin / filter rows:`);
  for (const p of remove) console.log(`  delete ${p.id}  ${p.name}`);

  if (!opts.delete) {
    console.log('Dry run. Add --delete to delete the projects listed above.');
    return;
  }
  for (const p of remove) {
    await db.recursiveDelete(db.doc(`projects/${p.id}`));
    await db.doc(`projectCards/${p.id}`).delete();
    console.log(`  deleted ${p.id}`);
  }
  for (const r of rows) await db.doc(r.path).delete();
  console.log(`Deleted ${remove.length} projects and ${rows.length} rows.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
