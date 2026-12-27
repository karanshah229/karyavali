import { Clock, Undo2, BadgeCheck } from 'lucide-react-native';
import * as React from 'react';

import {
  decidingApprover,
  isWaitingForApproval,
  mayChooseApprover,
  mayFinish,
} from '@karyavali/shared';

import { Callout } from '@/components/callout';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useMembers } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { buildMemberRows } from '@/features/members/domain/members';
import { fmt } from '@/i18n';

import { APS } from '../approval-strings';
import { usePeopleDirectory } from './use-people-directory';
import { PropertyRow } from '../components/property-row';
import { SendBackSheet } from '../components/send-back-sheet';
import * as actions from '../data/task-actions';
import {
  approverPeople,
  approverRow,
  finishedBy,
  taskApproverChoices,
  type ApproverChoice,
} from '../domain/approver';
import { joinNames } from '../domain/whatsapp-message';

type Input = {
  task: TaskDoc;
  project: ProjectDoc | null;
  viewerId: string | null;
  /** Owner or Member of the project, and the task can be changed now. */
  canEdit: boolean;
  /** May change the Status now. */
  canFinish: boolean;
  /** A new task that is not written yet: it has no approver of its own. */
  draft: boolean;
  onApprove(): void;
  /** KD-91: the photos it was finished with, beside Approve. */
  photos: React.ReactElement | null;
};

/**
 * KD-94, the approver's part of T3: the notice at the top (waiting, Approve, Send back, sent back),
 * the Approver row with its menu, and what "Add details" offers. The screen only places them.
 */
export function useTaskApprover(input: Input) {
  const { task, project, viewerId, canEdit, canFinish, draft, onApprove, photos } = input;
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [sendingBack, setSendingBack] = React.useState(false);
  const { confirm, element: confirmElement } = useConfirm();
  const members = useMembers(menuOpen ? task.projectId : null);

  const deciding = draft ? null : decidingApprover(task, project);
  const waiting = !draft && isWaitingForApproval(task, project);
  const doneBy = Object.keys(task.completion?.doneBy ?? {});
  const directory = usePeopleDirectory(
    [
      task.approver,
      project?.approver,
      project?.ownerApprover,
      deciding,
      task.sentBack?.by,
      ...doneBy,
      ...members.data.map((m) => m.personId),
    ].filter((id): id is string => !!id && id !== 'none'),
  );
  const nameOf = directory.nameOf;

  const mayChoose =
    !draft && canEdit && !!project && !!viewerId && mayChooseApprover(task, project, viewerId);
  const row = draft ? null : approverRow(task, project, viewerId, nameOf);

  const choose = (value: string | null) => {
    const apply = () => actions.setApprover(task, value);
    const finishes = finishedBy([task], project, (t) => ({
      task: { ...t, approver: value },
      project,
    }));
    if (finishes === 0) return apply();
    runAfterSheetsClose(() =>
      confirm({
        title: APS.remove.title,
        description: APS.remove.task,
        confirmLabel: APS.remove.confirm,
        cancelLabel: APS.remove.cancel,
        destructive: false,
        confirmTestID: TestIds.approval.removeConfirm,
        cancelTestID: TestIds.approval.removeCancel,
        onConfirm: apply,
      }),
    );
  };
  const current = task.approver ?? null;
  const action = (c: ApproverChoice): SheetAction => ({
    key: c.key,
    label: c.label,
    ...(c.detail ? { detail: c.detail } : {}),
    checked: c.value === current,
    testID: TestIds.approval.option(c.key),
    onPress: () => c.value !== current && choose(c.value),
  });

  const others = doneBy.filter((id) => id !== viewerId).map(nameOf);
  const mine = waiting && canFinish && mayFinish(task, project, viewerId ?? '');
  const sentBack = !draft && !waiting && task.statusCategory !== 'done' ? task.sentBack : null;

  const notice = mine ? (
    <Callout
      testID={TestIds.approval.callout}
      className="mt-2"
      tone="primary"
      icon={Clock}
      title={APS.waiting}
      actions={[
        {
          label: APS.approve,
          testID: TestIds.approval.approve,
          primary: true,
          onPress: onApprove,
        },
        {
          label: APS.sendBack,
          testID: TestIds.approval.sendBack,
          onPress: () => setSendingBack(true),
        },
      ]}
    >
      <>
        <Text variant="subhead" className="text-muted-foreground">
          {others.length > 0 ? fmt(APS.askYou, { names: joinNames(others) }) : APS.askYouPlain}
        </Text>
        {photos}
      </>
    </Callout>
  ) : waiting && deciding ? (
    <Callout testID={TestIds.approval.callout} className="mt-2" icon={Clock} title={APS.waiting}>
      {fmt(APS.asked, { name: directory.person(deciding).name })}
    </Callout>
  ) : sentBack ? (
    <Callout
      testID={TestIds.approval.sentBack}
      className="mt-2"
      icon={Undo2}
      title={
        sentBack.by === viewerId
          ? APS.sentBackYou
          : fmt(APS.sentBack, { name: nameOf(sentBack.by) })
      }
    >
      {sentBack.reason ? sentBack.reason : null}
    </Callout>
  ) : null;

  return {
    waiting,
    hasApprover: deciding !== null,
    notice,
    /** The Approver row, once any level says something. */
    row: row ? (
      <PropertyRow
        testID={TestIds.approval.row}
        icon={BadgeCheck}
        label={APS.row}
        readOnly={!mayChoose}
        onPress={() => setMenuOpen(true)}
        accessibilityLabel={[fmt(APS.rowLabel, { value: row.value }), row.note]
          .filter(Boolean)
          .join('. ')}
      >
        <Text className="shrink text-right">{row.value}</Text>
        {row.note ? (
          <Text variant="footnote" className="w-full text-right text-muted-foreground">
            {row.note}
          </Text>
        ) : null}
      </PropertyRow>
    ) : null,
    /** "Add details" offers it while there is no row. */
    canAdd: mayChoose && !row,
    openMenu: () => setMenuOpen(true),
    elements: draft ? null : (
      <>
        <ActionSheet
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          title={APS.row}
          message={APS.help}
          testID={TestIds.approval.sheet}
          sections={[
            { actions: taskApproverChoices(project, nameOf).map(action) },
            {
              title: APS.people,
              actions: approverPeople(
                buildMemberRows(members.data, viewerId, (id) => directory.person(id).name),
              ).map(action),
            },
          ]}
        />
        <SendBackSheet
          open={sendingBack}
          onClose={() => setSendingBack(false)}
          onSend={(reason) => actions.sendBack(task, reason)}
        />
        {confirmElement}
      </>
    ),
  };
}
