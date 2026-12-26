import { CircleCheck, ExternalLink, Lock, Plus, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { ActionSheet } from '@/components/ui/action-sheet';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useOtherTask, useProjectCard, projectCardAsProject } from '@/data';
import type { RelationDoc } from '@/data/collab-mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { cn } from '@/lib/utils';

import { STATUS_META } from './meta';
import { DETAIL_GROUP, RowHairline } from './property-row';
import { SectionHeader } from './task-bits';
import { CS } from '../collab-strings';
import { relationGroups, type RelationGroupKey } from '../domain/relation-view';
import { columnOf, taskShortId } from '../domain/task-view';

import type { BlockerInfo } from '../domain/collab-text';

type Props = {
  task: TaskDoc;
  project: ProjectDoc | null;
  relations: readonly RelationDoc[];
  canEdit: boolean;
  /** Highlight these rows for a moment (Blocked badge tap, a just-added relation). */
  highlight: { group?: RelationGroupKey; relationId?: string; at: number } | null;
  onOpen(target: Pick<TaskDoc, 'projectId' | 'id'>): void;
  onRemove(relationId: string): void;
  onAdd(): void;
  /** Each row reports what it knows about its task (T13 blocker names). */
  onResolve(taskId: string, info: BlockerInfo | null, done: boolean): void;
  onLayout?(y: number): void;
};

const HIGHLIGHT_MS = 1000;

/**
 * T3 Relations (ux-spec 12.4.4): groups Blocked by · Blocks · Relates to, done tasks muted and
 * last, hidden tasks as "A task you can't see", deleted tasks not at all (KD-85). Long-press a row: Open, Remove relation (asks
 * first, D15; History records it). "+ Add relation" for Owner and Members.
 */
