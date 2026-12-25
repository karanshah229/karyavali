import { Stack } from 'expo-router';
import { AtSign, BellOff, Ellipsis, Inbox as InboxIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, SectionList, View } from 'react-native';

import { Callout } from '@/components/callout';
import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useAllProjects } from '@/data/queries';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { deviceClock, saveDismissedCard, usePrefs } from '@/features/notifications/data/prefs';
import { formatClock, showNotificationsOffRow } from '@/features/notifications/domain/push-logic';
import { openPriming, requestPriming } from '@/features/notifications/priming';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { projectFill } from '@/features/projects/components/project-icon';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { useNow } from '@/features/tasks/hooks/use-now';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRouter } from '@/hooks/use-router';
import { openSystemSettings } from '@/lib/system-settings';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { InboxRow } from '../components/inbox-row';
import { markAllRead, setRead, useInbox, useUnreadInbox } from '../data/inbox';
import {
  daySections,
  isUnread,
  targetOf,
  unreadIds,
  type InboxDoc,
  type InboxFilter,
} from '../domain/inbox-view';
import { openInboxTarget } from '../navigation';
import { useInboxUi } from '../stores/inbox-ui';
import { IS } from '../strings';

/** Sentence widths of the five loading rows (ux-spec 12.3: 5 skeleton rows). */
const INBOX_SKELETON_WIDTHS = ['w-4/5', 'w-3/5', 'w-11/12', 'w-2/3', 'w-3/4'] as const;

/**
 * I1 Inbox (ux-spec 12.3): what changed for me, newest first, in day sections, 50 rows a page.
 * Live from Firestore (no pull to refresh); marking read works offline and syncs later.
 */
