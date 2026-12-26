import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { countSubtasksOf, planBulkAdd, type BulkCopyOptions } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useProjects, type ProjectDoc, type TaskDoc } from '@/data';
import { CopyTarget } from '@/features/board/components/copy-target';
import { defaultCopyTarget, lacksSubtasks } from '@/features/board/domain/m3-flows';
import { LS } from '@/features/board/m3-strings';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, plural } from '@/i18n';

import { copyDropLines } from '../domain/copy-lines';
import { askLines } from '../hooks/use-bulk-run';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';

type Props = {
  open: boolean;
  /** The ticked tasks, two or more. */
  items: readonly BulkTask[];
  pid: string;
  tasksIn(projectId: string): readonly TaskDoc[];
  onClose(): void;
  onCopy(tasks: readonly BulkTask[], target: ProjectDoc, copy: BulkCopyOptions): void;
};

/**
 * Make a copy for several tasks (KD-63): T16 without a title, with the same choices for all of
 * them. The server makes the copies, so it needs a connection to start.
 */
export function BulkCopySheet({ open, items, pid, tasksIn, onClose, onCopy }: Props) {
  const online = useIsOnline();
  const projects = useProjects().data;
  const [targetId, setTargetId] = React.useState<string | null>(null);
  const [copy, setCopy] = React.useState<BulkCopyOptions>(DEFAULTS);
  const [refused, setRefused] = React.useState(false);
  const [openedAt, setOpenedAt] = React.useState(open);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setTargetId(null);
      setCopy(DEFAULTS);
      setRefused(false);
    }
  }
  const set = (key: keyof BulkCopyOptions) => (on: boolean) =>
    setCopy((c) => ({ ...c, [key]: on }));

  const plan = React.useMemo(
    () => planBulkAdd('copy', items, { pid, together: copy.subtasks }),
    [items, pid, copy.subtasks],
  );
  const tasks = plan.change.map((i) => i.task);
  // What goes along: the subtasks that are not ticked too. Counted by the server when they are
  // not on this phone.
  const all = [...plan.change, ...plan.withParent].map((i) => i.task);
  const here = [...new Set(all.map((t) => t.projectId))].flatMap((id) =>
    tasksIn(id).filter((t) => !t.deletedAt && t.kind !== 'mirror'),
  );
  const roots = planBulkAdd('copy', items, { pid, together: true }).change.map((i) => i.task);
  const subtasks = Math.max(
    countSubtasksOf(roots, here),
    roots.reduce((n, t) => n + (t.subtaskCount ?? 0), 0),
  );
  // Everything that is copied, as far as it is on this phone. When subtasks are missing here, what
  // they have is not known: the choices are offered (KD-65).
  const ticked = new Set(all.map((t) => t.id));
  const copied = copy.subtasks
    ? [
        ...all,
        ...here.filter(
          (t) => !ticked.has(t.id) && (t.ancestorIds ?? []).some((id) => ticked.has(id)),
        ),
      ]
    : all;
  const unknown = copy.subtasks && lacksSubtasks(copied);
  const anyChecklist = unknown || copied.some((t) => (t.checklist ?? []).length > 0);
  const anyAssignees = unknown || copied.some((t) => t.assigneeIds.length > 0);

  // The project all of them are in, when tasks can be added there; else the Default project.
  const first = plan.change[0];
  const sameProject = plan.change.every((i) => i.task.projectId === first?.task.projectId);
  const canAdd = first?.role === 'owner' || first?.role === 'member';
  const chosen =
    targetId ??
    (first && sameProject && canAdd
      ? first.task.projectId
      : defaultCopyTarget(
          '',
          projects.filter((p) => p.personal),
        ));
  const target = projects.find((p) => p.id === chosen) ?? null;
  const outsiders =
    target !== null &&
    (unknown || copied.some((t) => t.assigneeIds.some((id) => !target.memberIds.includes(id))));
  const assigneesHint =
    outsiders && target ? fmt(BKS.copyJob.assigneesHint, { project: target.name }) : null;
  const notes = [...askLines(plan), ...(target ? copyDropLines(plan.change, target) : [])];

  const create = () => {
    if (!target || tasks.length === 0) return;
    if (!online) {
      setRefused(true);
      return;
    }
    onClose();
    onCopy(plan.change, target, copy);
  };
  const label = plural(tasks.length, { one: BKS.copyJob.createOne, other: BKS.copyJob.create });

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={LS.copy.title}
      testID={TestIds.bulk.copySheet}
    >
      <SheetHeader title={LS.copy.title} onClose={onClose} closeTestID={TestIds.copy.cancel} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 8 }}
      >
        <View className="mx-4 mt-2 gap-groups">
          <CopyTarget key={String(open)} target={target} onPick={setTargetId} />
          {subtasks > 0 || anyChecklist || anyAssignees ? (
            <ListSection header={LS.copy.include}>
              {subtasks > 0 ? (
                <ListRow
                  testID={TestIds.copy.includeSubtasks}
                  title={fmt(LS.copy.subtasks, { n: subtasks })}
                  switch={{ checked: copy.subtasks, onCheckedChange: set('subtasks') }}
                />
              ) : null}
              {anyChecklist ? (
                <ListRow
                  testID={TestIds.copy.includeChecklist}
                  title={BKS.copyJob.checklists}
                  subtitle={LS.copy.checklistHint}
                  switch={{ checked: copy.checklist, onCheckedChange: set('checklist') }}
                  accessibilityLabel={BKS.copyJob.checklists}
                  accessibilityHint={LS.copy.checklistHint}
                />
              ) : null}
              {anyAssignees ? (
                <ListRow
                  testID={TestIds.copy.includeAssignees}
                  title={LS.copy.assignees}
                  subtitle={assigneesHint}
                  switch={{ checked: copy.assignees, onCheckedChange: set('assignees') }}
                  accessibilityLabel={LS.copy.assignees}
                  accessibilityHint={assigneesHint ?? undefined}
                />
              ) : null}
            </ListSection>
          ) : null}
        </View>
        {notes.length > 0 ? (
          <Text
            testID={TestIds.bulk.copyNote}
            variant="footnote"
            className="mx-4 mt-3 text-foreground"
            accessibilityLiveRegion="polite"
          >
            {notes.join('\n')}
          </Text>
        ) : null}
        <Text variant="footnote" className="mx-4 mt-3 text-muted-foreground">
          {`${BKS.copyJob.footnote} ${BKS.job.background}`}
        </Text>
        {refused && !online ? (
          <Text
            testID={TestIds.bulk.copyOffline}
            variant="footnote"
            className="mx-4 mt-3 text-destructive"
            accessibilityLiveRegion="polite"
            role="alert"
          >
            {BKS.copyJob.offline}
          </Text>
        ) : null}
      </ScrollView>
      <SheetFooter>
        <Button
          testID={TestIds.copy.create}
          onPress={create}
          disabled={!target || tasks.length === 0}
          accessibilityLabel={label}
        >
          <Text>{label}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}

const DEFAULTS: BulkCopyOptions = { subtasks: true, checklist: true, assignees: false };
