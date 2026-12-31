import { Bell, Copy, FolderInput, Layers, Mail, MailOpen, Phone, Sun } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { PersonDirectory } from '@/features/members/hooks/use-person-directory';
import { useTimeAgo } from '@/i18n';
import { cn } from '@/lib/utils';

import { digestMetaLine } from '../domain/digest-line';
import {
  isUnread,
  itemMs,
  plainText,
  relativeTime,
  rowActors,
  rowExcerpt,
  rowLabel,
  rowSegments,
  spokenTime,
  systemIcon,
  type InboxDoc,
  type SentenceContext,
} from '../domain/inbox-view';
import { IS } from '../strings';

const TILES = {
  bell: Bell,
  sun: Sun,
  phone: Phone,
  move: FolderInput,
  copy: Copy,
  link: Layers,
} as const;

type InboxRowProps = {
  item: InboxDoc;
  nowMs: number;
  directory: PersonDirectory;
  formatTime(ms: number): string;
  /** Project name and colour for the meta line (projects I see, else the name in the row). */
  project: { name: string; color: string | null } | null;
  canOpenProject: boolean;
  onPress(item: InboxDoc): void;
  onToggleRead(item: InboxDoc): void;
  onLongPress(item: InboxDoc): void;
  onOpenProject(item: InboxDoc): void;
};

/**
 * I1 row (ux-spec 12.3): unread dot, actor avatar(s) or a system tile, the 16.3 sentence with
 * bold names and titles, the comment excerpt, and "project · time". Leading swipe toggles
 * Read / Unread; long-press opens the row menu. One accessibility element with actions.
 */
export const InboxRow = React.memo(function InboxRow({
  item,
  nowMs,
  directory,
  formatTime,
  project,
  canOpenProject,
  onPress,
  onToggleRead,
  onLongPress,
  onOpenProject,
}: InboxRowProps) {
  const swipe = React.useRef<SwipeableMethods>(null);
  const timeAgo = useTimeAgo();
  const unread = isUnread(item);
  const ctx: SentenceContext = { nameOf: directory.nameOf, formatTime };
  const segments = rowSegments(item, ctx);
  const excerpt = rowExcerpt(item, ctx);
  const ms = itemMs(item, nowMs);
  const digest = item.type === 'daily_summary';
  const projectName = digest ? null : (project?.name ?? item.meta.projectName ?? null);
  // M3 daily summary meta line: "Daily summary · 8:00" (12A.15).
  const timeText = digest ? digestMetaLine(item.meta.digestTime) : timeAgo(ms, nowMs, relativeTime);
  const actors = rowActors(item);
  const tile = systemIcon(item);
  const label = rowLabel({
    unread,
    sentence: plainText(segments),
    excerpt,
    projectName,
    spoken: timeAgo(ms, nowMs, spokenTime),
  });

  const a11yActions = canOpenProject
    ? [
        { name: 'toggleRead', label: unread ? IS.menu.markRead : IS.menu.markUnread },
        { name: 'openProject', label: IS.menu.openProject },
      ]
    : [{ name: 'toggleRead', label: unread ? IS.menu.markRead : IS.menu.markUnread }];

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={2}
      leftThreshold={64}
      overshootLeft={false}
      renderLeftActions={() => (
        <View className="w-24 items-center justify-center gap-1 bg-primary">
          <Icon as={unread ? MailOpen : Mail} size="lg" className="text-primary-foreground" />
          <Text variant="footnote" className="text-primary-foreground">
            {unread ? IS.swipe.read : IS.swipe.unread}
          </Text>
        </View>
      )}
      onSwipeableOpen={() => {
        onToggleRead(item);
        swipe.current?.close();
      }}
    >
      <Pressable
        testID={TestIds.inbox.row(item.groupKey)}
        onPress={() => onPress(item)}
        onLongPress={() => onLongPress(item)}
        android_ripple={{ borderless: false }}
        className="flex-row bg-background py-3 pr-4 active:bg-accent"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={a11yActions}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'toggleRead') onToggleRead(item);
          else if (e.nativeEvent.actionName === 'openProject') onOpenProject(item);
        }}
      >
        <View className="w-4 items-center pt-4">
          {unread ? (
            <View
              testID={TestIds.inbox.rowUnread(item.groupKey)}
              className="h-2 w-2 rounded-full bg-primary"
            />
          ) : null}
        </View>
        <View className="mr-3 h-10 w-10">
          {tile ? (
            <IconTile size="md" icon={TILES[tile]} />
          ) : actors.length > 1 ? (
            <View className="h-10 w-10">
              <View className="absolute left-0 top-0">
                <PersonAvatar
                  name={directory.get(actors[0] as string).name}
                  uri={directory.get(actors[0] as string).avatarUrl}
                  size="sm"
                />
              </View>
              <View className="absolute bottom-0 right-0 rounded-full border-2 border-background">
                <PersonAvatar
                  name={directory.get(actors[1] as string).name}
                  uri={directory.get(actors[1] as string).avatarUrl}
                  size="sm"
                />
              </View>
            </View>
          ) : actors[0] ? (
            <PersonAvatar
              name={directory.get(actors[0]).name}
              uri={directory.get(actors[0]).avatarUrl}
              dormant={directory.get(actors[0]).dormant}
              size="md"
            />
          ) : (
            <PersonAvatar name={IS.someone} size="md" />
          )}
        </View>
        <View className="flex-1 gap-0.5">
          <Text variant="subhead" className={cn(unread ? 'text-foreground' : undefined)}>
            {segments.map((s, i) => (
              <Text
                key={i}
                variant="subhead"
                className={cn(
                  unread
                    ? 'font-semibold text-foreground'
                    : s.bold
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground',
                )}
              >
                {s.text}
              </Text>
            ))}
          </Text>
          {/* The daily summary has a line for each kind: a long one never pushes the next out. */}
          {(digest ? (excerpt ?? '').split('\n') : [excerpt]).map((line) =>
            line ? (
              <Text
                key={line}
                variant="footnote"
                className="text-muted-foreground"
                numberOfLines={2}
              >
                {line}
              </Text>
            ) : null,
          )}
          <View className="flex-row items-center gap-1.5">
            {projectName ? (
              <>
                <View
                  className="h-2 w-2 rounded-full bg-muted-foreground"
                  style={project?.color ? { backgroundColor: project.color } : undefined}
                />
                <Text variant="footnote" className="shrink text-muted-foreground" numberOfLines={1}>
                  {projectName}
                </Text>
                <Text variant="footnote" className="text-muted-foreground">
                  ·
                </Text>
              </>
            ) : null}
            <Text variant="footnote" className="text-muted-foreground">
              {timeText}
            </Text>
          </View>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
});
