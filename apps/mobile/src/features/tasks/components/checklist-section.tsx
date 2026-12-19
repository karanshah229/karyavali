import { Ellipsis, Plus, Square, SquareCheck, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { LIMITS, type ChecklistItem } from '@karyavali/shared';

import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { OptionMenu, type MenuHandle } from './option-menu';
import { DETAIL_GROUP, LEADING_COLUMN, RowHairline } from './property-row';
import { SectionHeader } from './task-bits';
import { useFocusRegion } from '../hooks/use-outside-tap';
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
  /** F-4d iv: "Delete checklist" (after a confirm) clears every item. Editors only. */
  onDeleteAll?(): void;
};

/**
 * T3 Checklist: square checkboxes (tasks use circles, decision #9), inline edit, "Add item" with
 * Return adding the next one. Delete has a visible button (no swipe-only action) and asks first.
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
  onDeleteAll,
}: Props) {
  const { colors } = useColorScheme();
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState('');
  const done = items.filter((i) => i.done).length;
  const optionsMenu = React.useRef<MenuHandle>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  // D15: deleting an item asks first.
  const { confirm, element: confirmElement } = useConfirm();
  const askRemove = (item: ChecklistItem) =>
    confirm({
      title: fmt(T.detail.deleteItemTitle, { text: item.text }),
      confirmLabel: T.detail.deleteChecklistConfirm,
      cancelLabel: T.detail.cancel,
      confirmTestID: TestIds.task.checklistItemDeleteConfirm,
      onConfirm: () => onRemove(item.id),
    });
  // F-4d xii: a tap outside the add / edit field (or closing the keyboard) leaves it; an empty
  // new checklist then disappears.
  const fieldRow = React.useRef<React.ComponentRef<typeof View>>(null);
  const fieldInput = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  useFocusRegion(adding || editingId !== null, fieldRow, () => fieldInput.current?.blur());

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
      <View className="flex-row items-end">
        <View className="flex-1">
          <SectionHeader
            testID={TestIds.task.checklistHeader}
            text={fmt(T.detail.checklistHeader, { n: done, m: items.length })}
          />
        </View>
        {!readOnly && onDeleteAll && items.length > 0 ? (
          <Pressable
            testID={TestIds.task.checklistOptions}
            onPress={() => optionsMenu.current?.present()}
            className="h-12 w-12 items-center justify-center rounded-full active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={T.detail.checklistOptions}
          >
            <Icon as={Ellipsis} size={20} className="text-muted-foreground" />
          </Pressable>
        ) : null}
      </View>
      <View className={DETAIL_GROUP}>
        {items.map((item, i) => (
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
              <View ref={fieldRow} collapsable={false} className="flex-1">
                <TextInput
                  ref={fieldInput}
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
              </View>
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
                onPress={() => askRemove(item)}
                className="h-12 w-12 items-center justify-center rounded-full active:bg-accent"
                accessibilityRole="button"
                accessibilityLabel={fmt(T.detail.deleteItemLabel, { text: item.text })}
              >
                <Icon as={Trash2} size="md" className="text-muted-foreground" />
              </Pressable>
            )}
            {i < items.length - 1 || !readOnly ? <RowHairline inset={LEADING_COLUMN} /> : null}
          </View>
        ))}
        {readOnly ? null : adding ? (
          <View ref={fieldRow} collapsable={false} className="min-h-12 flex-row items-center">
            <View className="h-12 w-12 items-center justify-center">
              <Icon as={Square} size={22} className="text-input" />
            </View>
            <TextInput
              ref={fieldInput}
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
            className="min-h-12 flex-row items-center active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={T.detail.addItem}
          >
            <View className="w-12 items-center">
              <Icon as={Plus} size="md" scaleWithText className="text-primary" />
            </View>
            <Text className="flex-1 text-primary">{T.detail.addItem}</Text>
          </Pressable>
        )}
      </View>
      {!readOnly && onDeleteAll ? (
        <>
          <OptionMenu
            ref={optionsMenu}
            title={T.detail.checklistOptions}
            sections={[
              {
                options: [
                  {
                    key: 'delete',
                    label: T.detail.deleteChecklist,
                    icon: Trash2,
                    destructive: true,
                    testID: TestIds.task.checklistDeleteAll,
                  },
                ],
              },
            ]}
            testID={TestIds.task.checklistMenu}
            onSelect={(key) => {
              if (key === 'delete') setConfirmDelete(true);
            }}
          />
          <ConfirmDialog
            open={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            title={T.detail.deleteChecklistTitle}
            description={plural(items.length, {
              one: T.detail.deleteChecklistBodyOne,
              other: T.detail.deleteChecklistBody,
            })}
            confirmLabel={T.detail.deleteChecklistConfirm}
            cancelLabel={T.detail.cancel}
            destructive
            confirmTestID={TestIds.task.checklistDeleteConfirm}
            cancelTestID={TestIds.task.checklistDeleteCancel}
            onConfirm={() => onDeleteAll()}
          />
        </>
      ) : null}
      {confirmElement}
    </View>
  );
}
