import * as React from 'react';

import { planBulkNudge, waitingApprover } from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import {
  NudgeWhatsAppSheet,
  type NudgeWhatsAppPerson,
} from '@/features/tasks/components/nudge-whatsapp-sheet';
import {
  sendNudge,
  sendTasksNudge,
  useNudgedTaskIds,
  type TasksNudgeOutcome,
} from '@/features/tasks/data/nudge';
import { joinNames } from '@/features/tasks/domain/whatsapp-message';
import { useNow } from '@/features/tasks/hooks/use-now';
import { NES } from '@/features/tasks/nudge-everyone-strings';
import { NUS } from '@/features/tasks/nudge-strings';
import { isOnlineNow } from '@/hooks/use-network';
import { fmt, formatNumber, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { askLines } from './use-bulk-run';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';

type Ref = { projectId: string; taskId: string };
type Options = {
  items: readonly BulkTask[];
  /** Stops selecting. */
  stop(): void;
};

const keyOf = ({ projectId, taskId }: Ref) => `${projectId}/${taskId}`;
const refOf = ({ task }: BulkTask): Ref => ({ projectId: task.projectId, taskId: task.id });

/** One task goes through the call of its own page; its answer in the shape of the one for several. */
async function send(tasks: readonly Ref[]): Promise<TasksNudgeOutcome> {
  const [only, ...rest] = tasks;
  if (!only || rest.length > 0) return sendTasksNudge({ tasks: [...tasks] });
  const outcome = await sendNudge(only);
  if (!outcome.ok) return outcome;
  const { nudgedIds, notOnAppIds } = outcome.result;
  return {
    ok: true,
    result: {
      ok: true,
      nudgedIds,
      taskCount: 1,
      notOnApp: notOnAppIds.map((personId) => ({ personId, tasks: [only] })),
    },
  };
}

/**
 * Nudge the ticked tasks (KD-61), of any number of projects: each person gets one Inbox row and one
 * push for all of theirs. Asks first only when some are skipped. The bar stays until it is sent,
 * because a WhatsApp list for people not on Karyavali yet may follow.
 */
export function useBulkNudge({ items, stop }: Options) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const nudgedToday = useNudgedTaskIds(pid || null, useNow());
  const directory = usePersonDirectory(
    React.useMemo(
      () => [
        ...new Set(
          items.flatMap(({ task, project }) => [
            ...task.assigneeIds,
            // KD-91: whoever has to approve it is nudged instead.
            ...[waitingApprover(task, project)].filter((id) => id !== null),
          ]),
        ),
      ],
      [items],
    ),
  );
  const { confirm, element } = useConfirm();
  const [whatsApp, setWhatsApp] = React.useState<NudgeWhatsAppPerson[]>();
  const [whatsAppOpen, setWhatsAppOpen] = React.useState(false);
  const sending = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const plan = React.useMemo(
    () => planBulkNudge(items, { pid, nudgedToday, isOnApp: (id) => !directory.get(id).dormant }),
    [items, pid, nudgedToday, directory],
  );
  const names = (ids: readonly string[]) => joinNames(ids.map((id) => directory.get(id).name));

  const openWhatsApp = (people: readonly { personId: string; items: readonly BulkTask[] }[]) => {
    setWhatsApp(
      people.map(({ personId, items: theirs }) => {
        const { name, phoneE164 } = directory.get(personId);
        const project = theirs[0]?.project;
        const same = theirs.every((i) => i.task.projectId === theirs[0]?.task.projectId);
        return {
          personId,
          name,
          phoneE164,
          projectName: same ? (project?.name ?? null) : null,
          titles: theirs.map((i) => i.task.title),
        };
      }),
    );
    setWhatsAppOpen(true);
  };

  const run = async () => {
    // Everyone left is not on Karyavali yet: nothing for the server to send.
    if (plan.recipients.size === 0) {
      const people = [...plan.notOnApp].map(([personId, theirs]) => ({ personId, items: theirs }));
      runAfterSheetsClose(() => openWhatsApp(people));
      return;
    }
    if (sending.current) return;
    sending.current = true;
    const toastId = 'bulk-nudge';
    try {
      if (!(await isOnlineNow())) {
        toast(NUS.offline, { id: toastId });
        return;
      }
      toast(BKS.nudging, { id: toastId, duration: Infinity });
      const outcome = await send(plan.change.map(refOf));
      if (!outcome.ok) {
        const text =
          outcome.code === 'already_nudged'
            ? NUS.already
            : outcome.network
              ? NUS.offline
              : NUS.failed;
        toast(text, { id: toastId, duration: 4000 });
        return;
      }
      const { nudgedIds, notOnApp } = outcome.result;
      const sent =
        nudgedIds.length === 0
          ? BKS.nudgedNobody
          : items.length === 1
            ? fmt(NUS.sent, { names: names(nudgedIds) })
            : plural(nudgedIds.length, NES.sent);
      const missing = names(notOnApp.map((p) => p.personId));
      if (notOnApp.length === 0 || !mounted.current) {
        toast(sent, {
          id: toastId,
          duration: 4000,
          // Stopped selecting meanwhile: the list can't open any more, so at least say who is left.
          ...(notOnApp.length > 0 ? { description: fmt(BKS.notOnApp, { names: missing }) } : {}),
        });
        stop();
        return;
      }
      toast.dismiss(toastId);
      const itemOf = new Map(plan.change.map((i) => [keyOf(refOf(i)), i]));
      confirm({
        title: sent,
        description: fmt(NES.offer.body, { names: missing }),
        confirmLabel: NES.offer.confirm,
        cancelLabel: NES.offer.cancel,
        destructive: false,
        confirmTestID: TestIds.bulk.nudgeWhatsApp,
        onCancel: stop,
        onConfirm: () =>
          openWhatsApp(
            notOnApp.map(({ personId, tasks }) => ({
              personId,
              items: tasks.map((t) => itemOf.get(keyOf(t))).filter((i): i is BulkTask => !!i),
            })),
          ),
      });
    } finally {
      sending.current = false;
    }
  };

  const nudge = () => {
    // Only shown like this when all of them were nudged today.
    if (plan.change.length === 0) {
      toast(NUS.already);
      return;
    }
    if (plan.skipped.length === 0) {
      void run();
      return;
    }
    confirm({
      title: fmt(BKS.ask.nudge, {
        n: formatNumber(plan.change.length),
        m: formatNumber(items.length),
      }),
      description: askLines(plan).join('\n'),
      confirmLabel: BKS.nudge,
      cancelLabel: BKS.ask.cancel,
      destructive: false,
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: () => void run(),
    });
  };

  return {
    allowed: plan.change.length > 0 || plan.skipped.some((s) => s.reason === 'nudged_today'),
    nudge,
    element: (
      <>
        {element}
        <NudgeWhatsAppSheet
          open={whatsAppOpen}
          onClose={() => {
            setWhatsAppOpen(false);
            stop();
          }}
          people={whatsApp ?? []}
        />
      </>
    ),
  };
}
