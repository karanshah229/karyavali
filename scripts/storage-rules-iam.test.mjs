// Unit test of the Storage rules IAM guard (no network): node --test scripts/storage-rules-iam.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CROSS_SERVICE_ROLE,
  checkStorageRulesIam,
  deploysStorage,
  fixCommand,
  hasCrossServiceRole,
  resolveProject,
} from './storage-rules-iam.mjs';

const rc = { projects: { default: 'karyavali-dev', dev: 'karyavali-dev', prod: 'karyavali-prod' } };
const agent = 'serviceAccount:service-123@gcp-sa-firebasestorage.iam.gserviceaccount.com';

test('which firebase commands deploy Storage rules', () => {
  assert.equal(deploysStorage(['deploy', '--project', 'dev']), true);
  assert.equal(
    deploysStorage(['deploy', '--project', 'dev', '--only', 'firestore,storage,functions']),
    true,
  );
  assert.equal(deploysStorage(['deploy', '--only', 'storage:rules', '--dry-run']), true);
  assert.equal(deploysStorage(['deploy', '--only', 'firestore,functions']), false);
  assert.equal(deploysStorage(['deploy', '--only', 'hosting:prod']), false);
  assert.equal(deploysStorage(['emulators:exec', '--only', 'storage', 'vitest']), false);
});

test('aliases resolve through .firebaserc', () => {
  assert.equal(resolveProject(['deploy', '--project', 'prod'], rc), 'karyavali-prod');
  assert.equal(resolveProject(['deploy', '--project', 'karyavali-dev'], rc), 'karyavali-dev');
  assert.equal(resolveProject(['deploy'], rc), 'karyavali-dev');
});

test('the role must be granted, unconditionally, to the Storage service agent', () => {
  const grant = (role, members, extra = {}) => ({ bindings: [{ role, members, ...extra }] });
  assert.equal(hasCrossServiceRole(grant(CROSS_SERVICE_ROLE, [agent]), '123'), true);
  assert.equal(hasCrossServiceRole(grant(CROSS_SERVICE_ROLE, [agent]), '456'), false);
  assert.equal(
    hasCrossServiceRole(grant('roles/firebasestorage.serviceAgent', [agent]), '123'),
    false,
  );
  assert.equal(
    hasCrossServiceRole(
      grant(CROSS_SERVICE_ROLE, [agent], { condition: { expression: 'x' } }),
      '123',
    ),
    false,
  );
  assert.equal(hasCrossServiceRole({}, '123'), false);
});

test('the check reads the project number and policy, and never fails the deploy on gcloud errors', () => {
  const calls = [];
  const fake = (policy) => (args) => {
    calls.push(args.slice(0, 2).join(' '));
    return args[1] === 'describe' ? '123' : JSON.stringify(policy);
  };
  const granted = { bindings: [{ role: CROSS_SERVICE_ROLE, members: [agent] }] };
  assert.equal(checkStorageRulesIam('karyavali-dev', fake(granted)), 'ok');
  assert.deepEqual(calls, ['projects describe', 'projects get-iam-policy']);
  assert.equal(checkStorageRulesIam('karyavali-dev', fake({ bindings: [] })), 'missing');
  const broken = () => {
    throw new Error('gcloud not found');
  };
  assert.equal(checkStorageRulesIam('karyavali-dev', broken), 'unknown');
});

test('the fix command names the environment', () => {
  assert.equal(
    fixCommand('karyavali-prod'),
    'node scripts/provision-firebase.mjs --project karyavali-prod --env prod --only iam',
  );
  assert.equal(
    fixCommand('karyavali-dev'),
    'node scripts/provision-firebase.mjs --project karyavali-dev --only iam',
  );
});
