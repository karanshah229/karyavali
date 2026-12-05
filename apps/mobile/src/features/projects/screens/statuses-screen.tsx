import { Stack, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { type Column } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { moveColumn, useBoardTasks, useProject } from '@/data';
import { StatusIcon } from '@/features/board/components/meta-icons';
import { BS } from '@/features/board/strings';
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
 * J6 Statuses: board-order list (type icon, name, type label). Tap → J7; Move up / Move down
 * buttons reorder (always visible, so no hidden drag); "+ Add status"; the rule as a footnote.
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
      <ScrollView contentContainerClassName="gap-3 p-4 pb-12">
        <View className="overflow-hidden rounded-xl">
          {columns.map((c, i) => (
            <View
              key={c.id}
              className={cn(
                'min-h-14 flex-row items-center bg-card',
                i < columns.length - 1 && 'border-b border-border',
              )}
            >
              <Pressable
                testID={TestIds.statuses.row(c.id)}
                disabled={!editable}
                onPress={() => setEditor({ mode: 'edit', column: c })}
                role="button"
                accessibilityLabel={`${c.name}, ${BS.status[c.category]}`}
                className="min-h-14 flex-1 flex-row items-center gap-3 px-4 active:bg-accent"
              >
                <StatusIcon category={c.category} size={20} />
                {/* Name and type share one wrapping line: at large text the type moves under the
                    name instead of squeezing it to a sliver that breaks mid-word ("Doin / g"). */}
                <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3">
                  <Text>{c.name}</Text>
                  <Text variant="muted">{BS.status[c.category]}</Text>
                </View>
              </Pressable>
              {editable ? (
                <>
                  <Pressable
                    testID={TestIds.statuses.moveUp(c.id)}
                    disabled={i === 0}
                    onPress={() => moveColumn(project, c.id, 'left')}
                    role="button"
                    accessibilityLabel={fmt(PS.statuses.moveUp, { status: c.name })}
                    accessibilityState={{ disabled: i === 0 }}
                    className={cn('size-12 items-center justify-center', i === 0 && 'opacity-30')}
                  >
                    <Icon as={ChevronUp} size={20} className="text-muted-foreground" />
                  </Pressable>
                  <Pressable
                    testID={TestIds.statuses.moveDown(c.id)}
                    disabled={i === columns.length - 1}
                    onPress={() => moveColumn(project, c.id, 'right')}
                    role="button"
                    accessibilityLabel={fmt(PS.statuses.moveDown, { status: c.name })}
                    accessibilityState={{ disabled: i === columns.length - 1 }}
                    className={cn(
                      'size-12 items-center justify-center',
                      i === columns.length - 1 && 'opacity-30',
                    )}
                  >
                    <Icon as={ChevronDown} size={20} className="text-muted-foreground" />
                  </Pressable>
                </>
              ) : null}
            </View>
          ))}
        </View>
        {editable ? (
          <Pressable
            testID={TestIds.statuses.add}
            onPress={() => setEditor({ mode: 'add' })}
            role="button"
            accessibilityLabel={PS.statuses.add.replace('+ ', '')}
            className="min-h-12 flex-row items-center gap-2 rounded-xl bg-card px-4 active:bg-accent"
          >
            <Icon as={Plus} size={20} scaleWithText className="text-primary" />
            <Text className="flex-1 text-primary">{PS.statuses.add.replace('+ ', '')}</Text>
          </Pressable>
        ) : null}
        <Text
          testID={TestIds.statuses.rule}
          variant="footnote"
          className="px-4 text-muted-foreground"
        >
          {PS.statuses.rule}
        </Text>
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
