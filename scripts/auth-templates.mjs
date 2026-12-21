#!/usr/bin/env node
// Applies the Firebase Authentication email templates and template language (KD-32) from
// scripts/auth-templates.json to one project, through the Identity Toolkit admin API.
// Only the fields in that file change; everything else in the Auth config is left alone.
// The SMS text cannot be changed (Firebase fixes it); see .ai/process/auth-templates.md.
//
//   node scripts/auth-templates.mjs --project karyavali-dev --dry-run   # show the diff only
//   node scripts/auth-templates.mjs --project karyavali-dev             # apply, then read back
//
// Needs `gcloud auth login` with access to the project. Never prints the access token or the
// rest of the Auth config (it holds keys).
//
// Exit codes: 0 all applied (or nothing to do), 1 error, 2 sender settings applied but Firebase
// refused the subjects and bodies for this project.
//
// Unit test (no network): node --test scripts/auth-templates.test.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_PROJECTS = ['karyavali-dev', 'karyavali-prod'];
const API = 'https://identitytoolkit.googleapis.com/admin/v2/projects';

/** `--project <id>` (required, no default) and `--dry-run`. Throws on anything else. */
export function parseArgs(argv) {
  let project;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--project') project = argv[++i];
    else if (argv[i].startsWith('--project=')) project = argv[i].slice('--project='.length);
    else if (argv[i] === '--dry-run') dryRun = true;
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  if (!project) throw new Error('--project <id> is required');
  if (!ALLOWED_PROJECTS.includes(project))
    throw new Error(`Refusing project "${project}" (allowed: ${ALLOWED_PROJECTS.join(', ')})`);
  return { project, dryRun };
}

/** The file's content as config field paths → values (body lines joined with newlines). */
export function desiredFields(content) {
  const fields = {};
  if (content.defaultLocale) fields['notification.defaultLocale'] = content.defaultLocale;
  for (const [template, values] of Object.entries(content.email ?? {})) {
    for (const [key, value] of Object.entries(values)) {
      fields[`notification.sendEmail.${template}.${key}`] = Array.isArray(value)
        ? value.join('\n')
        : value;
    }
  }
  return fields;
}

const get = (obj, dotted) => dotted.split('.').reduce((o, k) => o?.[k], obj);

/** Fields whose current value differs from the wanted one. */
export function diff(config, fields) {
  return Object.entries(fields)
    .map(([field, to]) => ({ field, from: get(config, field), to }))
    .filter((d) => d.from !== d.to);
}

/** A nested PATCH body holding only the given fields. */
export function patchBody(changes) {
  const body = {};
  for (const { field, to } of changes) {
    const keys = field.split('.');
    let o = body;
    for (const k of keys.slice(0, -1)) o = o[k] ??= {};
    o[keys.at(-1)] = to;
  }
  return body;
}

function accessToken() {
  const r = spawnSync('gcloud', ['auth', 'print-access-token'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0)
    throw new Error('gcloud auth print-access-token failed (run gcloud auth login)');
  return r.stdout.trim();
}

async function call(project, method, query = '', body) {
  const res = await fetch(`${API}/${project}/config${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken()}`,
      'x-goog-user-project': project,
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} config: ${res.status} ${json.error?.message ?? ''}`);
  return json;
}

const show = (v) => (v === undefined ? '(not set)' : JSON.stringify(v));

async function main() {
  const { project, dryRun } = parseArgs(process.argv.slice(2));
  const root = path.dirname(fileURLToPath(import.meta.url));
  const fields = desiredFields(
    JSON.parse(readFileSync(path.join(root, 'auth-templates.json'), 'utf8')),
  );

  const changes = diff(await call(project, 'GET'), fields);
  if (!changes.length) {
    console.log(`${project}: templates already match, nothing to change.`);
    return;
  }
  console.log(`${project}: ${changes.length} field(s) differ`);
  for (const { field, from, to } of changes)
    console.log(`\n${field}\n  - ${show(from)}\n  + ${show(to)}`);
  if (dryRun) {
    console.log('\nDry run: nothing changed.');
    return;
  }

  // Sender settings first, then subjects and bodies: Firebase may refuse the second group
  // (EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED, seen on karyavali-dev 2026-12-21) and that must not
  // block the first.
  const [settings, wording] = splitChanges(changes);
  let refused = false;
  for (const group of [settings, wording]) {
    if (!group.length) continue;
    const mask = group.map((c) => c.field).join(',');
    try {
      await call(project, 'PATCH', `?updateMask=${encodeURIComponent(mask)}`, patchBody(group));
    } catch (err) {
      if (group !== wording || !REFUSED.test(err.message)) throw err;
      refused = true;
    }
  }
  const left = diff(await call(project, 'GET'), fields);
  const unexpected = refused ? splitChanges(left)[0] : left;
  if (unexpected.length) {
    console.error(`\nRead back: still differ: ${unexpected.map((d) => d.field).join(', ')}`);
    process.exitCode = 1;
  } else if (refused) {
    console.warn(
      `\n${project}: sender settings applied and read back. Firebase refused the subject and body` +
        ` changes (EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED); ${left.length} field(s) left as they were.`,
    );
    process.exitCode = 2;
  } else {
    console.log(`\nApplied and read back: ${project} matches scripts/auth-templates.json.`);
  }
}

const REFUSED = /EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED/;
const WORDING = /\.(subject|body|bodyFormat)$/;

/** [sender settings and language, subjects and bodies]. */
export function splitChanges(changes) {
  return [
    changes.filter((c) => !WORDING.test(c.field)),
    changes.filter((c) => WORDING.test(c.field)),
  ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
