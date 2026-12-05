import * as Haptics from 'expo-haptics';
import { Search } from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { millis, useVisibleCorpus } from '@/data';
import type { RelationDoc } from '@/data/collab-mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { buildSearchIndex, searchIndex } from '@/features/search/domain/search-index';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { STATUS_META } from './meta';
import { CS } from '../collab-strings';
import { relationUnavailable, type UserRelationType } from '../domain/relation-view';
import { taskShortId } from '../domain/task-view';
import { useRecentTasks } from '../stores/recent-tasks';

export type AddRelationHandle = { present(): void };

type Props = {
  ref?: React.Ref<AddRelationHandle>;
  task: TaskDoc;
  relations: readonly RelationDoc[];
  onPick(type: UserRelationType, other: TaskDoc): void;
};

const TYPES: UserRelationType[] = ['blocked_by', 'blocks', 'relates_to'];
const RECENT_SHOWN = 5;
const PROJECT_SHOWN = 30;

/**
 * T12 Add relation (ux-spec 12.7): type (Blocked by default), on-device search over tasks you
 * can see, RECENT and IN THIS PROJECT before typing. Unavailable rows are dimmed with the reason.
 * Tap adds and closes.
 */
export function AddRelationSheet({ ref, task, relations, onPick }: Props) {
  const sheet = React.useRef<SheetRef>(null);
  const [session, setSession] = React.useState(0);
  React.useImperativeHandle(ref, () => ({
    present: () => {
      setSession((s) => s + 1);
      sheet.current?.present();
    },
  }));
  return (
    <Sheet ref={sheet} accessibilityLabel={CS.addRelation.title} maxHeight={0.95}>
      {session > 0 ? (
        <Body
          key={session}
          task={task}
          relations={relations}
          onCancel={() => sheet.current?.dismiss()}
          onPick={(type, other) => {
            void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light);
            sheet.current?.dismiss();
            onPick(type, other);
          }}
        />
      ) : null}
    </Sheet>
  );
}

type Row =
  | { kind: 'header'; key: string; title: string; section: string }
  | { kind: 'task'; key: string; task: TaskDoc };

