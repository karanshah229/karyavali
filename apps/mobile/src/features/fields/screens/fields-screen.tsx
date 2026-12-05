import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ListPlus, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { canAddField, fieldUsage, ruleReferences } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { ActionSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useArchivedTasks, useBoardTasks, useProject } from '@/data';
import { useRules } from '@/features/rules/data/rules';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { EditFieldSheet, type EditFieldTarget } from '../components/edit-field-sheet';
import { moveField, removeField } from '../data/fields';
import { fieldIcon, fieldTypeLabel, liveFields } from '../domain/field-format';
import { FS } from '../strings';

/**
 * J18 Fields (ux-spec 12B.3): the Owner's list of the project's fields in T3 order. Tap → J19;
 * long-press → Edit, Move up, Move down, Delete (also screen-reader actions). Read-only in an
 * archived project. If ownership moves while open, pops back to J5 without an alert (12B.1).
 */
export function FieldsScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const { data: project, loading } = useProject(projectId);
  const isOwner = !!project && project.ownerId === pid;
  const board = useBoardTasks(isOwner ? projectId : null).data;
  const archived = useArchivedTasks(isOwner ? projectId : null).data;
  const rules = useRules(isOwner ? projectId : null).data;
  const tasks = React.useMemo(() => [...board, ...archived], [board, archived]);

  const [editing, setEditing] = React.useState<EditFieldTarget>(null);
  const [menuFor, setMenuFor] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);
  const [highlight, setHighlight] = React.useState<string | null>(null);

  // Live rights (12B.1): not the Owner any more → back to J5.
  const lostOwnership = !loading && !!project && !isOwner;
  React.useEffect(() => {
    if (lostOwnership && router.canGoBack()) router.back();
  }, [lostOwnership, router]);

  if (!project || !isOwner) return <View className="flex-1 bg-background" />;

  const fields = liveFields(project.fieldDefs);
  const readOnly = project.archived;
  const canAdd = !readOnly && canAddField(project.fieldDefs);
  const openNew = () => setEditing({ fieldId: null });
  const index = (id: string) => fields.findIndex((f) => f.id === id);
  const menuIndex = menuFor ? index(menuFor) : -1;

  const deletingDef = deleting ? project.fieldDefs?.[deleting] : null;
  const usage = deleting ? fieldUsage(tasks, deleting) : 0;
  const ruleCount = deleting
    ? rules.filter((r) => ruleReferences(r).fieldIds.includes(deleting)).length
    : 0;

  return (
    <View testID={TestIds.fields.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: FS.list.title,
          headerRight: canAdd
            ? () => (
                <Pressable
                  testID={TestIds.fields.add}
                  onPress={openNew}
                  role="button"
                  accessibilityLabel={FS.list.add}
                  {...hiddenWhileEmpty(fields.length === 0)}
                  className="min-h-12 min-w-12 items-center justify-center"
                >
                  <Icon as={Plus} size={24} className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      {fields.length === 0 ? (
        <EmptyState
          icon={ListPlus}
          title={FS.list.emptyTitle}
          titleTestID={TestIds.fields.emptyTitle}
          body={FS.list.emptyBody}
          action={
            canAdd
              ? { label: FS.list.emptyAction, onPress: openNew, testID: TestIds.fields.emptyAdd }
              : undefined
          }
        />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
          <Text variant="footnote" className="px-4 text-muted-foreground">
            {fmt(FS.list.intro, { project: project.name })}
          </Text>
          <View className="overflow-hidden rounded-xl">
            {fields.map(({ id, def }, i) => {
              const typeLabel = fieldTypeLabel(def);
              return (
                <Pressable
                  key={id}
                  testID={TestIds.fields.row(id)}
                  onPress={() => setEditing({ fieldId: id })}
                  onLongPress={readOnly ? undefined : () => setMenuFor(id)}
                  role="button"
                  accessibilityLabel={fmt(FS.list.rowLabel, { name: def.name, type: typeLabel })}
                  accessibilityHint={FS.list.rowHint}
                  accessibilityActions={
                    readOnly
                      ? undefined
                      : [
                          { name: 'moveUp', label: FS.list.moveUp },
                          { name: 'moveDown', label: FS.list.moveDown },
                          { name: 'delete', label: FS.list.delete },
                        ]
                  }
                  onAccessibilityAction={(e) => {
                    const name = e.nativeEvent.actionName;
                    if (name === 'moveUp' && i > 0) moveField(project, id, i - 1);
                    if (name === 'moveDown' && i < fields.length - 1) moveField(project, id, i + 1);
                    if (name === 'delete') setDeleting(id);
                  }}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent',
                    i > 0 && 'border-t border-border',
                    highlight === id && 'bg-accent',
                  )}
                >
                  <Icon as={fieldIcon(def.type)} size={20} className="text-muted-foreground" />
                  <Text className="flex-1">{def.name}</Text>
                  <Text variant="muted">{typeLabel}</Text>
                </Pressable>
              );
            })}
          </View>
          {canAdd ? (
            <Pressable
              testID={TestIds.fields.addRow}
              onPress={openNew}
              role="button"
              accessibilityLabel={FS.list.add}
              className="min-h-12 flex-row items-center gap-2 rounded-xl bg-card px-4 active:bg-accent"
            >
              <Icon as={Plus} size={20} className="text-primary" />
              <Text className="text-primary">{FS.list.addRow.replace('+ ', '')}</Text>
            </Pressable>
          ) : null}
          <Text
            testID={TestIds.fields.limitNote}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {FS.list.footnote}
          </Text>
        </ScrollView>
      )}

      <EditFieldSheet
        target={editing}
        project={project}
        tasks={tasks}
        rules={rules}
        readOnly={readOnly}
        onClose={() => setEditing(null)}
        onDelete={(id) => {
          setEditing(null);
          runAfterSheetsClose(() => setDeleting(id));
        }}
        onAdded={(id) => {
          setHighlight(id);
          setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1500);
        }}
      />
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? (project.fieldDefs?.[menuFor]?.name ?? '') : ''}
        actions={
          menuFor
            ? [
                {
                  key: 'edit',
                  label: FS.list.edit,
                  testID: TestIds.fields.edit,
                  onPress: () => setEditing({ fieldId: menuFor }),
                },
                {
                  key: 'up',
                  label: FS.list.moveUp,
                  testID: TestIds.fields.moveUp,
                  disabled: menuIndex <= 0,
                  onPress: () => moveField(project, menuFor, menuIndex - 1),
                },
                {
                  key: 'down',
                  label: FS.list.moveDown,
                  testID: TestIds.fields.moveDown,
                  disabled: menuIndex < 0 || menuIndex >= fields.length - 1,
                  onPress: () => moveField(project, menuFor, menuIndex + 1),
                },
                {
                  key: 'delete',
                  label: FS.list.delete,
                  destructive: true,
                  testID: TestIds.fields.delete,
                  onPress: () => setDeleting(menuFor),
                },
              ]
            : []
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={fmt(FS.deleteField.title, { field: deletingDef?.name ?? '' })}
        description={[
          usage === 0
            ? FS.deleteField.unused
            : usage === 1
              ? FS.deleteField.bodyOne
              : fmt(FS.deleteField.body, { n: usage }),
          ruleCount === 1
            ? FS.deleteField.rulesOne
            : ruleCount > 1
              ? fmt(FS.deleteField.rules, { n: ruleCount })
              : null,
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={FS.deleteField.confirm}
        destructive
        confirmTestID={TestIds.fields.deleteConfirm}
        onConfirm={() => deleting && removeField(project, deleting)}
      />
    </View>
  );
}
