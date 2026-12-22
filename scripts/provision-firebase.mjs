#!/usr/bin/env node
// Provisions a Karyavali Firebase project idempotently. Safe to rerun: every step
// checks the current state first and only creates or changes what is missing.
//
//   node scripts/provision-firebase.mjs --project karyavali-dev            # dev (test numbers, debug SHAs)
//   node scripts/provision-firebase.mjs --project karyavali-prod --env prod # prod (neither)
//   node scripts/provision-firebase.mjs --project karyavali-dev --only auth,apps
//
// Options
//   --project <id>        required; the Google Cloud / Firebase project id
//   --env <dev|prod>      default: dev. Dev adds test phone numbers and debug-keystore SHAs.
//   --only <steps>        comma list of: apis,iam,firestore,rtdb,auth,apps,secrets
//   --sha <hex>           extra Android signing SHA-1/SHA-256 (repeatable), e.g. a release key
//   --firestore-location  default asia-south1
//   --rtdb-location       default asia-southeast1 (closest RTDB region to India)
//
// Needs: gcloud logged in with Owner (or equivalent) on the project, Blaze billing.
// Uses only Google REST APIs with a token from `gcloud auth print-access-token`;
// it never changes gcloud's global config. Secret values are generated in memory and
// sent straight to Secret Manager; they are never printed or written to disk.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CROSS_SERVICE_ROLE, STORAGE_SERVICE, storageAgent } from './storage-rules-iam.mjs';

// ---------------------------------------------------------------- settings

const FORBIDDEN_PROJECTS = new Set(['kamdhenu-todo']);

const APIS = [
  'firebase.googleapis.com',
  'firestore.googleapis.com',
  'firebasedatabase.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'fcm.googleapis.com',
  'fcmregistrations.googleapis.com',
  'firebaserules.googleapis.com',
  'cloudfunctions.googleapis.com',
  'cloudbuild.googleapis.com',
  'artifactregistry.googleapis.com',
  'run.googleapis.com',
  'eventarc.googleapis.com',
  'pubsub.googleapis.com',
  'secretmanager.googleapis.com',
  'cloudscheduler.googleapis.com',
  'compute.googleapis.com', // creates the default compute service account used by Functions v2
  'iam.googleapis.com',
  'storage.googleapis.com',
  STORAGE_SERVICE, // Cloud Storage for Firebase (its service agent runs the storage rules)
  'logging.googleapis.com',
];

const ANDROID_PACKAGE = 'com.karyavali.app';
const IOS_BUNDLE = 'com.karyavali.app';

// React Native template android/app/debug.keystore (well known, public).
const RN_TEMPLATE_DEBUG_SHAS = [
  '5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25',
  'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C',
];

const TEST_PHONE_NUMBERS = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((n) => [`+9190000000${String(n).padStart(2, '0')}`, '123456']),
);

const SECRETS = ['PHONE_HMAC_SECRET'];

// ---------------------------------------------------------------- args

function parseArgs(argv) {
  const out = {
    env: 'dev',
    sha: [],
    firestoreLocation: 'asia-south1',
    rtdbLocation: 'asia-southeast1',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--project') out.project = next();
    else if (a === '--env') out.env = next();
    else if (a === '--only')
      out.only = next()
        .split(',')
        .map((s) => s.trim());
    else if (a === '--sha') out.sha.push(next());
    else if (a === '--firestore-location') out.firestoreLocation = next();
    else if (a === '--rtdb-location') out.rtdbLocation = next();
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`Unknown option ${a}`);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.project) {
  console.log(
    'Usage: node scripts/provision-firebase.mjs --project <id> [--env dev|prod] [--only steps]',
  );
  process.exit(args.help ? 0 : 1);
}
if (FORBIDDEN_PROJECTS.has(args.project)) {
  console.error(`Refusing to touch ${args.project}.`);
  process.exit(1);
}
if (!['dev', 'prod'].includes(args.env)) {
  console.error('--env must be dev or prod');
  process.exit(1);
}
const P = args.project;
const isDev = args.env === 'dev';
const want = (step) => !args.only || args.only.includes(step);

// ---------------------------------------------------------------- helpers

