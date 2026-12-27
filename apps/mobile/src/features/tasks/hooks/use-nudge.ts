import { BellRing } from 'lucide-react-native';
import * as React from 'react';

import {
  nudgeBlocker,
  nudgedToday,
  nudgeTargets,
  type NudgeRequest,
  type NudgeTask,
  type Role,
} from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { isOnlineNow } from '@/hooks/use-network';
import { fmt } from '@/i18n';

import { sendNudge, useNudgeState, type NudgeOutcome } from '../data/nudge';
import { joinNames } from '../domain/whatsapp-message';
import { NUS } from '../nudge-strings';

import type { MenuOption } from '../components/option-menu';

export const NUDGE_KEY = 'nudge';

type NudgeArgs = {
  task: NudgeTask & { id: string; projectId: string };
  /** null while loading, or for task-only people (the server checks the project too). */
  projectArchived: boolean;
  viewerId: string | null;
  /**
   * The viewer's live project role (null: not a member). Only people who can change the task's
   * Status nudge: Owners, Members and the people assigned to it or above it, in the project or not.
   */
  role: Role | null;
  /** A new task's draft has no ⋯ menu items of its own. */
  draft: boolean;
  person(id: string): { name: string; dormant: boolean };
  nowMs: number;
  /** T11 for the people not on Karyavali yet (`ShareSheet.present({ only })`). */
  onWhatsApp(personIds: string[]): void;
  /** Tests swap the callable. */
  send?: (request: NudgeRequest) => Promise<NudgeOutcome>;
  online?: () => Promise<boolean>;
};

/**
 * KD-39 Nudge (ux-spec 12.4.12): the T3 ⋯ item for anyone who can change the task's Status (12.1:
 * Owners, Members and the people assigned to it or above it) while the task is open and has
 * assignees other than the viewer left to finish it, or an approver other than the viewer whom it
 * waits for (KD-91). People on Karyavali get an Inbox row and a push from the `nudgeTask` callable (once
 * per task per day for each person who nudges: the item is dimmed until tomorrow); people not on
 * Karyavali yet get the WhatsApp message instead.
 */
export function useNudge(args: NudgeArgs): {
  options: MenuOption[];
  onSelect(key: string): boolean;
  element: React.ReactElement;
} {
  const { task, viewerId, person } = args;
  const { confirm, element } = useConfirm();
  const shown =
    !args.draft &&
    !!viewerId &&
    !args.projectArchived &&
    nudgeBlocker(task, viewerId, args.role) === null;
  const state = useNudgeState(shown ? viewerId : null, shown ? task.id : null);
  const targets = shown && viewerId ? nudgeTargets(task, viewerId) : [];
  const onApp = targets.filter((id) => !person(id).dormant);
  const notOnApp = targets.filter((id) => person(id).dormant);
  const names = (ids: readonly string[]) => joinNames(ids.map((id) => person(id).name));
  const waiting = onApp.length > 0 && nudgedToday(state, args.nowMs);

  const options: MenuOption[] = shown
    ? [
        {
          key: NUDGE_KEY,
          label: NUS.menu,
          icon: BellRing,
          testID: TestIds.task.menuNudge,
          disabled: waiting,
          description: waiting
            ? NUS.wait
            : onApp.length === 0
              ? fmt(NUS.menuWhatsApp, { names: names(notOnApp) })
              : fmt(task.waitingFor ? NUS.menuApprove : NUS.menuFor, { names: names(targets) }),
        },
      ]
    : [];

  const run = async () => {
    // Everyone left is not on Karyavali yet: nothing for the server to send.
    if (onApp.length === 0) {
      args.onWhatsApp(notOnApp);
      return;
    }
    if (!(await (args.online ?? isOnlineNow)())) {
      toast(NUS.offline);
      return;
    }
    const outcome = await (args.send ?? sendNudge)({
      projectId: task.projectId,
      taskId: task.id,
    });
    if (!outcome.ok) {
      if (outcome.code === 'already_nudged') toast(NUS.already);
      else if (outcome.code === 'not_on_app') args.onWhatsApp(notOnApp);
      else toast(outcome.network ? NUS.offline : NUS.failed);
      return;
    }
    const { nudgedIds, notOnAppIds } = outcome.result;
    if (notOnAppIds.length === 0) {
      toast(fmt(NUS.sent, { names: names(nudgedIds) }));
      return;
    }
    confirm({
      title: fmt(NUS.offer.title, { names: names(nudgedIds) }),
      description: fmt(NUS.offer.body, { names: names(notOnAppIds) }),
      confirmLabel: NUS.offer.confirm,
      cancelLabel: NUS.offer.cancel,
      destructive: false,
      confirmTestID: TestIds.task.nudgeWhatsApp,
      onConfirm: () => args.onWhatsApp(notOnAppIds),
    });
  };

  return {
    options,
    onSelect: (key) => {
      if (key !== NUDGE_KEY) return false;
      void run();
      return true;
    },
    element,
  };
}
