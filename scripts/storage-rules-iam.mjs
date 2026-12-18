// Storage rules that call firestore.get()/exists() (attachments) only work when the Cloud Storage
// for Firebase service agent holds roles/firebaserules.firestoreServiceAgent. Without it every
// such rule is refused: uploads and downloads of attachments answer 403 for everyone, while
// avatars (no Firestore lookup) keep working. `firebase deploy` offers to grant the role only when
// it can prompt; run from a script or an agent (non-interactive) it skips it without a word.
// provision-firebase.mjs grants it (step iam); functions/scripts/firebase.mjs refuses a storage
// deploy while it is missing.
//
// Unit test (no network): node --test scripts/storage-rules-iam.test.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CROSS_SERVICE_ROLE = 'roles/firebaserules.firestoreServiceAgent';
export const STORAGE_SERVICE = 'firebasestorage.googleapis.com';

export const storageAgent = (projectNumber) =>
  `serviceAccount:service-${projectNumber}@gcp-sa-firebasestorage.iam.gserviceaccount.com`;

/** Does this `firebase` command line deploy Storage rules (a dry run counts: it is the check)? */
export function deploysStorage(args) {
  if (args[0] !== 'deploy') return false;
  const i = args.indexOf('--only');
  if (i < 0) return true;
  return (args[i + 1] ?? '').split(',').some((t) => t.trim().split(':')[0] === 'storage');
}

/** `--project dev` → karyavali-dev through .firebaserc; ids pass through. */
export function resolveProject(args, firebaserc) {
  const i = args.indexOf('--project');
  const given = i >= 0 ? args[i + 1] : 'default';
  return firebaserc?.projects?.[given] ?? given;
}

/** True when the IAM policy grants the cross-service role to the Storage service agent. */
export function hasCrossServiceRole(policy, projectNumber) {
  const member = storageAgent(projectNumber);
  return (policy?.bindings ?? []).some(
    (b) => b.role === CROSS_SERVICE_ROLE && !b.condition && (b.members ?? []).includes(member),
  );
}

/** The command that fixes a project (idempotent). */
export const fixCommand = (projectId) =>
  `node scripts/provision-firebase.mjs --project ${projectId}${projectId.endsWith('-prod') ? ' --env prod' : ''} --only iam`;

function gcloud(args) {
  const r = spawnSync('gcloud', args, { encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error((r.stderr || `gcloud ${args[0]} failed`).trim());
  return r.stdout.trim();
}

/**
 * Before a Storage rules deploy: 'ok', 'missing' (deploy must stop) or 'unknown' (could not read
 * the policy, e.g. no gcloud; the caller warns and goes on). Reads only, never changes IAM.
 */
export function checkStorageRulesIam(projectId, run = gcloud) {
  try {
    const projectNumber = run([
      'projects',
      'describe',
      projectId,
      `--project=${projectId}`,
      '--format=value(projectNumber)',
    ]);
    const policy = JSON.parse(
      run(['projects', 'get-iam-policy', projectId, `--project=${projectId}`, '--format=json']),
    );
    return hasCrossServiceRole(policy, projectNumber) ? 'ok' : 'missing';
  } catch {
    return 'unknown';
  }
}

export function readFirebaserc() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    return JSON.parse(readFileSync(path.join(root, '.firebaserc'), 'utf8'));
  } catch {
    return null;
  }
}
