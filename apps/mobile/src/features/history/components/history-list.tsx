import { CloudUpload, Zap } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc } from '@/data/types';
import { useRules } from '@/features/rules/data/rules';
import { editRuleHref } from '@/features/rules/navigation';
import { useRouter } from '@/hooks/use-router';
import { fmt, useTimeStyle } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { historyStrings as H } from '../strings';

import type { HistoryGroup, HistoryRow } from '../domain/history-groups';
import type { SentenceAction } from '../domain/history-sentences';

/**
 * History entries (ux-spec T3/T8): avatar · sentence with the actor (and statuses) in bold ·
 * relative time. Long-press shows the absolute time (the other way round for who chose Date and
 * time in Settings, KD-98); entries with before/after (notes) expand on
 * tap. Consecutive entries by one person within 2 minutes share one avatar. Pending local changes
 * sit in a muted "Waiting to sync" group with no time.
 */
export function HistoryList({
  groups,
  onAction,
  project,
}: {
  groups: HistoryGroup[];
  /** M2: tap a comment entry (switch to Comments) or a relation entry (open that task). */
  onAction?: (action: SentenceAction) => void;
  /** M4 (12B.10): the Owner opens J21 from an entry made by a rule. */
  project?: Pick<ProjectDoc, 'id' | 'ownerId'> | null;
}) {
  const router = useRouter();
  const viewerId = useAuthStore((s) => s.pid);
  const isOwner = !!project && project.ownerId === viewerId;
  const hasAutomation = groups.some((g) => g.rows.some((r) => r.automation));
  const rules = useRules(isOwner && hasAutomation ? project.id : null);
  const ruleTarget = (ruleId: string | null): RuleTarget => {
    if (!isOwner || !project || !ruleId || rules.loading) return null;
    if (!rules.data.some((r) => r.id === ruleId)) return { deleted: true };
    return { open: () => router.push(editRuleHref(project.id, ruleId)) };
  };
  return (
    <View className="gap-2">
      {groups.map((group) => (
        <View key={group.key} testID={group.pending ? TestIds.history.waitingGroup : undefined}>
          {group.title ? (
            <View className="flex-row items-center gap-1.5 px-4 pb-1 pt-3">
              {group.pending ? (
                <Icon as={CloudUpload} size="sm" className="text-muted-foreground" />
              ) : null}
              <Text variant="section" role="heading">
                {group.title}
              </Text>
            </View>
          ) : null}
          <View className="overflow-hidden rounded-group bg-card py-1">
            {group.rows.map((row) => (
              <HistoryEntry
                key={row.key}
                row={row}
                onAction={onAction}
                rule={row.automation ? ruleTarget(row.automation.ruleId) : null}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

type RuleTarget = { open(): void } | { deleted: true } | null;

function HistoryEntry({
  row,
  onAction,
  rule,
}: {
  row: HistoryRow;
  onAction?: (action: SentenceAction) => void;
  rule?: RuleTarget;
}) {
  // Long-press: the way of showing the time that isn't chosen in Settings.
  const [showOther, setShowOther] = React.useState(false);
  const asDate = useTimeStyle() === 'date';
  const [expanded, setExpanded] = React.useState(false);
  const viewerId = useAuthStore((s) => s.pid);
  const ownName = useAuthStore((s) => s.profile?.displayName ?? null);
  const actor = row.parts[0]?.text ?? '';
  const avatarName = row.actorId && row.actorId === viewerId ? ownName : actor;
  const time = asDate
    ? showOther
      ? row.relative
      : row.dateTime
    : showOther
      ? row.absolute
      : row.relative;
  const action = row.action && onAction ? row.action : null;
  const openRule = rule && 'open' in rule ? rule.open : null;
  const baseLabel = row.pending
    ? fmt(H.pendingLabel, { text: row.text })
    : fmt(H.entryLabel, { text: row.text, time: row.absolute ?? row.relative ?? '' });
  // M4: "Automation, rule {name}, …. After Karan …. This rule was deleted."
  const label = row.automation
    ? [
        baseLabel,
        row.automation.cause ? `${row.automation.cause}.` : null,
        rule && 'deleted' in rule ? H.ruleDeleted : null,
      ]
        .filter(Boolean)
        .join(' ')
    : baseLabel;

  return (
    <Pressable
      testID={TestIds.history.entry(row.key)}
      onPress={
        row.detail
          ? () => setExpanded((v) => !v)
          : action
            ? () => onAction?.(action)
            : (openRule ?? undefined)
      }
      onLongPress={row.pending ? undefined : () => setShowOther((v) => !v)}
      className="min-h-12 flex-row gap-3 px-4 py-2 active:bg-accent"
      accessibilityRole={row.detail || action || openRule ? 'button' : 'text'}
      accessibilityState={row.detail ? { expanded } : undefined}
      accessibilityLabel={label}
    >
      <View className="w-8 items-center pt-0.5">
        {row.showAvatar ? (
          row.automation ? (
            <View
              testID={TestIds.automation.tile(row.eventId)}
              className="size-6 items-center justify-center rounded-control bg-primary-tint"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Icon as={Zap} size="sm" className="text-primary" />
            </View>
          ) : (
            <PersonAvatar name={avatarName} size="sm" />
          )
        ) : null}
      </View>
      <View className="flex-1 gap-0.5">
        <Text variant="footnote" className={cn(row.pending && 'text-muted-foreground')}>
          {row.parts.map((p, i) =>
            p.bold ? (
              <Text
                key={i}
                variant="footnote"
                className={cn('font-semibold', row.pending && 'text-muted-foreground')}
              >
                {p.text}
              </Text>
            ) : (
              <React.Fragment key={i}>{p.text}</React.Fragment>
            ),
          )}
          {time ? (
            <Text variant="footnote" className="text-muted-foreground">{` · ${time}`}</Text>
          ) : null}
        </Text>
        {row.automation?.cause ? (
          <Text
            testID={TestIds.automation.cause(row.eventId)}
            variant="footnote"
            className="text-muted-foreground"
          >
            {row.automation.cause}
          </Text>
        ) : null}
        {expanded && row.detail ? (
          <View testID={TestIds.history.detail} className="mt-1 gap-1 rounded-control bg-muted p-2">
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {H.beforeAfter.before}
            </Text>
            <Text variant="footnote">{row.detail.before || H.beforeAfter.empty}</Text>
            <Text variant="caption" className="mt-1 font-semibold text-muted-foreground">
              {H.beforeAfter.after}
            </Text>
            <Text variant="footnote">{row.detail.after || H.beforeAfter.empty}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