function gcloud(argsList, input) {
  const r = spawnSync('gcloud', argsList, {
    encoding: 'utf8',
    input,
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) throw new Error(`gcloud ${argsList[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}

let cachedToken;
function token() {
  cachedToken ??= gcloud(['auth', 'print-access-token']);
  return cachedToken;
}

async function api(method, url, body, { allow404 = false } = {}) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      'x-goog-user-project': P,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: { message: `non-JSON response (${text.slice(0, 80)}…)` } };
  }
  if (res.status === 404 && allow404) return null;
  if (!res.ok) {
    const err = new Error(`${method} ${url} -> ${res.status} ${json.error?.message ?? text}`);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitOp(op, baseUrl, label) {
  if (!op || op.done) {
    if (op?.error) throw new Error(`${label}: ${op.error.message}`);
    return op?.response;
  }
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    const cur = await api('GET', `${baseUrl}/${op.name}`);
    if (cur.done) {
      if (cur.error) throw new Error(`${label}: ${cur.error.message}`);
      return cur.response;
    }
  }
  throw new Error(`${label}: timed out`);
}

const log = (step, msg) => console.log(`[${step}] ${msg}`);
const normSha = (s) => s.replace(/[^0-9a-f]/gi, '').toLowerCase();

function debugKeystoreShas() {
  const ks = path.join(os.homedir(), '.android', 'debug.keystore');
  if (!existsSync(ks)) return [];
  const r = spawnSync(
    'keytool',
    ['-list', '-v', '-keystore', ks, '-alias', 'androiddebugkey', '-storepass', 'android'],
    { encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (r.status !== 0) {
    console.warn('[apps] keytool not available; skipping the user debug keystore');
    return [];
  }
  return [...r.stdout.matchAll(/SHA(?:1|256):\s*([0-9A-F:]+)/g)].map((m) => m[1]);
}

// ---------------------------------------------------------------- steps

const project = await api('GET', `https://cloudresourcemanager.googleapis.com/v1/projects/${P}`);
const projectNumber = project.projectNumber;
const computeSa = `${projectNumber}-compute@developer.gserviceaccount.com`;
log('project', `${P} (#${projectNumber}), env=${args.env}`);

async function enableApis() {
  const enabled = new Set();
  let pageToken = '';
  do {
    const r = await api(
      'GET',
      `https://serviceusage.googleapis.com/v1/projects/${P}/services?filter=state:ENABLED&pageSize=200${pageToken ? `&pageToken=${pageToken}` : ''}`,
    );
    for (const s of r.services ?? []) enabled.add(s.config.name);
    pageToken = r.nextPageToken ?? '';
  } while (pageToken);
  const missing = APIS.filter((a) => !enabled.has(a));
  if (!missing.length) return log('apis', 'all required APIs already enabled');
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    log('apis', `enabling ${batch.join(', ')}`);
    const op = await api(
      'POST',
      `https://serviceusage.googleapis.com/v1/projects/${P}/services:batchEnable`,
      {
        serviceIds: batch,
      },
    );
    await waitOp(op, 'https://serviceusage.googleapis.com/v1', 'enable APIs');
  }
}

async function ensureServiceIdentity(service) {
  const op = await api(
    'POST',
    `https://serviceusage.googleapis.com/v1beta1/projects/${P}/services/${service}:generateServiceIdentity`,
    {},
  );
  const res = await waitOp(
    op,
    'https://serviceusage.googleapis.com/v1beta1',
    `identity ${service}`,
  );
  return res?.email;
}

async function grantProjectRoles(bindings) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const policy = await api(
      'POST',
      `https://cloudresourcemanager.googleapis.com/v1/projects/${P}:getIamPolicy`,
      {
        options: { requestedPolicyVersion: 3 },
      },
    );
    let changed = false;
    for (const { role, member } of bindings) {
      let b = policy.bindings?.find((x) => x.role === role && !x.condition);
      if (!b) {
        b = { role, members: [] };
        (policy.bindings ??= []).push(b);
      }
      if (!b.members.includes(member)) {
        b.members.push(member);
        changed = true;
        log('iam', `grant ${role} to ${member}`);
      }
    }
    if (!changed) return log('iam', 'project roles already in place');
    try {
      await api(
        'POST',
        `https://cloudresourcemanager.googleapis.com/v1/projects/${P}:setIamPolicy`,
        { policy },
      );
      return;
    } catch (e) {
      // 409 = etag race; 400 = service account not propagated yet
      if (attempt === 4 || ![400, 409].includes(e.status)) throw e;
      log('iam', `retrying (${e.status})`);
      await sleep(10000);
    }
  }
}

