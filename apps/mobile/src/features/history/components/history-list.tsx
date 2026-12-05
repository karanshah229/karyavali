import { CloudUpload } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { historyStrings as H } from '../strings';

import type { HistoryGroup, HistoryRow } from '../domain/history-groups';
import type { SentenceAction } from '../domain/history-sentences';

/**
 * History entries (ux-spec T3/T8): avatar · sentence with the actor (and statuses) in bold ·
 * relative time. Long-press shows the absolute time; entries with before/after (notes) expand on
 * tap. Consecutive entries by one person within 2 minutes share one avatar. Pending local changes
 * sit in a muted "Waiting to sync" group with no time.
 */
export function HistoryList({
  groups,
  onAction,
}: {
  groups: HistoryGroup[];
  /** M2: tap a comment entry (switch to Comments) or a relation entry (open that task). */
  onAction?: (action: SentenceAction) => void;
}) {
  return (
    <View className="gap-2">
      {groups.map((group) => (
        <View key={group.key} testID={group.pending ? TestIds.history.waitingGroup : undefined}>
          {group.title ? (
            <View className="flex-row items-center gap-1.5 px-4 pb-1 pt-3">
              {group.pending ? (
                <Icon as={CloudUpload} size={14} className="text-muted-foreground" />
              ) : null}
              <Text variant="section" role="heading">
                {group.title}
              </Text>
            </View>
          ) : null}
          <View className="overflow-hidden rounded-lg bg-card py-1">
            {group.rows.map((row) => (
              <HistoryEntry key={row.key} row={row} onAction={onAction} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function HistoryEntry({
  row,
  onAction,
}: {
  row: HistoryRow;
  onAction?: (action: SentenceAction) => void;
}) {
  const [showAbsolute, setShowAbsolute] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const viewerId = useAuthStore((s) => s.pid);
  const ownName = useAuthStore((s) => s.profile?.displayName ?? null);
  const actor = row.parts[0]?.text ?? '';
  const avatarName = row.actorId && row.actorId === viewerId ? ownName : actor;
  const time = showAbsolute ? row.absolute : row.relative;
  const action = row.action && onAction ? row.action : null;
  const label = row.pending
    ? fmt(H.pendingLabel, { text: row.text })
    : fmt(H.entryLabel, { text: row.text, time: row.absolute ?? row.relative ?? '' });

  return (
    <Pressable
      testID={TestIds.history.entry(row.key)}
      onPress={
        row.detail ? () => setExpanded((v) => !v) : action ? () => onAction?.(action) : undefined
      }
      onLongPress={row.pending ? undefined : () => setShowAbsolute((v) => !v)}
      className="min-h-12 flex-row gap-3 px-4 py-2 active:bg-accent"
      accessibilityRole={row.detail || action ? 'button' : 'text'}
      accessibilityState={row.detail ? { expanded } : undefined}
      accessibilityLabel={label}
    >
      <View className="w-8 items-center pt-0.5">
        {row.showAvatar ? <PersonAvatar name={avatarName} size="sm" /> : null}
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
        {expanded && row.detail ? (
          <View testID={TestIds.history.detail} className="mt-1 gap-1 rounded-md bg-muted p-2">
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
