import { BadgeCheck, CircleAlert } from 'lucide-react-native';
import * as React from 'react';

import { Callout } from '@/components/callout';
import { ListRow } from '@/components/list-row';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { TestIds } from '@/constants/test-ids';
import { useAllProjects, useOpenTasksKnown, useProjectsTasks } from '@/data';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { saveAccountApprover, usePrefs } from '@/features/notifications/data/prefs';
import { APS } from '@/features/tasks/approval-strings';
import {
  accountApproverPeople,
  finishedBy,
  whereCannotApprove,
  type ApproverChoice,
} from '@/features/tasks/domain/approver';
import { plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

/**
 * KD-94, P1 "Approver": who approves in every project you own that names nobody itself. The row,
 * what is said under its group, and the menu. The screen only places them.
 */
export function useAccountApprover() {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const { prefs, loading } = usePrefs();
  const projects = useAllProjects();
  const [open, setOpen] = React.useState(false);
  const { confirm, element: confirmElement } = useConfirm();

  const owned = React.useMemo(
    () => projects.data.filter((p) => p.ownerId === pid),
    [projects.data, pid],
  );
  const current = prefs.approver ?? null;
  // Everyone's name only while the menu is open.
  const directory = usePersonDirectory(
    open ? [...new Set(owned.flatMap((p) => p.memberIds))] : current ? [current] : [],
  );
  const name = !current ? APS.none : current === pid ? APS.you : directory.nameOf(current);

  // Tasks that wait now are counted while the menu is open and taking the approver off is possible.
  const inheriting = React.useMemo(
    () => (open && current ? owned.filter((p) => !p.approver) : []),
    [open, current, owned],
  );
  const tasks = useProjectsTasks(inheriting.map((p) => p.id));
  const known = useOpenTasksKnown();

  const choose = (value: string | null) => {
    const apply = () => saveAccountApprover(value);
    if (value) return apply();
    const waiting = inheriting.reduce(
      (n, project) =>
        n +
        finishedBy(
          tasks.filter((t) => t.projectId === project.id),
          project,
          (task) => ({ task, project: { ...project, ownerApprover: null } }),
        ),
      0,
    );
    const counted = inheriting.every((p) => known(p.id));
    if (counted && waiting === 0) return apply();
    runAfterSheetsClose(() =>
      confirm({
        title: APS.remove.title,
        description: counted
          ? plural(waiting, { one: APS.remove.one, other: APS.remove.other })
          : APS.remove.any,
        confirmLabel: APS.remove.confirm,
        cancelLabel: APS.remove.cancel,
        destructive: false,
        confirmTestID: TestIds.approval.removeConfirm,
        cancelTestID: TestIds.approval.removeCancel,
        onConfirm: apply,
      }),
    );
  };
  const action = (c: ApproverChoice): SheetAction => ({
    key: c.key,
    label: c.label,
    ...(c.detail ? { detail: c.detail } : {}),
    checked: c.value === current,
    testID: TestIds.profile.approverOption(c.key),
    onPress: () => c.value !== current && choose(c.value),
  });
  const gaps = whereCannotApprove(owned, current, name);

  return {
    row: (
      <ListRow
        key="approver"
        testID={TestIds.profile.approverRow}
        icon={BadgeCheck}
        title={APS.row}
        value={loading ? null : name}
        onPress={() => setOpen(true)}
      />
    ),
    /** Under the group, once someone is named. */
    note: current ? APS.accountNote : null,
    callout:
      gaps.length > 0 ? (
        <Callout testID={TestIds.profile.approverCallout} icon={CircleAlert}>
          {gaps.join('\n')}
        </Callout>
      ) : null,
    elements: (
      <>
        <ActionSheet
          open={open}
          onClose={() => setOpen(false)}
          title={APS.row}
          message={APS.accountHelp}
          testID={TestIds.profile.approverSheet}
          sections={[
            { actions: [action({ key: 'none', value: null, label: APS.none, detail: null })] },
            {
              title: APS.accountPeople,
              actions: accountApproverPeople(owned, pid, directory.get).map(action),
            },
          ]}
        />
        {confirmElement}
      </>
    ),
  };
}
