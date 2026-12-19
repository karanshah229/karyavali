import { Stack, useLocalSearchParams } from 'expo-router';
import { Check, Plus, Tag as TagIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LIMITS, ruleReferences, validateTagName, type Tag } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { FormField } from '@/components/form-field';
import { ListRow, ListSection } from '@/components/list-row';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, SheetTextInput } from '@/components/ui/sheet';
import { SheetBody, SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { useSheetKeyboardOpen } from '@/components/ui/sheet-keyboard';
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
import { fmt, plural, S } from '@/i18n';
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
                  <Icon as={Plus} size="lg" className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="grow p-gutter pb-12"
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
          <ListSection>
            {entries.map(([id, tag]) => {
              const n = countOf(id);
              const count = plural(n, { one: PS.tags.countOne, other: PS.tags.count });
              return (
                <ListRow
                  key={id}
                  testID={TestIds.tags.row(id)}
                  // The dot sits in an icon-wide column, so the names line up with "New tag".
                  avatar={
                    <View className="size-5 items-center justify-center">
                      <View
                        className={cn('size-3 rounded-pill', TAG_COLOR_CLASSES[tag.color]?.dot)}
                      />
                    </View>
                  }
                  title={tag.name}
                  value={count}
                  onPress={editable ? () => setEditing({ id, tag }) : undefined}
                />
              );
            })}
            {editable ? (
              <ListRow
                testID={TestIds.tags.newTag}
                icon={Plus}
                title={newTagLabel}
                primary
                onPress={openNew}
              />
            ) : null}
          </ListSection>
        )}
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
  const keyboardOpen = useSheetKeyboardOpen();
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
    <View
      style={{ flexShrink: 1, paddingBottom: live ? (keyboardOpen ? 0 : insets.bottom) + 12 : 0 }}
    >
      {/* Edit saves as you go ("Done" closes); New closes with × and adds from the footer. */}
      {live ? (
        <SheetHeader
          title={PS.tags.edit}
          action={{
            label: S.common.done,
            onPress: () => {
              nameField.flush();
              onClose();
            },
            testID: TestIds.tags.done,
          }}
        />
      ) : (
        <SheetHeader
          title={PS.tags.newTag.replace('+ ', '')}
          onClose={onClose}
          closeLabel={PS.tags.cancel}
          closeTestID={TestIds.tags.cancel}
        />
      )}
      <SheetBody contentClassName="gap-4 px-4">
        <FormField label={PS.tags.name}>
          <SheetTextInput
            testID={TestIds.tags.nameInput}
            value={name}
            onChangeText={live ? nameField.onChangeText : setNewName}
            onBlur={live ? nameField.onBlur : undefined}
            autoFocus={!editing.id}
            maxLength={LIMITS.tagName}
            accessibilityLabel={PS.tags.name}
            returnKeyType="done"
            onSubmitEditing={live ? nameField.flush : add}
            className="min-h-12 rounded-control border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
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
        </FormField>
        <FormField label={PS.tags.colour}>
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
                    {selected ? <Icon as={Check} size="sm" className={cls?.fg} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </FormField>
        {editing.id ? (
          <Button
            variant="ghost"
            testID={TestIds.tags.delete}
            onPress={() => onDelete(editing.id as string)}
          >
            <Text className="text-destructive">{PS.tags.delete}</Text>
          </Button>
        ) : null}
      </SheetBody>
      {live ? null : (
        <SheetFooter>
          <Button testID={TestIds.tags.save} disabled={!ok} onPress={add}>
            <Text>{PS.tags.add}</Text>
          </Button>
        </SheetFooter>
      )}
    </View>
  );
}
