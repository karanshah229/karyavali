import { BellRing } from 'lucide-react-native';
import * as React from 'react';

import {
  canNudgeProject,
  nudgeTasksPlan,
  projectNudgeBlocker,
  waitingApprover,
  type PlannedNudgeTask,
  type ProjectForApprover,
  type ProjectNudgeRequest,
  type Role,
  type TaskForApprover,
} from '@karyavali/shared';

import { type SheetAction } from '@/components/ui/action-sheet';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { isOnlineNow } from '@/hooks/use-network';
import { fmt, plural } from '@/i18n';

import { NudgeWhatsAppSheet, type NudgeWhatsAppPerson } from '../components/nudge-whatsapp-sheet';
import {
  sendProjectNudge,
  useNudgedTodayTaskIds,
  useProjectNudgeState,
  type ProjectNudgeOutcome,
} from '../data/nudge';
import { nudgeEveryoneConfirm, nudgeEveryoneDetail } from '../domain/nudge-everyone';
import { joinNames } from '../domain/whatsapp-message';
import { NES } from '../nudge-everyone-strings';

export const NUDGE_EVERYONE_KEY = 'nudge-everyone';

type Task = PlannedNudgeTask & TaskForApprover & { title?: string | null };

type Args = {
  project:
    | (ProjectForApprover & {
        id: string;
        name: string;
        archived: boolean;
        personal?: boolean | null;
      })
    | null;
  /** The viewer's live project role (null: not a member). */
  role: Role | null;
  viewerId: string | null;
  /** The project's live tasks (subtasks too). */
  tasks: readonly Task[];
  person(id: string): { name: string; dormant: boolean; phoneE164?: string | null };
  nowMs: number;
  /** Tests swap the callable, the connection check and the WhatsApp opener. */
  send?: (request: ProjectNudgeRequest) => Promise<ProjectNudgeOutcome>;
  online?: () => Promise<boolean>;
  openUrl?: (url: string) => Promise<unknown>;
};

/**
 * KD-49 "Nudge everyone" (ux-spec 12.4.13): the J3 ⋯ item for Owners and Members of a shared,
 * unarchived project. The confirm says whom and how many tasks it reaches ("Nudge 6 people about
 * 11 open tasks?"); the `nudgeProject` callable checks everything again and sends one Inbox row
 * and push per person. Dimmed with the reason when nothing qualifies or it was used today. People
 * not on Karyavali yet get a WhatsApp list (NudgeWhatsAppSheet) instead.
 */
export function useNudgeEveryone(args: Args): {
  action: SheetAction | null;
  element: React.ReactElement;
} {
  const { project, viewerId, person } = args;
  const { confirm, element: confirmElement } = useConfirm();
  const [whatsApp, setWhatsApp] = React.useState<NudgeWhatsAppPerson[] | null>(null);
  const shown = !!project && !project.personal && !!viewerId && canNudgeProject(args.role);
  const state = useProjectNudgeState(shown ? viewerId : null, shown ? project.id : null);
  const nudgedToday = useNudgedTodayTaskIds(
    shown ? viewerId : null,
    shown ? project.id : null,
    args.nowMs,
  );

  const plan = React.useMemo(
    () =>
      shown && viewerId
        ? nudgeTasksPlan({
            // KD-91: what is finished goes to who approves it.
            tasks: args.tasks.map((t) => ({ ...t, waitingFor: waitingApprover(t, project) })),
            callerId: viewerId,
            role: args.role,
            isOnApp: (id) => !person(id).dormant,
            nudgedTodayTaskIds: nudgedToday,
          })
        : null,
    [shown, viewerId, project, args.tasks, args.role, person, nudgedToday],
  );
  if (!shown || !plan) return { action: null, element: confirmElement };

  const blocker = projectNudgeBlocker({
    role: args.role,
    projectArchived: project.archived,
    plan,
    state,
    nowMs: args.nowMs,
  });
  // Archived projects: no item at all (like the other editing items of J3 ⋯).
  if (blocker === 'project_archived' || blocker === 'cannot_nudge')
    return { action: null, element: confirmElement };

  const people = plan.recipients.size;
  const titleOf = new Map(args.tasks.map((t) => [t.id, t.title ?? ''] as const));
  const whatsAppPeople = (entries: { personId: string; taskIds: string[] }[]) =>
    entries.map(({ personId, taskIds }) => ({
      personId,
      name: person(personId).name,
      phoneE164: person(personId).phoneE164 ?? null,
      projectName: project.name,
      titles: taskIds.map((id) => titleOf.get(id) ?? ''),
    }));
  const localNotOnApp = [...plan.notOnApp].map(([personId, ts]) => ({
    personId,
    taskIds: ts.map((t) => t.id),
  }));

  const run = async () => {
    if (!(await (args.online ?? isOnlineNow)())) {
      toast(NES.offline);
      return;
    }
    const outcome = await (args.send ?? sendProjectNudge)({ projectId: project.id });
    if (!outcome.ok) {
      if (outcome.code === 'already_nudged') toast(NES.already);
      else if (outcome.code === 'not_on_app') setWhatsApp(whatsAppPeople(localNotOnApp));
      else toast(outcome.network ? NES.offline : NES.failed);
      return;
    }
    const { nudgedIds, notOnApp } = outcome.result;
    const sent = plural(nudgedIds.length, NES.sent);
    if (notOnApp.length === 0) {
      toast(sent);
      return;
    }
    confirm({
      title: sent,
      description: fmt(NES.offer.body, {
        names: joinNames(notOnApp.map((p) => person(p.personId).name)),
      }),
      confirmLabel: NES.offer.confirm,
      cancelLabel: NES.offer.cancel,
      destructive: false,
      confirmTestID: TestIds.project.nudgeEveryoneWhatsApp,
      onConfirm: () => setWhatsApp(whatsAppPeople(notOnApp)),
    });
  };

  const onPress = () => {
    // Everyone left is not on Karyavali yet: nothing for the server to send.
    if (people === 0) {
      runAfterSheetsClose(() => setWhatsApp(whatsAppPeople(localNotOnApp)));
      return;
    }
    const text = nudgeEveryoneConfirm({
      people,
      tasks: plan.tasks.length,
      notOnApp: plan.notOnApp.size,
    });
    confirm({
      title: text.title,
      description: text.body,
      confirmLabel: NES.confirm.nudge,
      cancelLabel: NES.confirm.cancel,
      destructive: false,
      confirmTestID: TestIds.project.nudgeEveryoneConfirm,
      cancelTestID: TestIds.project.nudgeEveryoneCancel,
      onConfirm: () => void run(),
    });
  };

  return {
    action: {
      key: NUDGE_EVERYONE_KEY,
      label: NES.menu,
      icon: BellRing,
      testID: TestIds.project.menuNudgeEveryone,
      disabled: blocker !== null,
      detail: nudgeEveryoneDetail({ blocker, people, notOnApp: plan.notOnApp.size }),
      onPress,
    },
    element: (
      <>
        {confirmElement}
        <NudgeWhatsAppSheet
          open={whatsApp !== null}
          onClose={() => setWhatsApp(null)}
          people={whatsApp ?? []}
          {...(args.openUrl ? { openUrl: args.openUrl } : {})}
        />
      </>
    ),
  };
}
