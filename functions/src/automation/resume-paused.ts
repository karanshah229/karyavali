/**
 * KD-56 one-time script: rules no longer pause for running often, so rules
 * that paused with `too_often` before are switched back on. Left alone: rules
 * the Owner turned off, and rules paused for another reason (a deleted status
 * or tag, a person who left, …), which still need fixing first.
 *
 * Idempotent, and each write re-checks inside a transaction. `updatedAt` and
 * `lastModifiedBy` stay as they are, so this is not recorded as the Owner's
 * change; `onRuleWrite` updates the project's `activeRuleCount`. Run it with
 * functions/scripts/rules-resume.mjs after the functions without the limit
 * are deployed (the old ones would pause a busy rule again).
 */
import {
  FieldPath,
  type DocumentData,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import { COL } from '@karyavali/shared';

/** off: turned off by the Owner; on: running; otherPause: paused for another reason; todo: switch on. */
export type ResumeStatus = 'off' | 'on' | 'otherPause' | 'todo';

export interface ResumeCounts {
  projects: number;
  rules: number;
  off: number;
  on: number;
  otherPause: number;
  todo: number;
  /** Written this run (0 in a dry run). */
  written: number;
  /** Changed between the read and the write, so left alone. */
  skipped: number;
}

/** What the script does with one rule. */
export function classifyForResume(rule: DocumentData): ResumeStatus {
  if (rule.enabled !== true) return 'off';
  if (rule.state !== 'paused') return 'on';
  const reason = rule.pausedReason as { code?: unknown } | null | undefined;
  return reason?.code === 'too_often' ? 'todo' : 'otherPause';
}

/** Go through the rules of every project; with `write`, switch on the ones marked todo. */
export async function resumePausedRules(
  db: Firestore,
  opts: { write: boolean; pageSize?: number; log?: (line: string) => void },
): Promise<ResumeCounts> {
  const counts: ResumeCounts = {
    projects: 0,
    rules: 0,
    off: 0,
    on: 0,
    otherPause: 0,
    todo: 0,
    written: 0,
    skipped: 0,
  };
  let last: DocumentSnapshot | null = null;
  for (;;) {
    let q = db
      .collection(COL.projects)
      .orderBy(FieldPath.documentId())
      .limit(opts.pageSize ?? 300);
    if (last) q = q.startAfter(last);
    const page = await q.get();
    if (page.empty) break;
    last = page.docs[page.docs.length - 1] ?? null;
    for (const project of page.docs) {
      counts.projects++;
      const rules = await project.ref.collection(COL.rules).get();
      for (const rule of rules.docs) {
        counts.rules++;
        const status = classifyForResume(rule.data());
        counts[status]++;
        if (status !== 'todo') continue;
        opts.log?.(`todo ${rule.ref.path}`);
        if (!opts.write) continue;
        const wrote = await db.runTransaction(async (tx) => {
          const now = (await tx.get(rule.ref)).data();
          if (!now || classifyForResume(now) !== 'todo') return false;
          tx.update(rule.ref, { state: 'active', pausedReason: null });
          return true;
        });
        if (wrote) counts.written++;
        else counts.skipped++;
      }
    }
  }
  return counts;
}
