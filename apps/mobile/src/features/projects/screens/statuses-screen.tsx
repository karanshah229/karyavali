import { Stack, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { type Column } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { moveColumn, useBoardTasks, useProject } from '@/data';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import {
  DeleteStatusDialog,
  EditStatusSheet,
  type StatusEditorState,
} from '../components/status-editors';
import { PS } from '../strings';

/**
 * J6 Statuses: board-order list of names (D5: no type icon or label). Tap → J7; Move up / Move down
 * buttons reorder (always visible, so no hidden drag); "Add status" as the last row of the group;
 * the rule as a footnote.
 */
export function StatusesScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const pid = useAuthStore((s) => s.pid);
  const { data: project } = useProject(projectId);
  const { data: tasks } = useBoardTasks(projectId);
  const [editor, setEditor] = React.useState<StatusEditorState>(null);
  const [deleting, setDeleting] = React.useState<Column | null>(null);

  if (!project) return <View className="flex-1 bg-background" />;
  const editable = project.ownerId === pid && !project.archived;
  const columns = project.columns;

  return (
    <View testID={TestIds.statuses.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.statuses.title }} />
      <ScrollView contentContainerClassName="p-gutter pb-12">
        <ListSection footer={PS.statuses.rule} footerTestID={TestIds.statuses.rule}>
          {columns.map((c, i) => (
            <ListRow
              key={c.id}
              testID={TestIds.statuses.row(c.id)}
              title={c.name}
              onPress={editable ? () => setEditor({ mode: 'edit', column: c }) : undefined}
              accessory={
                editable ? (
                  <>
                    <MoveButton
                      testID={TestIds.statuses.moveUp(c.id)}
                      icon={ChevronUp}
                      label={fmt(PS.statuses.moveUp, { status: c.name })}
                      disabled={i === 0}
                      onPress={() => moveColumn(project, c.id, 'left')}
                    />
                    <MoveButton
                      testID={TestIds.statuses.moveDown(c.id)}
                      icon={ChevronDown}
                      label={fmt(PS.statuses.moveDown, { status: c.name })}
                      disabled={i === columns.length - 1}
                      onPress={() => moveColumn(project, c.id, 'right')}
                    />
                  </>
                ) : null
              }
            />
          ))}
          {editable ? (
            <ListRow
              testID={TestIds.statuses.add}
              icon={Plus}
              title={PS.statuses.add.replace('+ ', '')}
              primary
              onPress={() => setEditor({ mode: 'add' })}
            />
          ) : null}
        </ListSection>
      </ScrollView>
      <EditStatusSheet
        project={project}
        state={editor}
        onClose={() => setEditor(null)}
        onDelete={setDeleting}
      />
      <DeleteStatusDialog
        project={project}
        column={deleting}
        taskCount={deleting ? tasks.filter((t) => t.columnId === deleting.id).length : 0}
        onClose={() => setDeleting(null)}
      />
    </View>
  );
}

function MoveButton({
  testID,
  icon,
  label,
  disabled,
  onPress,
}: {
  testID: string;
  icon: typeof ChevronUp;
  label: string;
  disabled: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      className={cn('size-12 items-center justify-center', disabled && 'opacity-30')}
    >
      <Icon as={icon} size="md" className="text-muted-foreground" />
    </Pressable>
  );
}
