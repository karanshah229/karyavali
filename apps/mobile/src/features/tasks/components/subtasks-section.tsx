import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { isWaitingForApproval, LIMITS } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { DETAIL_GROUP, LEADING_COLUMN, RowHairline } from './property-row';
import { CompletionCircle, PendingChip, SectionHeader, WaitingMeta } from './task-bits';
import { TaskRowFrame } from './task-row';
import { APS } from '../approval-strings';
import { taskShortId } from '../domain/task-view';
import { taskStrings as T } from '../strings';

type Props = {
  subtasks: TaskDoc[];
  project: ProjectDoc | null;
  /** False at depth 3: subtasks can go 3 levels deep. */
  canAdd: boolean;
  readOnly?: boolean;
  /** Whose circle works, also when read-only: assignees complete their own subtasks. */
  canToggle(task: TaskDoc): boolean;
  addRequest?: number;
  onOpen(task: TaskDoc): void;
  onToggle(task: TaskDoc): void;
  onAdd(title: string): void;
};

/**
 * T3 Subtasks: circles (like tasks), title and ID, drill-in by tapping the row, "Add subtask"
 * with Return adding the next. At depth 3 adding is replaced by "Subtasks can go 3 levels deep."
 */
export function SubtasksSection({
  subtasks,
  project,
  canAdd,
  readOnly,
  canToggle,
  addRequest,
  onOpen,
  onToggle,
  onAdd,
}: Props) {
  const { colors } = useColorScheme();
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const done = subtasks.filter((t) => t.statusCategory === 'done').length;

  // "Add details" bumps addRequest: open the add field (state adjusted during render).
  const [seenRequest, setSeenRequest] = React.useState(addRequest);
  if (addRequest !== seenRequest) {
    setSeenRequest(addRequest);
    if (addRequest) setAdding(true);
  }

  const submit = () => {
    if (draft.trim()) onAdd(draft);
    setDraft('');
  };

  // Secondary section: hidden until it has content or is being added (ux-spec change 6).
  if (subtasks.length === 0 && !adding) return null;
  // A row follows the last subtask (Add subtask, or the depth note).
  const moreRows = !readOnly;

  return (
    <View>
      <SectionHeader
        testID={TestIds.task.subtasksHeader}
        text={fmt(T.detail.subtasksHeader, {
          n: done,
          m: subtasks.length,
        })}
      />
      <View className={DETAIL_GROUP}>
        {subtasks.map((sub, i) => {
          const id = taskShortId(sub, project);
          const waiting = isWaitingForApproval(sub, project);
          return (
            <View key={sub.id}>
              <TaskRowFrame
                testID={TestIds.task.subtaskRow(sub.id)}
                onPress={() => onOpen(sub)}
                accessibilityLabel={[
                  fmt(T.detail.openSubtaskLabel, {
                    title: sub.title,
                    id: id ?? T.detail.pendingLabel,
                  }),
                  waiting ? APS.waiting : null,
                ]
                  .filter(Boolean)
                  .join('. ')}
                flush
                centerLeading
                bodyClassName="flex-row flex-wrap items-center gap-x-2 py-2 pr-3"
                leading={
                  <CompletionCircle
                    testID={TestIds.task.subtaskCircle(sub.id)}
                    category={sub.statusCategory}
                    title={sub.title}
                    waiting={waiting}
                    disabled={!canToggle(sub)}
                    onPress={() => onToggle(sub)}
                  />
                }
              >
                <Text
                  className={cn('shrink', sub.statusCategory === 'done' && 'text-muted-foreground')}
                >
                  {sub.title}
                </Text>
                {id ? (
                  <Text
                    variant="footnote"
                    className="text-muted-foreground"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {id}
                  </Text>
                ) : (
                  <PendingChip />
                )}
                {waiting ? <WaitingMeta /> : null}
              </TaskRowFrame>
              {i < subtasks.length - 1 || moreRows ? <RowHairline inset={LEADING_COLUMN} /> : null}
            </View>
          );
        })}
        {readOnly ? null : !canAdd ? (
          <Text
            testID={TestIds.task.depthNote}
            variant="footnote"
            className="px-4 py-3 text-muted-foreground"
          >
            {T.detail.depthLimit}
          </Text>
        ) : adding ? (
          <View className="min-h-12 flex-row items-center pr-3">
            <View className="h-12 w-12 items-center justify-center">
              <View className="h-6 w-6 rounded-full border-2 border-input" />
            </View>
            <TextInput
              testID={TestIds.task.addSubtaskInput}
              autoFocus
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={submit}
              onBlur={() => {
                submit();
                setAdding(false);
              }}
              submitBehavior="submit"
              returnKeyType="next"
              maxLength={LIMITS.taskTitle}
              placeholder={T.detail.addSubtask}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={T.detail.addSubtask}
              className="min-h-12 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
            />
          </View>
        ) : (
          <Pressable
            testID={TestIds.task.addSubtask}
            onPress={() => setAdding(true)}
            className="min-h-12 flex-row items-center active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={T.detail.addSubtask}
          >
            <View className="w-12 items-center">
              <Icon as={Plus} size="md" scaleWithText className="text-primary" />
            </View>
            <Text className="flex-1 text-primary">{T.detail.addSubtask}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
