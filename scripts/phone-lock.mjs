#!/usr/bin/env node
/**
 * Shared-phone lock (agreed with the lendshelf project).
 * File: ../.phone-lock (one level above the repo) containing "<project> <ISO time> <purpose>".
 * Holder refreshes at least every 10 minutes; a line older than 30 minutes is stale.
 *
 *   node scripts/phone-lock.mjs acquire "<purpose>" [--wait]   exit 0 when held, 2 when busy
 *   node scripts/phone-lock.mjs refresh
 *   node scripts/phone-lock.mjs release
 *   node scripts/phone-lock.mjs status
 *
 * Programmatic: import { withPhoneLock } from './phone-lock.mjs'
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'karyavali';
const LOCK = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.phone-lock');
const STALE_MS = 30 * 60 * 1000;
const REFRESH_MS = 5 * 60 * 1000;

export function readLock() {
  if (!existsSync(LOCK)) return null;
  const line = readFileSync(LOCK, 'utf8').trim();
  const [project, time, ...rest] = line.split(' ');
  const at = Date.parse(time);
  return { project, time, at, purpose: rest.join(' '), stale: !at || Date.now() - at > STALE_MS };
}

function write(purpose) {
  writeFileSync(LOCK, `${PROJECT} ${new Date().toISOString()} ${purpose}\n`);
}

export function tryAcquire(purpose) {
  const cur = readLock();
  if (cur && !cur.stale && cur.project !== PROJECT) return { ok: false, holder: cur };
  write(purpose);
  return { ok: true };
}

export function release() {
  const cur = readLock();
  if (cur && cur.project === PROJECT) unlinkSync(LOCK);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Acquire (waiting if asked), keep refreshing while fn runs, always release. */
export async function withPhoneLock(purpose, fn, { wait = true } = {}) {
  for (;;) {
    const r = tryAcquire(purpose);
    if (r.ok) break;
    if (!wait)
      throw new Error(
        `Phone busy: ${r.holder.project} since ${r.holder.time} (${r.holder.purpose})`,
      );
    console.log(`[phone-lock] busy (${r.holder.project}: ${r.holder.purpose}); retrying in 60s`);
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
        console.log('held');
        process.exit(0);
      }
      if (flag !== '--wait') {
        console.log(`busy: ${r.holder.project} ${r.holder.time} ${r.holder.purpose}`);
        process.exit(2);
      }
      await sleep(60_000);
    }
  } else if (cmd === 'refresh') {
    const cur = readLock();
    if (cur?.project === PROJECT) write(cur.purpose);
  } else if (cmd === 'release') {
    release();
  } else {
    console.log(readLock() ?? 'free');
  }
}