export function InboxScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const { colorScheme } = useColorScheme();
  const filter = useInboxUi((s) => s.filter);
  const [pages, setPages] = React.useState(1);
  const inbox = useInbox(filter, pages);
  const unread = useUnreadInbox();
  const projects = useAllProjects().data;
  const permission = useNotifyLocal((s) => s.permission);
  const { prefs } = usePrefs();
  const moreMenu = React.useRef<MenuHandle>(null);
  const rowMenu = React.useRef<MenuHandle>(null);
  const list = React.useRef<SectionList<InboxDoc>>(null);
  const [menuItem, setMenuItem] = React.useState<InboxDoc | null>(null);
  const [offRowHidden, setOffRowHidden] = React.useState(false);
  const [stillLoading, setStillLoading] = React.useState(false);
  const [newUpdates, setNewUpdates] = React.useState(false);
  const scrolledDown = React.useRef(false);
  const refreshControl = usePullToRefresh();
  const firstId = React.useRef<string | null>(null);
  const { uses24h } = deviceClock();

  const actorIds = React.useMemo(
    () => [
      ...new Set(
        inbox.data.flatMap((i) => [...i.actorIds, ...(i.meta.personId ? [i.meta.personId] : [])]),
      ),
    ],
    [inbox.data],
  );
  const directory = usePersonDirectory(actorIds);
  const projectById = React.useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const sections = React.useMemo(() => daySections(inbox.data, nowMs), [inbox.data, nowMs]);
  const hasUnread = !unread.loading && unread.data.length > 0;

  // F6: the first time an item reaches the Inbox, offer notifications (once).
  React.useEffect(() => {
    if (inbox.data.length > 0) requestPriming('inbox');
  }, [inbox.data.length]);

  React.useEffect(() => {
    if (!inbox.loading) return;
    const t = setTimeout(() => setStillLoading(true), 10_000);
    return () => clearTimeout(t);
  }, [inbox.loading]);

  // New rows while scrolled down: a "New updates" pill instead of jumping (12.3 accessibility).
  const topId = inbox.data[0]?.id ?? null;
  React.useEffect(() => {
    if (topId && firstId.current && topId !== firstId.current && scrolledDown.current)
      setNewUpdates(true);
    firstId.current = topId;
  }, [topId]);

  const formatTime = React.useCallback((ms: number) => formatClock(ms, uses24h), [uses24h]);

  const projectInfo = React.useCallback(
    (item: InboxDoc) => {
      const p = item.projectId ? projectById.get(item.projectId) : undefined;
      if (!p) return item.meta.projectName ? { name: item.meta.projectName, color: null } : null;
      return { name: p.name, color: projectFill(p.color, colorScheme) };
    },
    [projectById, colorScheme],
  );
  const canOpenProject = React.useCallback(
    (item: InboxDoc) => {
      const p = item.projectId ? projectById.get(item.projectId) : undefined;
      return !!p && !!pid && p.memberIds.includes(pid);
    },
    [projectById, pid],
  );

  const onPress = React.useCallback(
    (item: InboxDoc) => {
      if (isUnread(item)) setRead(item.id, true);
      openInboxTarget(router as never, targetOf(item));
    },
    [router],
  );
  const onToggleRead = React.useCallback((item: InboxDoc) => setRead(item.id, isUnread(item)), []);
  const onOpenProject = React.useCallback(
    (item: InboxDoc) =>
      item.projectId &&
      openInboxTarget(router as never, { kind: 'project', projectId: item.projectId }),
    [router],
  );
  const onLongPress = React.useCallback((item: InboxDoc) => {
    setMenuItem(item);
    rowMenu.current?.present();
  }, []);

  const showOffRow =
    !offRowHidden &&
    showNotificationsOffRow(permission, prefs.dismissedCards.inbox_notifications_off, nowMs);

  const setFilter = (next: InboxFilter) => {
    setPages(1);
    useInboxUi.getState().setFilter(next);
  };

  const header = (
    <View className="gap-3 pb-2">
      <View className="px-4">
        <SegmentedControl
          accessibilityLabel={IS.filter.label}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: IS.filter.all, testID: TestIds.inbox.filter('all') },
            {
              value: 'mentions',
              label: IS.filter.mentions,
              testID: TestIds.inbox.filter('mentions'),
            },
          ]}
        />
      </View>
      {showOffRow ? (
        <Callout
          testID={TestIds.inbox.notificationsOff}
          className="mx-gutter"
          icon={BellOff}
          // "Turn on" sits under the message, not beside it: at 200 % text a three-across row left
          // the message so narrow that words broke mid-word.
          actions={[
            {
              label: IS.turnOn,
              testID: TestIds.inbox.notificationsTurnOn,
              onPress: () =>
                permission === 'denied' ? openSystemSettings() : openPriming('inbox'),
            },
          ]}
          onDismiss={() => {
            setOffRowHidden(true);
            saveDismissedCard('inbox_notifications_off');
          }}
          dismissLabel={IS.dismissLabel}
          dismissTestID={TestIds.inbox.notificationsDismiss}
        >
          {IS.notificationsOff}
        </Callout>
      ) : null}
    </View>
  );

  const menuUnread = menuItem ? isUnread(menuItem) : false;

  return (
    <View testID={TestIds.inbox.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          headerRight: hasUnread
            ? () => (
                <Pressable
                  testID={TestIds.inbox.more}
                  onPress={() => moreMenu.current?.present()}
                  className="h-12 w-12 items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={IS.more}
                >
                  <Icon as={Ellipsis} size="lg" className="text-primary" />
                </Pressable>
              )
            : undefined,
        }}
      />
      <TabSubtitle />
      {inbox.loading ? (
        // Shaped like the list (audit P14): a day header, then rows laid out like `InboxRow`
        // (unread-dot column, 40 avatar, sentence and meta line).
        <View testID={TestIds.inbox.skeleton} accessibilityLabel={IS.loading}>
          <View className="px-4 py-2">
            <Skeleton className="my-0.5 h-3 w-16" />
          </View>
          {INBOX_SKELETON_WIDTHS.map((width, i) => (
            <View key={i} className="flex-row py-3 pr-4">
              <View className="w-4" />
              <Skeleton className="mr-3 size-10 rounded-pill" />
              <View className="flex-1 gap-1.5 pt-0.5">
                <Skeleton className={cn('h-3.5', width)} />
                <Skeleton className="h-3 w-1/3" />
              </View>
            </View>
          ))}
          {stillLoading ? (
            <Text variant="muted" className="px-4 pt-2">
              {IS.stillLoading}
            </Text>
          ) : null}
        </View>
      ) : (
        <SectionList
          refreshControl={refreshControl}
          ref={list}
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled
          contentInsetAdjustmentBehavior="automatic"
          ListHeaderComponent={header}
          ListEmptyComponent={
            filter === 'mentions' ? (
              <EmptyState
                icon={AtSign}
                title={IS.emptyMentions.title}
                body={IS.emptyMentions.body}
                titleTestID={TestIds.inbox.emptyTitle}
              />
            ) : (
              <EmptyState
                icon={InboxIcon}
                title={IS.emptyAll.title}
                body={IS.emptyAll.body}
                titleTestID={TestIds.inbox.emptyTitle}
              />
            )
          }
          ListFooterComponent={
            inbox.data.length > 0 && !inbox.hasMore ? (
              <Text
                testID={TestIds.inbox.end}
                variant="footnote"
                className="py-6 text-center text-muted-foreground"
              >
                {IS.end}
              </Text>
            ) : undefined
          }
          renderSectionHeader={({ section }) => (
            <View testID={TestIds.inbox.section(section.key)} className="bg-background px-4 py-2">
              <Text variant="section" role="heading">
                {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item }) => (
            <InboxRow
              item={item}
              nowMs={nowMs}
              directory={directory}
              formatTime={formatTime}
              project={projectInfo(item)}
              canOpenProject={canOpenProject(item)}
              onPress={onPress}
              onToggleRead={onToggleRead}
              onLongPress={onLongPress}
              onOpenProject={onOpenProject}
            />
          )}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (inbox.hasMore) setPages((p) => p + 1);
          }}
          onScroll={(e) => {
            scrolledDown.current = e.nativeEvent.contentOffset.y > 120;
            if (!scrolledDown.current && newUpdates) setNewUpdates(false);
          }}
          scrollEventThrottle={100}
        />
      )}

      {newUpdates ? (
        <View className="absolute left-0 right-0 top-24 items-center" pointerEvents="box-none">
          <Pressable
            testID={TestIds.inbox.newUpdates}
            onPress={() => {
              setNewUpdates(false);
              list.current?.scrollToLocation({
                sectionIndex: 0,
                itemIndex: 0,
                viewOffset: 120,
                animated: true,
              });
            }}
            className="min-h-10 justify-center rounded-full bg-primary px-4"
            accessibilityRole="button"
          >
            <Text className="font-semibold text-primary-foreground">{IS.newUpdates}</Text>
          </Pressable>
        </View>
      ) : null}

      <OptionMenu
        ref={moreMenu}
        title={IS.more}
        sections={[
          {
            options: [
              { key: 'all-read', label: IS.markAllRead, testID: TestIds.inbox.markAllRead },
            ],
          },
        ]}
        onSelect={() => markAllRead(unreadIds(unread.data))}
      />
      <OptionMenu
        ref={rowMenu}
        title={IS.menu.title}
        testID={TestIds.inbox.rowMenu}
        sections={[
          {
            options: [
              {
                key: 'read',
                label: menuUnread ? IS.menu.markRead : IS.menu.markUnread,
                testID: TestIds.inbox.menuRead,
              },
              ...(menuItem?.type === 'daily_summary'
                ? [
                    {
                      key: 'settings',
                      label: IS.menu.notificationSettings,
                      testID: TestIds.digest.inboxMenuSettings,
                    },
                  ]
                : []),
              ...(menuItem && canOpenProject(menuItem)
                ? [
                    {
                      key: 'project',
                      label: IS.menu.openProject,
                      testID: TestIds.inbox.menuOpenProject,
                    },
                  ]
                : []),
            ],
          },
        ]}
        onSelect={(key) => {
          if (!menuItem) return;
          if (key === 'read') onToggleRead(menuItem);
          else if (key === 'project') onOpenProject(menuItem);
          else if (key === 'settings') router.push('/profile/notifications' as never);
        }}
      />
    </View>
  );
}
