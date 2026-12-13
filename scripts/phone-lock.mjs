#!/usr/bin/env node
/**
 * Shared-phone lock (agreed with the lendshelf project).
 * File: .phone-lock one level above the main checkout (also from a git worktree),
 * containing "<project> <ISO time> @<holder> <purpose>".
 * Holder refreshes at least every 10 minutes; a line older than 30 minutes is stale.
 *
 * Holder: PHONE_LOCK_OWNER, else the checkout folder name. A karyavali agent in one
 * checkout cannot take or release a lock another karyavali checkout holds.
 *
 *   node scripts/phone-lock.mjs acquire "<purpose>" [--wait]   exit 0 when held, 2 when busy
 *   node scripts/phone-lock.mjs refresh
 *   node scripts/phone-lock.mjs release
 *   node scripts/phone-lock.mjs status
 *
 * Programmatic: import { withPhoneLock } from './phone-lock.mjs'
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'karyavali';
const HERE = dirname(fileURLToPath(import.meta.url));
const STALE_MS = 30 * 60 * 1000;
const REFRESH_MS = 5 * 60 * 1000;

function git(...args) {
  try {
    return execFileSync('git', args, {
      cwd: HERE,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/** The main checkout's parent folder, also when run from a worktree. */
export function lockPath() {
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const mainRoot = common ? dirname(common) : resolve(HERE, '..');
  return resolve(mainRoot, '..', '.phone-lock');
}

export function holderId() {
  const top = git('rev-parse', '--show-toplevel');
  return (process.env.PHONE_LOCK_OWNER || (top ? basename(top) : 'karyavali')).replace(/\s+/g, '-');
}

const LOCK = lockPath();
const HOLDER = holderId();

export function readLock() {
  if (!existsSync(LOCK)) return null;
  const line = readFileSync(LOCK, 'utf8').trim();
  const [project, time, ...rest] = line.split(' ');
  const holder = rest[0]?.startsWith('@') ? rest.shift().slice(1) : null;
  const at = Date.parse(time);
  return {
    project,
    time,
    at,
    holder,
    purpose: rest.join(' '),
    stale: !at || Date.now() - at > STALE_MS,
  };
}

/** Ours = this project and this holder (an old line with no holder counts as ours). */
const isOurs = (cur) => cur.project === PROJECT && (cur.holder === null || cur.holder === HOLDER);

function write(purpose) {
  writeFileSync(LOCK, `${PROJECT} ${new Date().toISOString()} @${HOLDER} ${purpose}\n`);
}

export function tryAcquire(purpose) {
  const cur = readLock();
  if (cur && !cur.stale && !isOurs(cur)) return { ok: false, holder: cur };
  write(purpose);
  return { ok: true };
}

export function release() {
  const cur = readLock();
  if (cur && isOurs(cur)) unlinkSync(LOCK);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const describe = (h) =>
  `${h.project}${h.holder ? `@${h.holder}` : ''} since ${h.time} (${h.purpose})`;

/** Acquire (waiting if asked), keep refreshing while fn runs, always release. */
export async function withPhoneLock(purpose, fn, { wait = true } = {}) {
  for (;;) {
    const r = tryAcquire(purpose);
    if (r.ok) break;
    if (!wait) throw new Error(`Phone busy: ${describe(r.holder)}`);
    console.log(`[phone-lock] busy: ${describe(r.holder)}; retrying in 60s`);
    await sleep(60_000);
  }
  const timer = setInterval(() => write(purpose), REFRESH_MS);
  try {
    return await fn();
  } finally {
    clearInterval(timer);
    release();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, purpose = 'manual', flag] = process.argv.slice(2);
  if (cmd === 'acquire') {
    for (;;) {
      const r = tryAcquire(purpose);
      if (r.ok) {
        console.log(`held by ${PROJECT}@${HOLDER} (${LOCK})`);
        process.exit(0);
      }
      if (flag !== '--wait') {
        console.log(`busy: ${describe(r.holder)}`);
        process.exit(2);
      }
      await sleep(60_000);
    }
  } else if (cmd === 'refresh') {
    const cur = readLock();
    if (cur && isOurs(cur)) write(cur.purpose);
  } else if (cmd === 'release') {
    release();
  } else {
    const cur = readLock();
    console.log(cur ? `${describe(cur)}${cur.stale ? ' [stale]' : ''}` : 'free', `\nfile: ${LOCK}`);
  }
}
