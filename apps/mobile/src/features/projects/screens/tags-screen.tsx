import { Stack, useLocalSearchParams } from 'expo-router';
import { Check, Plus, Tag as TagIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LIMITS, ruleReferences, validateTagName, type Tag } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, SheetTextInput } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  createTag,
  deleteTag,
  updateTag,
  useBoardTasks,
  useProject,
  type ProjectDoc,
} from '@/data';
import { TAG_COLOR_CLASSES } from '@/features/board/components/meta-icons';
import { useRules } from '@/features/rules/data/rules';
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import { TAG_NAMES } from '@/theme/tokens';

import { PS } from '../strings';

type Editing = { id: string | null; tag: Tag } | null;

/** First tag colour not used yet in the project (T7 default), else grey. */
export function nextTagColor(tags: Record<string, Tag>): string {
  const used = new Set(Object.values(tags).map((t) => t.color));
  return TAG_NAMES.find((c) => !used.has(c)) ?? 'gray';
}

/**
 * J8 Tags: colour dot + name + task count; "+ New tag" (one Add); tap to rename / recolour (autosave,
 * D14) / delete (asks first, D15).
 */
export function TagsScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const pid = useAuthStore((s) => s.pid);
  const { data: project } = useProject(projectId);
  const { data: tasks } = useBoardTasks(projectId);
  const [editing, setEditing] = React.useState<Editing>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);
  // M4: rules that use the tag pause when it is deleted (12B.18 J8).
  const tagRules = useRules(deleting ? projectId : null).data;

  if (!project) return <View className="flex-1 bg-background" />;
  const editable = project.ownerId === pid && !project.archived;
  const entries = Object.entries(project.tags).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const countOf = (tagId: string) => tasks.filter((t) => t.tagIds.includes(tagId)).length;
  const tagRuleCount = deleting
    ? tagRules.filter((r) => ruleReferences(r).tagIds.includes(deleting)).length
    : 0;
  // F-5s: the same add controls as J18 Fields — header "+", a primary button in the empty state
  // and a "+" row after the list.
  const newTagLabel = PS.tags.newTag.replace('+ ', '');
  const openNew = () =>
    setEditing({ id: null, tag: { name: '', color: nextTagColor(project.tags) } });

  return (
    <View testID={TestIds.tags.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: PS.tags.title,
          headerRight: editable
            ? () => (
                <Pressable
                  testID={TestIds.tags.add}
                  onPress={openNew}
                  role="button"
                  accessibilityLabel={newTagLabel}
                  {...hiddenWhileEmpty(entries.length === 0)}
                  className="min-h-12 min-w-12 items-center justify-center"
                >
                  <Icon as={Plus} size={24} className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="grow gap-3 p-4 pb-12"
      >
        {entries.length === 0 ? (
          <EmptyState
            icon={TagIcon}
            title={PS.tags.empty}
            body={PS.tags.emptyBody}
            titleTestID={TestIds.tags.emptyTitle}
            action={
              editable
                ? { label: newTagLabel, onPress: openNew, testID: TestIds.tags.emptyAdd }
                : undefined
            }
          />
        ) : (
          <View className="overflow-hidden rounded-xl">
            {entries.map(([id, tag], i) => {
              const n = countOf(id);
              const count = plural(n, { one: PS.tags.countOne, other: PS.tags.count });
              return (
                <Pressable
                  key={id}
                  testID={TestIds.tags.row(id)}
                  disabled={!editable}
                  onPress={() => setEditing({ id, tag })}
                  role="button"
                  accessibilityLabel={`${tag.name}, ${count}`}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent',
                    i < entries.length - 1 && 'border-b border-border',
                  )}
                >
                  <View className={cn('size-3 rounded-full', TAG_COLOR_CLASSES[tag.color]?.dot)} />
                  <Text className="flex-1">{tag.name}</Text>
                  <Text variant="muted">{count}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {editable && entries.length > 0 ? (
          <Pressable
            testID={TestIds.tags.newTag}
            onPress={openNew}
            role="button"
            accessibilityLabel={newTagLabel}
            className="min-h-12 flex-row items-center gap-2 rounded-xl bg-card px-4 active:bg-accent"
          >
            <Icon as={Plus} size={20} className="text-primary" />
            <Text className="text-primary">{newTagLabel}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <ControlledSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        accessibilityLabel={PS.tags.edit}
      >
        {editing ? (
          <TagEditor
            key={editing.id ?? 'new'}
            project={project}
            editing={editing}
            onClose={() => setEditing(null)}
            onDelete={(id) => {
              setEditing(null);
              runAfterSheetsClose(() => setDeleting(id));
            }}
          />
        ) : null}
      </ControlledSheet>
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={fmt(PS.tags.deleteTitle, {
          tag: deleting ? (project.tags[deleting]?.name ?? '') : '',
        })}
        description={[
          plural(deleting ? countOf(deleting) : 0, {
            one: PS.tags.deleteBodyOne,
            other: PS.tags.deleteBody,
          }),
          tagRuleCount > 0
            ? plural(tagRuleCount, { one: PS.tags.ruleUses, other: PS.tags.rulesUse })
            : null,
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={PS.tags.delete}
        destructive
        confirmTestID={TestIds.tags.deleteConfirm}
        onConfirm={() => deleting && deleteTag(project, deleting)}
      />
    </View>
  );
}

function TagEditor({
  project,
  editing,
  onClose,
  onDelete,
}: {
  project: ProjectDoc;
  editing: NonNullable<Editing>;
  onClose(): void;
  onDelete(id: string): void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const tagId = editing.id;
  // Edit: the live tag (D14 autosave: name after a pause / blur / close, colour on tap).
  const live = tagId ? (project.tags[tagId] ?? editing.tag) : null;
  const [newName, setNewName] = React.useState(editing.tag.name);
  const [newColor, setNewColor] = React.useState(editing.tag.color);
  const nameField = useAutosaveText({
    saved: live?.name ?? '',
    valid: (value) => validateTagName(value) === null,
    save: (value) => tagId && live && updateTag(project, tagId, { ...live, name: value }),
  });
  const name = live ? nameField.value : newName;
  const color = live ? live.color : newColor;
  const ok = validateTagName(name) === null;
  const pickColor = (c: string) => {
    if (!live) return setNewColor(c);
    if (tagId && c !== live.color) updateTag(project, tagId, { ...live, color: c });
  };
  const add = () => {
    if (live || !ok) return;
    createTag(project, { name: newName, color: newColor });
    onClose();
  };
  return (
    <View className="gap-4 px-4 pt-1" style={{ paddingBottom: insets.bottom + 12 }}>
      <Text variant="headline" role="heading">
        {editing.id ? PS.tags.edit : PS.tags.newTag.replace('+ ', '')}
      </Text>
      <SheetTextInput
        testID={TestIds.tags.nameInput}
        value={name}
        onChangeText={live ? nameField.onChangeText : setNewName}
        onBlur={live ? nameField.onBlur : undefined}
        autoFocus={!editing.id}
        maxLength={LIMITS.tagName}
        placeholder={PS.tags.name}
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={PS.tags.name}
        returnKeyType="done"
        onSubmitEditing={live ? nameField.flush : add}
        className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
      />
      {live && nameField.reverted !== null ? (
        <Text
          testID={TestIds.tags.nameReverted}
          variant="footnote"
          className="text-destructive"
          accessibilityLiveRegion="polite"
        >
          {fmt(PS.tags.nameReverted, { name: nameField.reverted })}
        </Text>
      ) : null}
      <View
        role="radiogroup"
        accessibilityLabel={PS.tags.colour}
        className="flex-row flex-wrap gap-1"
      >
        {TAG_NAMES.map((c) => {
          const selected = c === color;
          const cls = TAG_COLOR_CLASSES[c];
          return (
            <Pressable
              key={c}
              testID={TestIds.tags.color(c)}
              onPress={() => pickColor(c)}
              role="radio"
              accessibilityLabel={PS.colours[c]}
              accessibilityState={{ checked: selected }}
              className="size-12 items-center justify-center"
            >
              <View
                className={cn(
                  'size-9 items-center justify-center rounded-full',
                  cls?.bg,
                  selected && 'border-2 border-foreground',
                )}
              >
                {selected ? <Icon as={Check} size={16} className={cls?.fg} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {live ? null : (
        <View className="flex-row gap-3">
          <Button
            variant="outline"
            className="flex-1"
            testID={TestIds.tags.cancel}
            onPress={onClose}
          >
            <Text>{PS.tags.cancel}</Text>
          </Button>
          <Button className="flex-1" testID={TestIds.tags.save} disabled={!ok} onPress={add}>
            <Text>{PS.tags.add}</Text>
          </Button>
        </View>
      )}
      {editing.id ? (
        <Button
          variant="ghost"
          testID={TestIds.tags.delete}
          onPress={() => onDelete(editing.id as string)}
        >
          <Text className="text-destructive">{PS.tags.delete}</Text>
        </Button>
      ) : null}
    </View>
  );
}