function Body({
  task,
  relations,
  onCancel,
  onPick,
}: {
  task: TaskDoc;
  relations: readonly RelationDoc[];
  onCancel(): void;
  onPick(type: UserRelationType, other: TaskDoc): void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const corpus = useVisibleCorpus();
  const recent = useRecentTasks((s) => s.recent);
  const [type, setType] = React.useState<UserRelationType>('blocked_by');
  const [query, setQuery] = React.useState('');

  const projectsById = React.useMemo(
    () => new Map(corpus.projects.map((p) => [p.id, p])),
    [corpus.projects],
  );
  const live = React.useMemo(
    () => corpus.tasks.filter((t) => !t.deletedAt && !t.archived),
    [corpus.tasks],
  );
  const index = React.useMemo(
    () => buildSearchIndex(corpus.projects, live),
    [corpus.projects, live],
  );

  const rows = React.useMemo<Row[]>(() => {
    const q = query.trim();
    if (q) {
      const res = searchIndex(index, q, 'all');
      const list = [...(res.jump ? [res.jump.task] : []), ...res.tasks.map((r) => r.task)];
      return list.length
        ? [
            { kind: 'header', key: 'h:results', title: CS.addRelation.results, section: 'results' },
            ...list.map<Row>((t) => ({ kind: 'task', key: `r:${t.projectId}/${t.id}`, task: t })),
          ]
        : [];
    }
    const out: Row[] = [];
    const byKey = new Map(live.map((t) => [`${t.projectId}/${t.id}`, t]));
    const recentTasks = recent
      .filter((r) => !(r.projectId === task.projectId && r.taskId === task.id))
      .map((r) => byKey.get(`${r.projectId}/${r.taskId}`))
      .filter((t): t is TaskDoc => !!t)
      .slice(0, RECENT_SHOWN);
    if (recentTasks.length) {
      out.push({
        kind: 'header',
        key: 'h:recent',
        title: CS.addRelation.recent,
        section: 'recent',
      });
      for (const t of recentTasks)
        out.push({ kind: 'task', key: `rc:${t.projectId}/${t.id}`, task: t });
    }
    const inProject = live
      .filter(
        (t) => t.projectId === task.projectId && t.statusCategory !== 'done' && t.id !== task.id,
      )
      .sort((a, b) => (millis(b.updatedAt) ?? 0) - (millis(a.updatedAt) ?? 0))
      .slice(0, PROJECT_SHOWN);
    if (inProject.length) {
      out.push({
        kind: 'header',
        key: 'h:project',
        title: CS.addRelation.inProject,
        section: 'project',
      });
      for (const t of inProject)
        out.push({ kind: 'task', key: `p:${t.projectId}/${t.id}`, task: t });
    }
    return out;
  }, [query, index, live, recent, task]);

  return (
    <View
      testID={TestIds.addRelation.sheet}
      // The Sheet sizes to its content (capped by maxHeight): flex-1 here has no height to fill
      // and collapses the body so only Cancel peeks out. Shrink instead, like the people picker.
      style={{ flexShrink: 1, paddingBottom: insets.bottom }}
    >
      <View className="flex-row items-center justify-between px-2">
        <Pressable
          testID={TestIds.addRelation.cancel}
          onPress={onCancel}
          className="min-h-12 justify-center px-3"
          accessibilityRole="button"
        >
          <Text className="text-primary">{CS.addRelation.cancel}</Text>
        </Pressable>
        <Text variant="headline" role="heading">
          {CS.addRelation.title}
        </Text>
        <View className="w-20" />
      </View>
      <View className="gap-2 px-4 pb-2">
        <SegmentedControl
          accessibilityLabel={CS.addRelation.typeLabel}
          value={type}
          onChange={setType}
          options={TYPES.map((t) => ({
            value: t,
            label: CS.addRelation.types[t],
            testID: TestIds.addRelation.type(t),
          }))}
        />
        <Text variant="footnote" className="text-muted-foreground">
          {CS.addRelation.help[type]}
        </Text>
        <View className="min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-card px-3">
          <Icon as={Search} size={18} className="text-muted-foreground" />
          <TextInput
            testID={TestIds.addRelation.search}
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder={CS.addRelation.search}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={CS.addRelation.search}
            autoCorrect={false}
            autoCapitalize="none"
            className="min-h-12 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
        </View>
      </View>
      {query.trim() && rows.length === 0 ? (
        <Text
          testID={TestIds.addRelation.empty}
          className="px-4 py-6 text-center text-muted-foreground"
        >
          {fmt(CS.addRelation.empty, { q: query.trim() })}
        </Text>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <Text
                testID={TestIds.addRelation.section(item.section)}
                variant="section"
                role="heading"
                className="px-4 pb-1 pt-3"
              >
                {item.title}
              </Text>
            ) : (
              <CandidateRow
                candidate={item.task}
                task={task}
                type={type}
                relations={relations}
                project={projectsById.get(item.task.projectId) ?? null}
                onPick={() => onPick(type, item.task)}
              />
            )
          }
        />
      )}
    </View>
  );
}

function CandidateRow({
  candidate,
  task,
  type,
  relations,
  project,
  onPick,
}: {
  candidate: TaskDoc;
  task: TaskDoc;
  type: UserRelationType;
  relations: readonly RelationDoc[];
  project: ProjectDoc | null;
  onPick(): void;
}) {
  const unavailable = relationUnavailable(task, candidate, type, relations);
  const shortId = taskShortId(candidate, project);
  const reason = !unavailable
    ? null
    : unavailable.reason === 'self'
      ? CS.addRelation.thisTask
      : unavailable.reason === 'related'
        ? CS.addRelation.alreadyRelated
        : fmt(CS.addRelation.loop, { id: shortId ?? candidate.title });
  const meta = STATUS_META[candidate.statusCategory];
  const otherProject = candidate.projectId !== task.projectId;
  return (
    <Pressable
      testID={TestIds.addRelation.row(candidate.id)}
      onPress={onPick}
      disabled={!!unavailable}
      className={cn(
        'min-h-12 flex-row items-center gap-3 border-b border-border bg-card px-4 py-2 active:bg-accent',
        unavailable && 'opacity-50',
      )}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!unavailable }}
      accessibilityLabel={[candidate.title, shortId, otherProject ? project?.name : null, reason]
        .filter(Boolean)
        .join('. ')}
    >
      <Icon as={meta.icon} size={18} scaleWithText className={meta.fg} />
      <View className="flex-1">
        <Text numberOfLines={2}>{candidate.title}</Text>
        <View className="flex-row flex-wrap gap-x-2">
          {shortId ? (
            <Text variant="footnote" className="text-muted-foreground">
              {shortId}
            </Text>
          ) : null}
          {otherProject && project ? (
            <Text variant="footnote" className="text-muted-foreground">
              {project.name}
            </Text>
          ) : null}
          {reason ? (
            <Text variant="footnote" className="text-muted-foreground">
              {reason}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
