import { Plus, Square, SquareCheck, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { LIMITS, type ChecklistItem } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { SectionHeader } from './task-bits';
import { taskStrings as T } from '../strings';

type Props = {
  items: ChecklistItem[];
  readOnly?: boolean;
  /** M2 task-only assignees: tick and untick only, even when `readOnly` (12.4.9). */
  canTick?: boolean;
  /** Changes to open the add field (from "Add details"). */
  addRequest?: number;
  onAdd(text: string): void;
  onToggle(itemId: string): void;
  onEdit(itemId: string, text: string): void;
  onRemove(itemId: string): void;
};

/**
 * T3 Checklist: square checkboxes (tasks use circles, decision #9), inline edit, "Add item" with
 * Return adding the next one. Delete has a visible button (no swipe-only action).
 */
export function ChecklistSection({
  items,
  readOnly,
  canTick,
  addRequest,
  onAdd,
  onToggle,
  onEdit,
  onRemove,
}: Props) {
  const { colors } = useColorScheme();
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState('');
  const done = items.filter((i) => i.done).length;

  // "Add details" bumps addRequest: open the add field (state adjusted during render).
  const [seenRequest, setSeenRequest] = React.useState(addRequest);
  if (addRequest !== seenRequest) {
    setSeenRequest(addRequest);
    if (addRequest) setAdding(true);
  }

  const submitAdd = () => {
    if (draft.trim()) onAdd(draft);
    setDraft('');
  };
  const commitEdit = () => {
    if (editingId) onEdit(editingId, editText);
    setEditingId(null);
  };

  // Secondary section: hidden until it has items or one is being added (ux-spec change 6).
  if (items.length === 0 && !adding) return null;

  return (
    <View>
      <SectionHeader
        testID={TestIds.task.checklistHeader}
        text={fmt(T.detail.checklistHeader, { n: done, m: items.length })}
      />
      <View className="overflow-hidden rounded-lg bg-card">
        {items.map((item) => (
          <View
            key={item.id}
            testID={TestIds.task.checklistItem(item.id)}
            className="min-h-12 flex-row items-center pr-1"
          >
            <Pressable
              testID={TestIds.task.checklistCheckbox(item.id)}
              disabled={readOnly && !canTick}
              onPress={() => onToggle(item.id)}
              className="h-12 w-12 items-center justify-center"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.done, disabled: !!readOnly && !canTick }}
              accessibilityLabel={item.text}
            >
              <Icon
                as={item.done ? SquareCheck : Square}
                size={22}
                className={item.done ? 'text-primary' : 'text-input'}
              />
            </Pressable>
            {editingId === item.id ? (
              <TextInput
                autoFocus
                value={editText}
                onChangeText={setEditText}
                onBlur={commitEdit}
                onSubmitEditing={commitEdit}
                returnKeyType="done"
                maxLength={LIMITS.checklistText}
                accessibilityLabel={fmt(T.detail.editItemLabel, { text: item.text })}
                className="min-h-12 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
              />
            ) : (
              <Pressable
                className="min-h-12 flex-1 justify-center py-2"
                disabled={readOnly}
                onPress={() => {
                  setEditingId(item.id);
                  setEditText(item.text);
                }}
                accessibilityRole="button"
                accessibilityLabel={fmt(T.detail.editItemLabel, { text: item.text })}
              >
                <Text className={cn(item.done && 'text-muted-foreground line-through')}>
                  {item.text}
                </Text>
              </Pressable>
            )}
            {readOnly ? null : (
              <Pressable
                testID={TestIds.task.checklistDelete(item.id)}
                onPress={() => onRemove(item.id)}
                className="h-12 w-12 items-center justify-center rounded-full active:bg-accent"
                accessibilityRole="button"
                accessibilityLabel={fmt(T.detail.deleteItemLabel, { text: item.text })}
              >
                <Icon as={Trash2} size={18} className="text-muted-foreground" />
              </Pressable>
            )}
          </View>
        ))}
        {readOnly ? null : adding ? (
          <View className="min-h-12 flex-row items-center">
            <View className="h-12 w-12 items-center justify-center">
              <Icon as={Square} size={22} className="text-input" />
            </View>
            <TextInput
              testID={TestIds.task.addItemInput}
              autoFocus
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={submitAdd}
              onBlur={() => {
                submitAdd();
                setAdding(false);
              }}
              submitBehavior="submit"
              returnKeyType="next"
              maxLength={LIMITS.checklistText}
              placeholder={T.detail.addItem}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={T.detail.addItem}
              className="min-h-12 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
            />
          </View>
        ) : (
          <Pressable
            testID={TestIds.task.addItem}
            onPress={() => setAdding(true)}
            className="min-h-12 flex-row items-center gap-3 px-3 active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={T.detail.addItem}
          >
            <Icon as={Plus} size={20} scaleWithText className="text-primary" />
            <Text className="flex-1 text-primary">{T.detail.addItem}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
