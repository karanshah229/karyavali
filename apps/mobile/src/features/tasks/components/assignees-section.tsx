import { Check, ChevronDown, Circle, Clock, UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { completionSummary, waitsForPhotoOf, type CompletionMode } from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { MemberOp } from '@/data/member-ops';
import type { TaskDoc } from '@/data/types';
import { MS } from '@/features/members/strings';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { Facepile } from './collab-bits';
import { RowHairline } from './property-row';
import { CS } from '../collab-strings';
import { assigneeNames, spokenList } from '../domain/collab-text';
import { everyoneMode } from '../domain/completion-flow';
import { PHS } from '../photo-strings';

import type { TaskRights } from '../domain/access';
import type { PeopleDirectory } from '../hooks/use-people-directory';

const PARTS_PREVIEW = 5;

type Props = {
  task: TaskDoc;
  rights: TaskRights;
  directory: PeopleDirectory;
  viewerId: string | null;
  /** KD-94: finishing asks the approver, so nothing completes the task by itself. */
  hasApprover?: boolean;
  /** Inside the Properties group: the inset hairline under the row, none when last (O2). */
  last?: boolean;
  onOpenPicker(): void;
  onSetMode(mode: CompletionMode): void;
  onMarkPart(done: boolean): void;
  /** Queued dormant assignees not created yet (offline, F2). */
  pending?: readonly MemberOp[];
  onRetryPending?(key: string): void;
};

/**
 * T3 "Assignees" row, the completion mode line and the per-person list (ux-spec 12.4.2). Always
 * shown. Whoever may edit the task opens T10; the mode menu is for Owner and Members (12.1).
 */
export function AssigneesSection({
  task,
  rights,
  directory,
  viewerId,
  hasApprover,
  last,
  onOpenPicker,
  onSetMode,
  onMarkPart,
  pending = [],
  onRetryPending,
}: Props) {
  const [modeMenu, setModeMenu] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const people = [...new Set(task.assigneeIds)].map((id) => directory.person(id));
  const summary = completionSummary(task);
  const everyone = everyoneMode(task);
  const manage = rights.manageAssignees;
  const setsMode = rights.full;
  const anyDone = Object.keys(task.completion.doneBy ?? {}).length > 0;

  const modeText = everyone
    ? fmt(CS.assignees.allProgress, { n: summary.done, m: summary.total })
    : task.completion.mode === 'all'
      ? CS.assignees.all
      : CS.assignees.any;

  const value = people.length === 0 ? CS.assignees.none : spokenList(people.map((p) => p.label));

  const parts = everyone ? summary.people : [];
  const shownParts = showAll ? parts : parts.slice(0, PARTS_PREVIEW);

  return (
    <View className="bg-card">
      <Pressable
        testID={TestIds.taskCollab.assigneesRow}
        onPress={manage ? onOpenPicker : undefined}
        disabled={!manage}
        className="min-h-12 flex-row items-center gap-3 px-gutter py-2 active:bg-accent"
        android_ripple={manage ? { borderless: false } : undefined}
        accessibilityRole="button"
        accessibilityLabel={fmt(CS.assignees.rowLabel, { value })}
        accessibilityState={{ disabled: !manage }}
      >
        <Icon as={UsersRound} size="md" scaleWithText className="text-muted-foreground" />
        <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text>{CS.assignees.row}</Text>
          <View className="shrink flex-row flex-wrap items-center justify-end gap-1.5">
            {people.length === 0 ? (
              <Text className="text-muted-foreground">
                {manage ? CS.assignees.add : CS.assignees.none}
              </Text>
            ) : people.length === 1 ? (
              <View
                testID={TestIds.taskCollab.assignee(people[0]?.personId ?? '')}
                className="flex-row items-center gap-2"
              >
                <PersonAvatar
                  name={people[0]?.name}
                  uri={people[0]?.avatarUrl}
                  dormant={people[0]?.dormant}
                  size="sm"
                />
                <Text>{people[0]?.label}</Text>
              </View>
            ) : (
              <>
                <Facepile people={people} />
                <Text className="shrink" numberOfLines={2}>
                  {assigneeNames(people.map((p) => p.label))}
                </Text>
              </>
            )}
          </View>
        </View>
      </Pressable>

      {pending.map((op) => {
        const first = op.name?.trim().split(/\s+/)[0] || op.personId;
        const failed = op.status === 'failed';
        return (
          <View
            key={op.key}
            testID={TestIds.taskCollab.pendingAssignee(op.personId)}
            className="min-h-12 flex-row items-center gap-3 pl-12 pr-4"
          >
            <View>
              <PersonAvatar name={op.name} dormant size="sm" />
              {failed ? null : (
                <View className="absolute -bottom-1 -right-1 rounded-full bg-card p-px">
                  <Icon as={Clock} size="sm" className="text-muted-foreground" />
                </View>
              )}
            </View>
            <Text
              variant="subhead"
              className={cn('flex-1', failed ? 'text-destructive' : 'text-muted-foreground')}
            >
              {failed
                ? `${first} · ${MS.members.errorRow}`
                : fmt(CS.assignees.pendingAdd, { name: first })}
            </Text>
            {failed && onRetryPending ? (
              <Pressable
                testID={TestIds.taskCollab.pendingAssigneeRetry(op.personId)}
                onPress={() => onRetryPending(op.key)}
                hitSlop={8}
                className="min-h-12 justify-center px-2"
                accessibilityRole="button"
              >
                <Text className="font-medium text-primary">{MS.members.tryAgain}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {people.length >= 2 ? (
        <Pressable
          testID={TestIds.taskCollab.completionMode}
          onPress={setsMode ? () => setModeMenu(true) : undefined}
          disabled={!setsMode}
          className="min-h-12 flex-row items-center gap-1.5 pb-2 pl-12 pr-4"
          accessibilityRole={setsMode ? 'button' : 'text'}
          accessibilityLabel={modeText}
        >
          <Text variant="subhead" className={setsMode ? 'text-primary' : 'text-muted-foreground'}>
            {modeText}
          </Text>
          {setsMode ? (
            <Icon as={ChevronDown} size="sm" scaleWithText className="text-primary" />
          ) : null}
        </Pressable>
      ) : null}

      {shownParts.map((part) => {
        const p = directory.person(part.personId);
        const mine = part.personId === viewerId;
        // KD-91: finished, and the photo is on its way.
        const waiting = waitsForPhotoOf(task, part.personId);
        const state = waiting ? PHS.waiting : part.done ? CS.assignees.done : CS.assignees.notDone;
        return (
          <View
            key={part.personId}
            testID={TestIds.taskCollab.partRow(part.personId)}
            className="min-h-12 flex-row items-center gap-3 pl-12 pr-4"
            accessible={!mine || !rights.changeStatus}
            accessibilityLabel={fmt(CS.assignees.partLabel, {
              name: p.label,
              state,
            })}
          >
            <PersonAvatar name={p.name} uri={p.avatarUrl} dormant={p.dormant} size="sm" />
            <View className="flex-1">
              <Text numberOfLines={1}>{p.label}</Text>
              {waiting ? (
                <Text variant="footnote" className="text-primary">
                  {PHS.waiting}
                </Text>
              ) : null}
            </View>
            {mine && rights.changeStatus ? (
              <Pressable
                testID={
                  part.done || waiting
                    ? TestIds.taskCollab.partMarkNotDone
                    : TestIds.taskCollab.partMarkDone
                }
                onPress={() => onMarkPart(!part.done && !waiting)}
                hitSlop={8}
                className="min-h-12 justify-center px-2"
                accessibilityRole="button"
                accessibilityLabel={
                  part.done || waiting ? CS.assignees.markNotDone : CS.assignees.markDone
                }
              >
                <Text className="font-medium text-primary">
                  {part.done || waiting ? CS.assignees.markNotDone : CS.assignees.markDone}
                </Text>
              </Pressable>
            ) : waiting ? null : (
              <View className="flex-row items-center gap-1">
                <Icon
                  as={part.done ? Check : Circle}
                  size="sm"
                  scaleWithText
                  className={part.done ? 'text-status-done' : 'text-muted-foreground'}
                />
                <Text variant="subhead" className="text-muted-foreground">
                  {part.done ? CS.assignees.done : CS.assignees.notDone}
                </Text>
              </View>
            )}
          </View>
        );
      })}
      {!showAll && parts.length > PARTS_PREVIEW ? (
        <Pressable
          testID={TestIds.taskCollab.partsShowAll}
          onPress={() => setShowAll(true)}
          className="min-h-12 justify-center pl-12 pr-4"
          accessibilityRole="button"
        >
          <Text className="text-primary">{fmt(CS.assignees.showAll, { n: parts.length })}</Text>
        </Pressable>
      ) : null}
      {last ? null : <RowHairline />}

      <ActionSheet
        open={modeMenu}
        onClose={() => setModeMenu(false)}
        title={CS.assignees.modeTitle}
        actions={[
          {
            key: 'any',
            label: CS.assignees.any,
            detail:
              task.completion.mode === 'all' &&
              anyDone &&
              task.statusCategory !== 'done' &&
              !hasApprover
                ? CS.assignees.completesNow
                : CS.assignees.anyHelp,
            checked: task.completion.mode === 'any',
            testID: TestIds.taskCollab.completionModeAny,
            onPress: () => onSetMode('any'),
          },
          {
            key: 'all',
            label: CS.assignees.all,
            detail: CS.assignees.allHelp,
            checked: task.completion.mode === 'all',
            testID: TestIds.taskCollab.completionModeAll,
            onPress: () => onSetMode('all'),
          },
        ]}
      />
    </View>
  );
}
