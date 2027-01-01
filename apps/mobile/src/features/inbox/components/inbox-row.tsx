import {
  ArrowRight,
  AtSign,
  Bell,
  Check,
  Clock,
  FileDown,
  FolderInput,
  Layers,
  Mail,
  MailOpen,
  MessageSquare,
  Phone,
  Reply,
  Sun,
  Undo2,
  UserRound,
  UserRoundPlus,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { STACK_AT } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { PersonDirectory } from '@/features/members/hooks/use-person-directory';
import { useLayout } from '@/hooks/use-layout';
import { useTimeAgo } from '@/i18n';
import { holdInputProps } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import { digestMetaLine } from '../domain/digest-line';
import {
  clipNames,
  isUnread,
  itemMs,
  plainText,
  relativeTime,
  rowExcerpt,
  rowLabel,
  rowPicture,
  rowSegments,
  spokenTime,
  type InboxDoc,
  type KindIcon,
  type SentenceContext,
} from '../domain/inbox-view';
import { IS } from '../strings';

const KINDS: Record<KindIcon, LucideIcon> = {
  approval: Clock,
  bell: Bell,
  mention: AtSign,
  reply: Reply,
  assigned: UserRoundPlus,
  person: UserRound,
  undo: Undo2,
  rule: Zap,
  file: FileDown,
  phone: Phone,
  comment: MessageSquare,
  move: ArrowRight,
  check: Check,
  folder: FolderInput,
  linked: Layers,
  sun: Sun,
};

/** Where the text starts, from the group's left edge: 16 + the 40 avatar + 12. */
export const INBOX_ROW_TEXT_INSET = 68;

type InboxRowProps = {
  item: InboxDoc;
  nowMs: number;
  directory: PersonDirectory;
  formatTime(ms: number): string;
  /** The project's name now (projects I see); else the name stored in the row is shown. */
  projectName: string | null;
  canOpenProject: boolean;
  /** A daily summary that is not the newest: one grey line (KD-104). */
  compact?: boolean;
  onPress(item: InboxDoc): void;
  onToggleRead(item: InboxDoc): void;
  onMenu(item: InboxDoc): void;
  onOpenProject(item: InboxDoc): void;
};

/**
 * I1 row (ux-spec 12.3), in a `GroupItem`: the person with a small icon for what happened, or an
 * icon tile; the 16.3 sentence, the excerpt and the project; time and unread dot at the end. Wide
 * windows give project and time a column of their own; at large text the time joins the project.
 * Leading swipe toggles Read / Unread; holding or a right-click opens the row menu. One
 * accessibility element with actions.
 */
export const InboxRow = React.memo(function InboxRow({
  item,
  nowMs,
  directory,
  formatTime,
  projectName: liveName,
  canOpenProject,
  compact = false,
  onPress,
  onToggleRead,
  onMenu,
  onOpenProject,
}: InboxRowProps) {
  const swipe = React.useRef<SwipeableMethods>(null);
  const timeAgo = useTimeAgo();
  const large = useWindowDimensions().fontScale >= STACK_AT;
  const columns = useLayout().wide && !large;
  const unread = isUnread(item);
  const ctx: SentenceContext = { nameOf: directory.nameOf, formatTime };
  const segments = rowSegments(item, ctx);
  const excerpt = compact ? null : rowExcerpt(item, ctx);
  const ms = itemMs(item, nowMs);
  const digest = item.type === 'daily_summary';
  const projectName = digest ? null : (liveName ?? item.meta.projectName ?? null);
  const time = timeAgo(ms, nowMs, relativeTime);
  // M3 daily summary: "Daily summary · 8:00" in the project's place (12A.15).
  const place = compact ? null : digest ? digestMetaLine(item.meta.digestTime) : projectName;
  const below = large ? [time, place].filter(Boolean).join(' · ') : columns ? null : place;
  const label = rowLabel({
    unread,
    sentence: plainText(segments),
    excerpt,
    projectName,
    spoken: timeAgo(ms, nowMs, spokenTime),
  });
  const openMenu = () => onMenu(item);
  const a11yActions = [
    { name: 'toggleRead', label: unread ? IS.menu.markRead : IS.menu.markUnread },
    ...(canOpenProject ? [{ name: 'openProject', label: IS.menu.openProject }] : []),
  ];

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={2}
      leftThreshold={64}
      overshootLeft={false}
      renderLeftActions={(progress) => (
        <SwipeAction progress={progress} unread={unread} compact={compact} />
      )}
      onSwipeableOpen={() => {
        onToggleRead(item);
        swipe.current?.close();
      }}
    >
      <Pressable
        testID={TestIds.inbox.row(item.groupKey)}
        onPress={() => onPress(item)}
        {...holdInputProps({ onSelect: openMenu, onMenu: openMenu })}
        android_ripple={{ borderless: false }}
        className={cn(
          'min-h-12 flex-row gap-3 bg-card px-gutter py-3 active:bg-accent',
          (columns || compact) && 'items-center',
        )}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={a11yActions}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'toggleRead') onToggleRead(item);
          else if (e.nativeEvent.actionName === 'openProject') onOpenProject(item);
        }}
      >
        {compact ? (
          <View className="w-10 items-center">
            <Icon as={Sun} size="md" className="text-muted-foreground" />
          </View>
        ) : (
          <Picture item={item} directory={directory} />
        )}
        <View className="flex-1 gap-0.5">
          {compact ? (
            <Text variant="muted" numberOfLines={large ? undefined : 1}>
              {plainText(segments)}
            </Text>
          ) : (
            <Text>
              {clipNames(segments).map((s, i) => (
                <Text
                  key={i}
                  className={cn(
                    unread && s.bold && 'font-semibold',
                    !unread && !s.bold && 'text-muted-foreground',
                  )}
                >
                  {s.text}
                </Text>
              ))}
            </Text>
          )}
          {/* The daily summary has a line for each kind: a long one never pushes the next out. */}
          {(digest ? (excerpt ?? '').split('\n') : [excerpt]).map((line) =>
            line ? (
              <Text
                key={line}
                variant="footnote"
                className="text-muted-foreground"
                numberOfLines={columns ? 1 : 2}
              >
                {line}
              </Text>
            ) : null,
          )}
          {below ? (
            <Text
              variant="footnote"
              className="text-muted-foreground"
              numberOfLines={large ? 2 : 1}
            >
              {below}
            </Text>
          ) : null}
        </View>
        {columns ? (
          <View className="w-44">
            <Text variant="footnote" className="text-muted-foreground" numberOfLines={1}>
              {projectName}
            </Text>
          </View>
        ) : null}
        <View
          className={cn(
            'min-h-6 flex-row items-center justify-end gap-2',
            columns && 'w-32',
            // Beside the first line of the sentence.
            !columns && !compact && 'self-start',
          )}
        >
          {large ? null : (
            <Text variant="footnote" className="text-muted-foreground">
              {time}
            </Text>
          )}
          {/* The dot's place is kept, so the times line up. */}
          <View className="size-2">
            {unread ? (
              <View
                testID={TestIds.inbox.rowUnread(item.groupKey)}
                className="size-2 rounded-full bg-primary"
              />
            ) : null}
          </View>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
});

