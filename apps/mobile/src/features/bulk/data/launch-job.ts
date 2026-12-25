import { toast } from '@/components/ui/toast';
import type { ProjectDoc } from '@/data';

import { forgetJob, jobToastId, startJob, type JobRequest } from './bulk-jobs';
import { jobWords, workingText } from '../domain/job-lines';

import type { Selection } from '../selection';

/**
 * Hands the ticked tasks to the server and stops selecting (KD-62, KD-63). `BulkJobsHost` goes on
 * in the same message; "Try again" there ticks what was left on this screen.
 */
export async function launchJob(
  request: JobRequest,
  about: { total: number; target: Pick<ProjectDoc, 'name'>; selection: Selection },
): Promise<void> {
  const { total, target, selection } = about;
  const { action } = request;
  selection.stop();
  let jobId = '';
  const out = await startJob(request, selection.select, (id) => {
    jobId = id;
    toast(workingText({ action, done: 0, failed: 0, total, toProjectName: target.name }), {
      id: jobToastId(id),
      duration: Infinity,
    });
  });
  if (out.ok) return;
  forgetJob(jobId);
  const W = jobWords(action);
  toast(out.network ? W.offline : W.notStarted, { id: jobToastId(jobId), duration: 6000 });
}
