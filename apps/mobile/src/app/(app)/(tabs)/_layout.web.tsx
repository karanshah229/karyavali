import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Folder, Inbox, ListChecks, Search, Settings, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { inboxBadgeLabel } from '@karyavali/shared';

import { MainLandmark } from '@/components/main-landmark';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useUnreadCount } from '@/features/inbox';
import { IntroShellCover } from '@/features/onboarding';
import { requestSearchFocus } from '@/features/search';
import { railWidth, RAIL_LABELS_AT, WIDE_AT } from '@/hooks/use-layout.web';
import { fmt, S } from '@/i18n';
import { cn } from '@/lib/utils';

export const unstable_settings = { initialRouteName: '(my-tasks)' };

/**
 * Tab shell on web: the same five tabs as the phone (D3). Narrow windows get the bottom bar; from
 * 768 px the tabs move to a rail on the left, with labels beside the icons from 1100 px.
 */
export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_AT;
  const beside = width >= RAIL_LABELS_AT;
  const unread = useUnreadCount();
  const badge = inboxBadgeLabel(unread);
  const item = { wide, beside };
  return (
    <>
      <Tabs style={{ flex: 1, flexDirection: wide ? 'row-reverse' : 'column' }}>
        <MainLandmark>
          <TabSlot style={{ flex: 1 }} />
        </MainLandmark>
        <TabList
          role="navigation"
          aria-label={S.web.navigation}
          style={
            wide
              ? {
                  width: railWidth(width),
                  flexDirection: 'column',
                  justifyContent: 'flex-start',
                  padding: 12,
                  gap: 4,
                }
              : { flexDirection: 'row', justifyContent: 'space-between', padding: 4 }
          }
          className={cn('border-border bg-card', wide ? 'border-r' : 'border-t')}
        >
          <TabTrigger name="my-tasks" href="/" asChild>
            <TabItem {...item} icon={ListChecks} label={S.shell.tabs.myTasks} />
          </TabTrigger>
          <TabTrigger name="projects" href="/projects" asChild>
            <TabItem {...item} icon={Folder} label={S.shell.tabs.projects} />
          </TabTrigger>
          <TabTrigger name="search" href="/search" asChild>
            <TabItem
              {...item}
              icon={Search}
              label={S.shell.tabs.search}
              testID={TestIds.tabs.search}
              onRepeat={requestSearchFocus}
            />
          </TabTrigger>
          <TabTrigger name="inbox" href="/inbox" asChild>
            <TabItem
              {...item}
              icon={Inbox}
              label={S.shell.tabs.inbox}
              badge={badge}
              accessibilityLabel={badge ? fmt(S.shell.inboxUnreadLabel, { n: unread }) : undefined}
            />
          </TabTrigger>
          <TabTrigger name="settings" href="/profile" asChild>
            <TabItem
              {...item}
              icon={Settings}
              label={S.shell.tabs.settings}
              testID={TestIds.tabs.settings}
            />
          </TabTrigger>
        </TabList>
      </Tabs>
      <IntroShellCover />
    </>
  );
}

type TabItemProps = Omit<TabTriggerSlotProps, 'ref'> & {
  ref?: React.ComponentProps<typeof Pressable>['ref'];
  icon: LucideIcon;
  label: string;
  badge?: string | null;
  wide: boolean;
  beside: boolean;
  /** Pressing the tab that is already open (F-6: Search focuses its box). */
  onRepeat?: () => void;
};

function TabItem({
  icon,
  label,
  badge,
  wide,
  beside,
  isFocused,
  onRepeat,
  onPress,
  style: _style,
  children: _,
  ...props
}: TabItemProps) {
  return (
    <Pressable
      {...props}
      onPress={(event) => {
        if (isFocused) onRepeat?.();
        onPress?.(event);
      }}
      // Links, not tabs: each one is a page with its own address.
      role="link"
      aria-selected={undefined}
      aria-current={isFocused ? 'page' : undefined}
      // The trigger's own style is a row; labels go under the icons unless there is room beside.
      style={{ flexDirection: beside ? 'row' : 'column' }}
      className={cn(
        'min-h-12 items-center rounded-xl',
        beside ? 'gap-3 px-3' : 'justify-center gap-0.5 px-1 py-1.5',
        wide ? 'web:hover:bg-accent' : 'flex-1',
        isFocused && wide && 'bg-primary-tint web:hover:bg-primary-tint',
      )}
    >
      <View>
        <Icon
          as={icon}
          size={24}
          className={isFocused ? 'text-primary' : 'text-muted-foreground'}
        />
        {badge && !beside ? <Badge text={badge} className="absolute -right-3 -top-1.5" /> : null}
      </View>
      <Text
        variant={beside ? 'callout' : 'caption'}
        numberOfLines={1}
        className={cn(
          'max-w-full shrink',
          beside && 'flex-1',
          isFocused ? 'font-semibold text-primary' : 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
      {badge && beside ? <Badge text={badge} /> : null}
    </Pressable>
  );
}

function Badge({ text, className }: { text: string; className?: string }) {
  return (
    <View
      aria-hidden
      className={cn('min-w-5 items-center rounded-full bg-destructive px-1.5', className)}
    >
      <Text variant="caption" className="font-semibold text-destructive-foreground">
        {text}
      </Text>
    </View>
  );
}
