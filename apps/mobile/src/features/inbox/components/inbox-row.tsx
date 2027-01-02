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
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { PersonDirectory } from '@/features/members/hooks/use-person-directory';
import { APS } from '@/features/tasks/approval-strings';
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
  moreText,
  rowLabel,
  rowPicture,
  rowText,
  spokenTime,
  type InboxEntry,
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

/**
 * From this width of the page the buttons of an approval are in the line of the row; below it they
 * would leave no room for the text, and go under it.
 */
const BUTTONS_INLINE_AT = 960;
const UNDER_TEXT = { paddingLeft: INBOX_ROW_TEXT_INSET };
/** Gutter, time (w-32), gap, project (w-44), gap. */
const BEFORE_COLUMNS = { right: 16 + 128 + 12 + 176 + 12 };

type InboxRowProps = {
  item: InboxEntry;
  nowMs: number;
  directory: PersonDirectory;
  formatTime(ms: number): string;
  /** The project's name now (projects I see); else the name stored in the row is shown. */
  projectName: string | null;
  canOpenProject: boolean;
  /** A daily summary that is not the newest: one grey line that is never unread (KD-104). */
  compact?: boolean;
  /** Its one task waits for my approval now: "Approve" and "Send back" (KD-104). */
  decidable?: boolean;
  /** It does not wait for my approval any more, as far as the app knows: no "Approve?". */
  decided?: boolean;
  onPress(item: InboxEntry): void;
  onToggleRead(item: InboxEntry): void;
  onMenu(item: InboxEntry): void;
  onOpenProject(item: InboxEntry): void;
  onApprove(item: InboxEntry): void;
  onSendBack(item: InboxEntry): void;
};