export function RelationsSection({
  task,
  project,
  relations,
  canEdit,
  highlight,
  onOpen,
  onRemove,
  onAdd,
  onResolve,
  onLayout,
}: Props) {
  const [doneById, setDoneById] = React.useState<Record<string, boolean>>({});
  // The server switches these relations off too; this is for the time until then, and offline.
  const [deletedById, setDeletedById] = React.useState<Record<string, boolean>>({});
  const [menu, setMenu] = React.useState<RelationDoc | null>(null);
  const { confirm, element: confirmElement } = useConfirm();
  const askRemove = (relationId: string) =>
    confirm({
      title: CS.relations.removeTitle,
      description: CS.relations.removeBody,
      confirmLabel: CS.relations.remove,
      confirmTestID: TestIds.taskCollab.relationRemoveConfirm,
      onConfirm: () => onRemove(relationId),
    });
  // A highlight lasts HIGHLIGHT_MS, then this records it as expired.
  const [expiredAt, setExpiredAt] = React.useState(0);
  React.useEffect(() => {
    if (!highlight) return;
    const t = setTimeout(() => setExpiredAt(highlight.at), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [highlight]);
  const active = !!highlight && expiredAt !== highlight.at;

  const groups = relationGroups(relations, (r) => doneById[r.id] === true);
  if (groups.length === 0) return null;
  // Rows of deleted tasks stay mounted, showing nothing: a restored task is there again at once.
  const isShown = (r: RelationDoc) => deletedById[r.id] !== true;
  const nothing = !groups.some((g) => g.items.some(isShown));

  const report = (r: RelationDoc, info: BlockerInfo | null, done: boolean, deleted: boolean) => {
    if ((deletedById[r.id] ?? false) !== deleted)
      setDeletedById((s) => ({ ...s, [r.id]: deleted }));
    if (doneById[r.id] !== done) setDoneById((s) => ({ ...s, [r.id]: done }));
    onResolve(r.otherTaskId, info, done);
  };

  return (
    <View
      className={nothing ? 'hidden' : undefined}
      onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}
    >
      <SectionHeader testID={TestIds.taskCollab.relationsHeader} text={CS.relations.header} />
      <View className={DETAIL_GROUP}>
        {groups.map((g) => (
          <View key={g.type} className={g.items.some(isShown) ? undefined : 'hidden'}>
            <Text
              testID={
                g.type === 'clones'
                  ? TestIds.copy.relationsGroup('clones')
                  : g.type === 'cloned_by'
                    ? TestIds.copy.relationsGroup('cloned-by')
                    : undefined
              }
              variant="footnote"
              className="px-4 pb-1 pt-3 text-muted-foreground"
              role="heading"
            >
              {CS.relations.groups[g.type]}
            </Text>
            {g.items.map((r) => (
              <RelationRow
                key={r.id}
                // Hairlines between the rows of one kind; the next kind's heading separates kinds.
                last={r === g.items.findLast(isShown)}
                relation={r}
                task={task}
                project={project}
                canEdit={canEdit}
                highlighted={
                  active &&
                  !!highlight &&
                  (highlight.relationId === r.id || highlight.group === g.type)
                }
                onOpen={onOpen}
                onMenu={() => setMenu(r)}
                onRemove={() => askRemove(r.id)}
                onResolve={(info, done, deleted) => report(r, info, done, deleted)}
              />
            ))}
          </View>
        ))}
        {canEdit ? (
          <Pressable
            testID={TestIds.taskCollab.addRelation}
            onPress={onAdd}
            className="min-h-12 flex-row items-center gap-3 px-gutter active:bg-accent"
            accessibilityRole="button"
            accessibilityLabel={CS.relations.addLabel}
          >
            <Icon as={Plus} size="md" scaleWithText className="text-primary" />
            <Text className="text-primary">{CS.relations.addLabel}</Text>
            <RowHairline top />
          </Pressable>
        ) : null}
      </View>
      <ActionSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        testID={TestIds.taskCollab.relationMenu}
        actions={
          menu
            ? [
                {
                  key: 'open',
                  label: CS.relations.open,
                  icon: ExternalLink,
                  onPress: () => onOpen({ projectId: menu.otherProjectId, id: menu.otherTaskId }),
                },
                ...(canEdit
                  ? [
                      {
                        key: 'remove',
                        label: CS.relations.removeRelation,
                        icon: Trash2,
                        destructive: true,
                        testID: TestIds.taskCollab.relationRemove(menu.id),
                        onPress: () => askRemove(menu.id),
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
      {confirmElement}
    </View>
  );
}

function RelationRow({
  relation,
  task,
  project,
  canEdit,
  last,
  highlighted,
  onOpen,
  onMenu,
  onRemove,
  onResolve,
}: {
  relation: RelationDoc;
  task: TaskDoc;
  project: ProjectDoc | null;
  canEdit: boolean;
  last: boolean;
  highlighted: boolean;
  onOpen: Props['onOpen'];
  onMenu(): void;
  onRemove(): void;
  onResolve(info: BlockerInfo | null, done: boolean, deleted: boolean): void;
}) {
  const sameProject = relation.otherProjectId === task.projectId;
  const other = useOtherTask(relation.otherProjectId, relation.otherTaskId);
  const card = useProjectCard(sameProject ? null : relation.otherProjectId);
  const otherProject = sameProject ? project : card.data ? projectCardAsProject(card.data) : null;
  const deleted = other.data?.deletedAt != null;
  const t = deleted ? null : other.data;
  const shortId = t ? taskShortId(t, otherProject) : null;
  const column = t ? columnOf(otherProject, t.columnId) : null;
  const done = t?.statusCategory === 'done';

  const info = t ? { title: t.title, shortId, statusName: column?.name ?? null } : null;
  const infoKey = info
    ? `${info.title}|${info.shortId}|${info.statusName}|${done}`
    : deleted
      ? 'deleted'
      : 'hidden';
  const resolve = React.useEffectEvent(() => onResolve(info, done, deleted));
  React.useEffect(() => {
    if (!other.loading) resolve();
  }, [infoKey, other.loading]);

  const removeActions = canEdit ? [{ name: 'remove', label: CS.relations.removeRelation }] : [];
  const rowActions = [{ name: 'activate', label: CS.relations.open }, ...removeActions];

  const base = cn(
    'min-h-12 flex-row items-center gap-3 px-gutter py-2',
    highlighted && 'bg-primary-tint',
  );

  const hairline = last ? null : <RowHairline />;
  if (deleted) return null;
  if (!t) {
    if (other.loading) return <View className={base}>{hairline}</View>;
    return (
      <View
        testID={TestIds.taskCollab.relationHidden(relation.id)}
        className={cn(base, 'opacity-60')}
        accessible
        accessibilityLabel={CS.relations.hiddenLabel}
        accessibilityActions={removeActions}
        onAccessibilityAction={onRemove}
      >
        <Icon as={Lock} size="md" scaleWithText className="text-muted-foreground" />
        <View className="flex-1">
          <Text className="text-muted-foreground">{CS.relations.hidden}</Text>
          {!sameProject ? (
            <Text variant="footnote" className="text-muted-foreground">
              {CS.relations.otherProject}
            </Text>
          ) : null}
        </View>
        {hairline}
      </View>
    );
  }

  const meta = STATUS_META[t.statusCategory];
  return (
    <Pressable
      testID={TestIds.taskCollab.relation(relation.id)}
      onPress={() => onOpen(t)}
      onLongPress={onMenu}
      className={cn(base, 'active:bg-accent')}
      accessibilityRole="button"
      accessibilityLabel={[
        t.title,
        shortId,
        column?.name ?? meta.label,
        sameProject ? null : otherProject?.name,
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityActions={rowActions}
      onAccessibilityAction={(e) =>
        e.nativeEvent.actionName === 'remove' ? onRemove() : onOpen(t)
      }
    >
      <Icon
        as={done ? CircleCheck : meta.icon}
        size="md"
        scaleWithText
        className={done ? 'text-muted-foreground' : meta.fg}
      />
      <Text className={cn('flex-1', done && 'text-muted-foreground')} numberOfLines={1}>
        {t.title}
      </Text>
      {!sameProject && otherProject ? (
        <Text variant="footnote" className="text-muted-foreground" numberOfLines={1}>
          {otherProject.name}
        </Text>
      ) : null}
      {shortId ? (
        <Text
          variant="footnote"
          className="text-muted-foreground"
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {shortId}
        </Text>
      ) : null}
      {hairline}
    </Pressable>
  );
}