async function iam() {
  // Roles the first Functions v2 deploy needs and often fails to add itself
  // (see lendshelf functions/README "First-deploy IAM gotchas").
  const pubsubAgent =
    (await ensureServiceIdentity('pubsub.googleapis.com')) ??
    `service-${projectNumber}@gcp-sa-pubsub.iam.gserviceaccount.com`;
  await ensureServiceIdentity('eventarc.googleapis.com');
  // Storage rules read Firestore (attachments); `firebase deploy` grants this only when it can
  // prompt, so a scripted deploy leaves every attachment refused (403). See storage-rules-iam.mjs.
  await ensureServiceIdentity(STORAGE_SERVICE);
  await grantProjectRoles([
    { role: CROSS_SERVICE_ROLE, member: storageAgent(projectNumber) },
    { role: 'roles/cloudbuild.builds.builder', member: `serviceAccount:${computeSa}` },
    { role: 'roles/run.invoker', member: `serviceAccount:${computeSa}` },
    { role: 'roles/eventarc.eventReceiver', member: `serviceAccount:${computeSa}` },
    { role: 'roles/iam.serviceAccountTokenCreator', member: `serviceAccount:${pubsubAgent}` },
  ]);
}

async function firestore() {
  const base = `https://firestore.googleapis.com/v1/projects/${P}/databases`;
  const db = await api('GET', `${base}/(default)`, undefined, { allow404: true });
  if (db) {
    log('firestore', `(default) exists: ${db.type} in ${db.locationId}`);
    if (db.locationId !== args.firestoreLocation)
      console.warn(`[firestore] WARNING: location differs from ${args.firestoreLocation}`);
    return;
  }
  log('firestore', `creating (default) FIRESTORE_NATIVE in ${args.firestoreLocation}`);
  const op = await api('POST', `${base}?databaseId=(default)`, {
    locationId: args.firestoreLocation,
    type: 'FIRESTORE_NATIVE',
  });
  await waitOp(op, 'https://firestore.googleapis.com/v1', 'create Firestore');
  log('firestore', 'created');
}

async function rtdb() {
  const id = `${P}-default-rtdb`;
  const list = await api(
    'GET',
    `https://firebasedatabase.googleapis.com/v1beta/projects/${P}/locations/-/instances`,
  );
  const existing = (list.instances ?? []).find((i) => i.type === 'DEFAULT_DATABASE');
  if (existing)
    return log('rtdb', `default instance exists: ${existing.databaseUrl} (${existing.state})`);
  log('rtdb', `creating ${id} in ${args.rtdbLocation}`);
  const inst = await api(
    'POST',
    `https://firebasedatabase.googleapis.com/v1beta/projects/${P}/locations/${args.rtdbLocation}/instances?databaseId=${id}`,
    { type: 'DEFAULT_DATABASE' },
  );
  log('rtdb', `created ${inst.databaseUrl}`);
}

async function auth() {
  const cfgUrl = `https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config`;
  let cfg = await api('GET', cfgUrl, undefined, { allow404: true }).catch((e) => {
    if (e.status === 400 || e.status === 403) return null; // not initialised yet
    throw e;
  });
  if (!cfg || cfg.subtype !== 'IDENTITY_PLATFORM') {
    // Identity Platform is required for blocking functions (beforeUserCreated).
    log('auth', 'initialising Identity Platform');
    try {
      await api(
        'POST',
        `https://identitytoolkit.googleapis.com/v2/projects/${P}/identityPlatform:initializeAuth`,
        {},
      );
    } catch (e) {
      if (!/already|ALREADY/.test(e.message)) throw e;
    }
    cfg = await api('GET', cfgUrl);
  }
  log('auth', `subtype=${cfg.subtype}`);

  const patch = {
    signIn: { phoneNumber: { enabled: true } },
    smsRegionConfig: { allowlistOnly: { allowedRegions: ['IN'] } },
  };
  const mask = ['signIn.phoneNumber.enabled', 'smsRegionConfig'];
  if (isDev) {
    patch.signIn.phoneNumber.testPhoneNumbers = TEST_PHONE_NUMBERS;
    mask.push('signIn.phoneNumber.testPhoneNumbers');
  }
  const updated = await api('PATCH', `${cfgUrl}?updateMask=${mask.join(',')}`, patch);
  const tn = Object.keys(updated.signIn?.phoneNumber?.testPhoneNumbers ?? {}).length;
  log(
    'auth',
    `phone=${updated.signIn?.phoneNumber?.enabled}, testNumbers=${tn}, smsRegions=${JSON.stringify(updated.smsRegionConfig)}`,
  );
}