/**
 * I1 row (ux-spec 12.3), in a `GroupItem`: the person with a small icon for what happened, or an
 * icon tile; the task's name, what happened to it (16.3) with the comment, and the project; time and
 * unread dot at the end. Wide windows put what happened on one line and give project and time a
 * column of their own; at large text the time joins the project.
 * An approval has its buttons under the text, or before the columns; they are beside the row's own
 * button, not in it, so that a press never opens the task.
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
  decidable = false,
  decided = false,
  onPress,
  onToggleRead,
  onMenu,
  onOpenProject,
  onApprove,
  onSendBack,
}: InboxRowProps) {
  const swipe = React.useRef<SwipeableMethods>(null);
  const timeAgo = useTimeAgo();
  const large = useWindowDimensions().fontScale >= STACK_AT;
  const layout = useLayout();
  const columns = layout.wide && !large;
  const inline = decidable && columns && layout.contentWidth >= BUTTONS_INLINE_AT;
  const [buttonsWidth, setButtonsWidth] = React.useState(0);
  const unread = isUnread(item);
  const ctx: SentenceContext = { nameOf: directory.nameOf, formatTime, decided };
  const text = rowText(item, ctx);
  const more = moreText(text.more);
  const ms = itemMs(item, nowMs);
  const digest = item.type === 'daily_summary';
  const projectName = digest ? null : (liveName ?? item.meta.projectName ?? null);
  const time = timeAgo(ms, nowMs, relativeTime);
  // M3 daily summary: "Daily summary · 8:00" in the project's place (12A.15).
  const place = compact ? null : digest ? digestMetaLine(item.meta.digestTime) : projectName;
  const below = large ? [time, place].filter(Boolean).join(' · ') : columns ? null : place;
  const label = rowLabel({
    unread,
    text: compact ? { ...text, excerpt: null } : text,
    projectName,
    spoken: timeAgo(ms, nowMs, spokenTime),
  });
  const detail = unread ? undefined : 'text-muted-foreground';
  const openMenu = () => onMenu(item);
  const a11yActions = [
    ...(compact
      ? []
      : [{ name: 'toggleRead', label: unread ? IS.menu.markRead : IS.menu.markUnread }]),
    ...(canOpenProject ? [{ name: 'openProject', label: IS.menu.openProject }] : []),
    ...(decidable
      ? [
          { name: 'approve', label: APS.approve },
          { name: 'sendBack', label: APS.sendBack },
        ]
      : []),
  ];
  // Several rows can have them: the name of the button says which task.
  const named = (words: string) => `${words}: ${plainText(text.title)}`;
  const buttons = decidable ? (
    <>
      <Button
        testID={TestIds.inbox.approve(item.groupKey)}
        accessibilityLabel={named(APS.approve)}
        onPress={() => onApprove(item)}
      >
        <Text>{APS.approve}</Text>
      </Button>
      <Button
        variant="outline"
        testID={TestIds.inbox.sendBack(item.groupKey)}
        accessibilityLabel={named(APS.sendBack)}
        onPress={() => onSendBack(item)}
        className="border-border"
      >
        <Text className="text-primary">{APS.sendBack}</Text>
      </Button>
    </>
  ) : null;

  return (
    <ReanimatedSwipeable
      ref={swipe}
      enabled={!compact}
      friction={2}
      leftThreshold={64}
      overshootLeft={false}
      renderLeftActions={(progress) => <SwipeAction progress={progress} unread={unread} />}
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
          else if (e.nativeEvent.actionName === 'approve') onApprove(item);
          else if (e.nativeEvent.actionName === 'sendBack') onSendBack(item);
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
              {plainText(text.title)}
            </Text>
          ) : (
            <Text
              className={cn(unread && 'font-semibold')}
              // A sentence is never cut, only the names in it.
              numberOfLines={text.task ? (columns ? 1 : 2) : undefined}
            >
              {plainText(text.task ? text.title : clipNames(text.title))}
            </Text>
          )}
          {columns && text.lines.length > 0 ? (
            <View className="flex-row gap-1">
              <Text variant="subhead" className={cn('shrink', detail)} numberOfLines={1}>
                {text.lines.map((line, n) => (
                  <React.Fragment key={n}>
                    {n > 0 ? ' · ' : ''}
                    {plainText(clipNames(line.segments))}
                    {line.excerpt ? (
                      <Text variant="subhead" className="text-muted-foreground">
                        {`  ${line.excerpt}`}
                      </Text>
                    ) : null}
                  </React.Fragment>
                ))}
              </Text>
              {/* Beside the line, so that a long comment does not push it out. */}
              {more ? (
                <Text variant="subhead" className="text-muted-foreground">
                  {more}
                </Text>
              ) : null}
            </View>
          ) : (
            text.lines.map((line, n) => (
              <React.Fragment key={n}>
                <Text variant="subhead" className={detail}>
                  {plainText(clipNames(line.segments))}
                </Text>
                {line.excerpt ? (
                  <Text variant="footnote" className="text-muted-foreground" numberOfLines={2}>
                    {line.excerpt}
                  </Text>
                ) : null}
              </React.Fragment>
            ))
          )}
          {more && !columns ? (
            <Text variant="footnote" className="text-muted-foreground">
              {more}
            </Text>
          ) : null}
          {/* The daily summary has a line for each kind: a long one never pushes the next out. */}
          {compact
            ? null
            : text.excerpt?.split('\n').map((line) => (
                <Text
                  key={line}
                  variant="footnote"
                  className="text-muted-foreground"
                  numberOfLines={columns ? 1 : 2}
                >
                  {line}
                </Text>
              ))}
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
        {/* The place of the buttons, which lie over it. */}
        {inline ? <View className="h-12" style={{ width: buttonsWidth }} /> : null}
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
            // Beside the first line of the title.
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
      {inline ? (
        <View
          className="absolute bottom-0 top-0 flex-row items-center gap-2"
          style={BEFORE_COLUMNS}
          pointerEvents="box-none"
          onLayout={(e) => setButtonsWidth(Math.ceil(e.nativeEvent.layout.width))}
        >
          {buttons}
        </View>
      ) : buttons ? (
        <View
          className={cn('gap-2 bg-card pb-3 pr-gutter', !large && 'flex-row flex-wrap')}
          style={UNDER_TEXT}
        >
          {buttons}
        </View>
      ) : null}
    </ReanimatedSwipeable>
  );
});

/** Seen only while the row moves: at rest its blue would show at the round corners of the group. */
function SwipeAction({ progress, unread }: { progress: SharedValue<number>; unread: boolean }) {
  const style = useAnimatedStyle(() => ({ opacity: progress.get() > 0 ? 1 : 0 }));
  return (
    <Animated.View style={style}>
      <View className="w-24 flex-1 items-center justify-center gap-1 bg-primary">
        <Icon as={unread ? MailOpen : Mail} size="lg" className="text-primary-foreground" />
        <Text variant="footnote" className="text-primary-foreground">
          {unread ? IS.swipe.read : IS.swipe.unread}
        </Text>
      </View>
    </Animated.View>
  );
}

/** The person and, in the corner, what they did; or a tile when no person did it. */
function Picture({ item, directory }: { item: InboxEntry; directory: PersonDirectory }) {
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
