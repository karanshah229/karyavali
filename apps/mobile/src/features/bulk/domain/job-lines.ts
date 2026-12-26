import type { BulkJobAction } from '@karyavali/shared';

import { fmt, formatNumber, plural } from '@/i18n';

import { BKS } from '../strings';

/** What a server job says, by what it does (KD-62, KD-63). */
export const jobWords = (action: BulkJobAction) =>
  ({ move: BKS.moveJob, copy: BKS.copyJob, link: BKS.linkJob })[action] ?? BKS.moveJob;

type Progress = {
  action: BulkJobAction;
  done: number;
  failed: number;
  total: number;
  toProjectName: string;
};

/** "Moving 40 of 250 tasks to Garden". */
export const workingText = (job: Progress) =>
  fmt(jobWords(job.action).working, {
    done: formatNumber(job.done + job.failed),
    n: formatNumber(job.total),
    project: job.toProjectName,
  });

/** Why the server could not do a task (its codes; an unknown one: something went wrong). */
export function jobReason(code: string): string {
  const R = BKS.job.reason;
  return code in R ? R[code as keyof typeof R] : R.failed;
}

/** How many tasks a message names. */
const NAMED = 3;

/** The end of a job: "Moved 247 tasks to Garden. 3 couldn't be moved." and which. */
export function jobResult(
  job: Omit<Progress, 'total'>,
  failures: readonly { title: string; code: string }[],
): { text: string; detail: string | null } {
  const W = jobWords(job.action);
  const done = plural(job.done, { one: W.doneOne, other: W.done }, { project: job.toProjectName });
  if (job.failed === 0) return { text: done, detail: null };
  const failed = plural(job.failed, { one: W.failedOne, other: W.failed });
  const named = failures
    .slice(0, NAMED)
    .map((f) => [f.title, jobReason(f.code)].filter(Boolean).join(': '));
  const rest = job.failed - named.length;
  if (named.length > 0 && rest > 0) named.push(fmt(BKS.job.andMore, { n: formatNumber(rest) }));
  return { text: `${done}. ${failed}`, detail: named.length ? named.join('\n') : null };
}