async function apps() {
  const fb = 'https://firebase.googleapis.com/v1beta1';
  const label = isDev ? ' dev' : '';

  const androidList = await api('GET', `${fb}/projects/${P}/androidApps`);
  let android = (androidList.apps ?? []).find((a) => a.packageName === ANDROID_PACKAGE);
  if (!android) {
    log('apps', `registering Android ${ANDROID_PACKAGE}`);
    const op = await api('POST', `${fb}/projects/${P}/androidApps`, {
      packageName: ANDROID_PACKAGE,
      displayName: `Karyavali Android${label}`,
    });
    android = await waitOp(op, fb, 'register Android app');
  }
  log('apps', `Android ${android.appId}`);

  const shas = [...args.sha];
  if (isDev) shas.push(...RN_TEMPLATE_DEBUG_SHAS, ...debugKeystoreShas());
  const existing = await api('GET', `${fb}/projects/${P}/androidApps/${android.appId}/sha`);
  const have = new Set((existing.certificates ?? []).map((c) => normSha(c.shaHash)));
  for (const s of new Set(shas.map(normSha))) {
    if (have.has(s)) continue;
    const certType = s.length === 40 ? 'SHA_1' : 'SHA_256';
    await api('POST', `${fb}/projects/${P}/androidApps/${android.appId}/sha`, {
      shaHash: s,
      certType,
    });
    log('apps', `added ${certType} ${s.slice(0, 8)}…`);
  }
  log('apps', `Android SHA certificates: ${new Set([...have, ...shas.map(normSha)]).size}`);

  const iosList = await api('GET', `${fb}/projects/${P}/iosApps`);
  let ios = (iosList.apps ?? []).find((a) => a.bundleId === IOS_BUNDLE);
  if (!ios) {
    log('apps', `registering iOS ${IOS_BUNDLE}`);
    const op = await api('POST', `${fb}/projects/${P}/iosApps`, {
      bundleId: IOS_BUNDLE,
      displayName: `Karyavali iOS${label}`,
    });
    ios = await waitOp(op, fb, 'register iOS app');
  }
  log('apps', `iOS ${ios.appId}`);
}

async function secrets() {
  const sm = `https://secretmanager.googleapis.com/v1/projects/${P}/secrets`;
  for (const name of SECRETS) {
    const s = await api('GET', `${sm}/${name}`, undefined, { allow404: true });
    if (!s) {
      log('secrets', `creating ${name}`);
      await api('POST', `${sm}?secretId=${name}`, { replication: { automatic: {} } });
    }
    const versions = await api('GET', `${sm}/${name}/versions?filter=state:ENABLED`);
    if (!(versions.versions ?? []).length) {
      // 32 random bytes as a 64-char hex string. Generated in memory, never logged.
      const value = randomBytes(32).toString('hex');
      await api('POST', `${sm}/${name}:addVersion`, {
        payload: { data: Buffer.from(value, 'utf8').toString('base64') },
      });
      log('secrets', `${name}: added version 1 (value not shown)`);
    } else {
      log(
        'secrets',
        `${name}: has ${versions.versions.length} enabled version(s); value left unchanged`,
      );
    }
    // Functions v2 run as the default compute service account unless configured otherwise.
    const policy = await api('GET', `${sm}/${name}:getIamPolicy`);
    const role = 'roles/secretmanager.secretAccessor';
    const member = `serviceAccount:${computeSa}`;
    let b = policy.bindings?.find((x) => x.role === role);
    if (b?.members.includes(member)) {
      log('secrets', `${name}: accessor already granted to ${computeSa}`);
      continue;
    }
    if (!b) (policy.bindings ??= []).push((b = { role, members: [] }));
    b.members.push(member);
    await api('POST', `${sm}/${name}:setIamPolicy`, { policy });
    log('secrets', `${name}: granted accessor to ${computeSa}`);
  }
}

const steps = { apis: enableApis, iam, firestore, rtdb, auth, apps, secrets };
let failed = 0;
for (const [name, fn] of Object.entries(steps)) {
  if (!want(name)) continue;
  try {
    await fn();
  } catch (e) {
    failed++;
    console.error(`[${name}] FAILED: ${e.message}`);
  }
}
console.log(failed ? `Done with ${failed} failed step(s).` : 'Done.');
process.exit(failed ? 1 : 0);