/** Seen only while the row moves: at rest its blue would show at the round corners of the group. */
function SwipeAction({
  progress,
  unread,
  compact,
}: {
  progress: SharedValue<number>;
  unread: boolean;
  compact: boolean;
}) {
  const style = useAnimatedStyle(() => ({ opacity: progress.get() > 0 ? 1 : 0 }));
  return (
    <Animated.View style={style}>
      <View className="w-24 flex-1 items-center justify-center gap-1 bg-primary">
        <Icon as={unread ? MailOpen : Mail} size="lg" className="text-primary-foreground" />
        {compact ? null : (
          <Text variant="footnote" className="text-primary-foreground">
            {unread ? IS.swipe.read : IS.swipe.unread}
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

/** The person and, in the corner, what they did; or a tile when no person did it. */
function Picture({ item, directory }: { item: InboxDoc; directory: PersonDirectory }) {
  const { actorId, icon } = rowPicture(item);
  if (!actorId) return <IconTile size="md" icon={KINDS[icon]} />;
  const person = directory.get(actorId);
  return (
    <View className="size-10">
      <PersonAvatar name={person.name} uri={person.avatarUrl} dormant={person.dormant} size="md" />
      <View className="absolute -bottom-1 -right-1 size-5 items-center justify-center rounded-full bg-card">
        <Icon as={KINDS[icon]} size="sm" className="text-muted-foreground" />
      </View>
    </View>
  );
}
