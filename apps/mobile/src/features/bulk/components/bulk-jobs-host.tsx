import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { toast } from '@/components/ui/toast';
import { fmt, formatNumber } from '@/i18n';

import {
  forgetJob,
  isRunning,
  jobToastId,
  readFailures,
  startedJob,
  useBulkJobs,
  type JobDoc,
} from '../data/bulk-jobs';
import { moveResult } from '../domain/move-lines';
import { selectionKey } from '../selection';
import { BKS } from '../strings';

export const movingText = (job: Pick<JobDoc, 'done' | 'failed' | 'total' | 'toProjectName'>) =>
  fmt(BKS.moveJob.moving, {
    done: formatNumber(job.done + job.failed),
    n: formatNumber(job.total),
    project: job.toProjectName,
  });

async function showResult(job: JobDoc): Promise<void> {
  const failures = job.failed > 0 ? await readFailures(job.id) : [];
  const { text, detail } = moveResult(job, failures);
  const again = failures.length > 0 ? startedJob(job.id)?.onTryAgain : undefined;
  const id = jobToastId(job.id);
  forgetJob(job.id);
  toast(text, {
    id,
    // As for other bulk actions: a failure stays until it is read.
    duration: job.failed > 0 ? Infinity : 4000,
    description: detail ?? undefined,
    ...(again
      ? {
          action: {
            label: BKS.result.tryAgain,
            onClick: () => {
              toast.dismiss(id);
              again(failures.map((f) => selectionKey({ projectId: f.projectId, id: f.taskId })));
            },
          },
        }
      : {}),
  });
  AccessibilityInfo.announceForAccessibility([text, detail].filter(Boolean).join('. '));
}

/**
 * "Moving 40 of 250 tasks to Garden" on every screen while the server is at it (KD-62), also when
 * the app was closed meanwhile, and then the result. One that ended while the app was closed is only
 * in the Inbox.
 */
export function BulkJobsHost() {
  const { data } = useBulkJobs();
  const watched = React.useRef(new Set<string>());
  const closed = React.useRef(new Set<string>());
  React.useEffect(() => {
    for (const job of data) {
      if (isRunning(job, Date.now())) {
        watched.current.add(job.id);
        // Closed by the person: quiet until it is done.
        if (closed.current.has(job.id)) continue;
        toast(movingText(job), {
          id: jobToastId(job.id),
          duration: Infinity,
          onDismiss: () => closed.current.add(job.id),
        });
      } else if (job.state === 'done' && (watched.current.has(job.id) || startedJob(job.id))) {
        watched.current.delete(job.id);
        void showResult(job);
      }
    }
  }, [data]);
  return null;
}
