import {
  CalendarDays,
  CalendarX,
  CloudAlert,
  ListChecks,
  Layers,
  ListTree,
  Pin,
  Repeat,
} from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { attachmentThumbPath } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { SelectTick } from '@/features/bulk/components/select-tick';
import { AttachmentThumb } from '@/features/tasks/components/attachments/attachment-thumb';
import { BlockedBadge, Facepile, ProgressRing } from '@/features/tasks/components/collab-bits';
import { WaitingMeta } from '@/features/tasks/components/task-bits';
import { cn } from '@/lib/utils';

import { BS } from '../strings';
import { PendingChip, PriorityIcon, StatusIcon, TagPill } from './meta-icons';

import type { CardInfo } from '../domain/card';

/**
 * Meta row shared by cards and rows (ux-spec §9.1): pin · ID or Pending · priority · due ·
 * subtasks · checklist · tags (max 2, then +n) · Not saved. Wraps instead of truncating.
 * Hidden from screen readers: the parent element carries the composed label. `showStatus`: the
 * Status first, where the column is not the Status (My Tasks, KD-68). `leading`: before the rest,
 * the project in the Calendar of My Tasks.
 */
export function TaskMeta({
  info,
  showStatus,
  leading,
}: {
  info: CardInfo;
  showStatus?: boolean;
  leading?: React.ReactNode;
}) {
  if (info.linked) return <LinkedMeta info={info} leading={leading} />;
  return (
    <View
      className="flex-row flex-wrap items-center gap-x-2 gap-y-1"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {leading}
      {info.pinned ? (
        <Icon as={Pin} size="sm" scaleWithText className="text-muted-foreground" />
      ) : null}
      {showStatus ? (
        <View className="max-w-full flex-row items-center gap-1">
          <StatusIcon category={info.category} />
          <Text variant="footnote" className="shrink text-muted-foreground">
            {info.statusName}
          </Text>
        </View>
      ) : null}
      {info.shortId ? (
        <Text variant="footnote" className="text-muted-foreground">
          {info.shortId}
        </Text>
      ) : (
        <PendingChip />
      )}
      {info.priority ? <PriorityIcon priority={info.priority} /> : null}
      {info.due ? (
        <View className="flex-row items-center gap-1">
          <Icon
            as={info.due.overdue ? CalendarX : CalendarDays}
            size="sm"
            scaleWithText
            className={
              info.due.overdue
                ? 'text-destructive'
                : info.due.today
                  ? 'text-primary'
                  : 'text-muted-foreground'
            }
          />
          <Text
            variant="footnote"
            className={
              info.due.overdue
                ? 'text-destructive'
                : info.due.today
                  ? 'text-primary'
                  : 'text-muted-foreground'
            }
          >
            {info.due.label}
          </Text>
          {info.due.repeats ? (
            <View testID={TestIds.repeat.cardIcon} accessibilityLabel={info.due.repeats}>
              <Icon
                as={Repeat}
                size="sm"
                scaleWithText
                className="shrink-0 text-muted-foreground"
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {info.repeat ? (
        <View testID={TestIds.repeat.cardIcon} className="max-w-full flex-row items-center gap-1">
          <Icon as={Repeat} size="sm" scaleWithText className="shrink-0 text-muted-foreground" />
          <Text variant="footnote" className="shrink text-muted-foreground">
            {info.repeat}
          </Text>
        </View>
      ) : null}
      {info.subtasks ? (
        <View className="flex-row items-center gap-1">
          <Icon as={ListTree} size="sm" scaleWithText className="text-muted-foreground" />
          <Text variant="footnote" className="text-muted-foreground">
            {info.subtasks.done}/{info.subtasks.total}
          </Text>
        </View>
      ) : null}
      {info.checklist ? (
        <View className="flex-row items-center gap-1">
          <Icon as={ListChecks} size="sm" scaleWithText className="text-muted-foreground" />
          <Text variant="footnote" className="text-muted-foreground">
            {info.checklist.done}/{info.checklist.total}
          </Text>
        </View>
      ) : null}
      {info.tags.map((t) => (
        <TagPill key={t.id} name={t.name} color={t.color} />
      ))}
      {info.moreTags > 0 ? (
        <Text variant="footnote" className="text-muted-foreground">
          +{info.moreTags}
        </Text>
      ) : null}
      {info.waiting ? (
        <WaitingMeta words={info.waiting} testID={TestIds.approval.card(info.id)} />
      ) : null}
      {info.blocked ? (
        <BlockedBadge compact testID={TestIds.collabMeta.blockedBadge(info.id)} />
      ) : null}
      {info.progress ? (
        <View className="flex-row items-center gap-1">
          <ProgressRing
            arcs={Array.from({ length: info.progress.total }, (_, i) => ({
              done: i < info.progress!.done,
            }))}
            done={false}
            size={16}
          />
          <Text variant="footnote" className="text-muted-foreground">
            {info.progress.done}/{info.progress.total}
          </Text>
        </View>
      ) : null}
      {info.assignees.length > 0 ? (
        <View className="ml-auto">
          <Facepile
            testID={TestIds.collabMeta.facepile(info.id)}
            people={info.assignees.map((a) => ({
              ...a,
              label: a.name,
              isYou: false,
              phoneE164: null,
            }))}
          />
        </View>
      ) : null}
      {info.failed ? (
        <View className="flex-row items-center gap-1">
          <Icon as={CloudAlert} size="sm" scaleWithText className="text-destructive" />
          <Text variant="footnote" className="text-destructive">
            {BS.card.notSaved}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Linked task meta row (12A.6): layers icon + "{project} · {status}" · due date. */
function LinkedMeta({ info, leading }: { info: CardInfo; leading?: React.ReactNode }) {
  const linked = info.linked!;
  return (
    <View
      className="flex-row flex-wrap items-center gap-x-2 gap-y-1"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {leading}
      {info.pinned ? (
        <Icon as={Pin} size="sm" scaleWithText className="text-muted-foreground" />
      ) : null}
      <View testID={TestIds.linked.cardMeta(info.id)} className="flex-row items-center gap-1">
        <Icon as={Layers} size="sm" scaleWithText className="text-muted-foreground" />
        <Text variant="footnote" className="text-muted-foreground">
          {linked.meta}
        </Text>
      </View>
      {info.pending ? <PendingChip /> : null}
      {info.due && !linked.stopped ? (
        <View className="flex-row items-center gap-1">
          <Icon
            as={info.due.overdue ? CalendarX : CalendarDays}
            size="sm"
            scaleWithText
            className={info.due.overdue ? 'text-destructive' : 'text-muted-foreground'}
          />
          <Text
            variant="footnote"
            className={info.due.overdue ? 'text-destructive' : 'text-muted-foreground'}
          >
            {info.due.label}
          </Text>
        </View>
      ) : null}
      {info.failed ? (
        <View className="flex-row items-center gap-1">
          <Icon as={CloudAlert} size="sm" scaleWithText className="text-destructive" />
          <Text variant="footnote" className="text-destructive">
            {BS.card.notSaved}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

type TaskCardBodyProps = {
  info: CardInfo;
  /** Large text: up to 5 title lines instead of 3. */
  largeText?: boolean;
  lifted?: boolean;
  /** KD-48, while selecting: ticked or not, at the top right. Null: not selecting. */
  ticked?: boolean | null;
  /** The Status name in the meta row. */
  showStatus?: boolean;
  className?: string;
};

/**
 * Card surface (ux-spec §9.1): `--card`, radius 12, padding 12, 1 pt border in light mode only.
 * Title muted in a Done status (no strikethrough on the board).
 */
export function TaskCardBody({
  info,
  largeText,
  lifted,
  ticked = null,
  showStatus,
  className,
}: TaskCardBodyProps) {
  return (
    <View
      className={cn(
        'gap-2 rounded-control border border-border bg-card p-3 dark:border-transparent',
        lifted && 'border-input bg-card dark:bg-accent',
        ticked && 'border-primary bg-primary-tint dark:border-primary',
        info.linked?.stopped && 'opacity-60',
        className,
      )}
    >
      {/* Cover (12.4.5): 96 pt at the top; hidden at accessibility text sizes. */}
      {info.coverAttachmentId && !largeText ? (
        <AttachmentThumb
          path={attachmentThumbPath(info.projectId, info.id, info.coverAttachmentId)}
          radius={8}
          style={{ width: '100%', height: 96 }}
        />
      ) : null}
      <View className="flex-row items-start gap-2">
        <Text
          variant="callout"
          numberOfLines={largeText ? 5 : 3}
          className={cn('flex-1', info.category === 'done' && 'text-muted-foreground')}
        >
          {info.title}
        </Text>
        {ticked === null ? null : (
          <SelectTick ticked={ticked} testID={TestIds.bulk.tick(info.id)} />
        )}
      </View>
      <TaskMeta info={info} showStatus={showStatus} />
    </View>
  );
}
