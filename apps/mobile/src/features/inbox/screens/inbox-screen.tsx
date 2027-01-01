import { Stack } from 'expo-router';
import {
  AtSign,
  Bell,
  BellOff,
  CheckCheck,
  CloudOff,
  Ellipsis,
  Inbox as InboxIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, SectionList, useWindowDimensions, View } from 'react-native';

import { Callout } from '@/components/callout';
import { EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { HeaderIconButton } from '@/components/navigation/header-buttons';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { GroupItem, groupPositionAt } from '@/components/row-group';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { useAllProjects } from '@/data/queries';
import { refreshFromServer } from '@/data/refresh';
import { SELECT_BUTTON_AT } from '@/features/bulk/components/select-button';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { deviceClock, saveDismissedCard, usePrefs } from '@/features/notifications/data/prefs';
import { formatClock, showNotificationsOffRow } from '@/features/notifications/domain/push-logic';
import { openPriming, requestPriming } from '@/features/notifications/priming';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { useNow } from '@/features/tasks/hooks/use-now';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRouter } from '@/hooks/use-router';
import { S } from '@/i18n';
import { openSystemSettings } from '@/lib/system-settings';
import { useAuthStore } from '@/stores/auth';

import { INBOX_ROW_TEXT_INSET, InboxRow } from '../components/inbox-row';
import { InboxSkeleton } from '../components/inbox-skeleton';
import { markRead, setRead, useInbox, useUnreadInbox } from '../data/inbox';
import {
  inboxSections,
  isUnread,
  olderSummaryIds,
  targetOf,
  unreadIds,
  type InboxEntry,
  type InboxFilter,
} from '../domain/inbox-view';
import { openInboxTarget } from '../navigation';
import { useInboxUi } from '../stores/inbox-ui';
import { IS } from '../strings';

/** After "Try again" the list listener may answer a moment later than the server check. */
const RETRY_SETTLE_MS = 1000;
/** Empty states sit in the middle of the list, which can still be pulled to refresh. */
const GROW = { flexGrow: 1 } as const;

/**
 * I1 Inbox (ux-spec 12.3): what changed for me, newest first, in day sections, 50 rows a page.
 * Live from Firestore; marking read works offline and syncs later. Same groups, headers and states
 * as My Tasks (KD-104).
 */
export function InboxScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const nowMs = useNow();
  const wideBar = useWindowDimensions().width >= SELECT_BUTTON_AT;
  const filter = useInboxUi((s) => s.filter);
  const [pages, setPages] = React.useState(1);
  const inbox = useInbox(filter, pages);
  const unread = useUnreadInbox();
  const projects = useAllProjects().data;
  const permission = useNotifyLocal((s) => s.permission);
  const { prefs } = usePrefs();
  const moreMenu = React.useRef<MenuHandle>(null);
  const rowMenu = React.useRef<MenuHandle>(null);
  const list = React.useRef<SectionList<InboxEntry>>(null);
  const [menuItem, setMenuItem] = React.useState<InboxEntry | null>(null);
  const [offRowHidden, setOffRowHidden] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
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
  const sections = React.useMemo(() => inboxSections(inbox.data, nowMs), [inbox.data, nowMs]);
  const oldSummaries = React.useMemo(() => olderSummaryIds(inbox.data), [inbox.data]);
  const hasUnread = !unread.loading && unread.data.length > 0;
  const empty = inbox.data.length === 0;

  // F6: the first time an item reaches the Inbox, offer notifications (once).
  React.useEffect(() => {
    if (inbox.data.length > 0) requestPriming('inbox');
  }, [inbox.data.length]);

  // New rows while scrolled down: a "New updates" pill instead of jumping (12.3 accessibility).
  const topId = inbox.data[0]?.id ?? null;
  React.useEffect(() => {
    if (topId && firstId.current && topId !== firstId.current && scrolledDown.current)
      setNewUpdates(true);
    firstId.current = topId;
  }, [topId]);

  const formatTime = React.useCallback((ms: number) => formatClock(ms, uses24h), [uses24h]);

  const canOpenProject = React.useCallback(
    (item: InboxEntry) => {
      const p = item.projectId ? projectById.get(item.projectId) : undefined;
      return !!p && !!pid && p.memberIds.includes(pid);
    },
    [projectById, pid],
  );

  const onPress = React.useCallback(
    (item: InboxEntry) => {
      markRead(unreadIds(item.parts));
      openInboxTarget(router as never, targetOf(item));
    },
    [router],
  );
  // Read: all of the row. Unread again: its newest, which is enough for the dot.
  const onToggleRead = React.useCallback((item: InboxEntry) => {
    if (isUnread(item)) markRead(unreadIds(item.parts));
    else setRead(item.id, false);
  }, []);
  const onOpenProject = React.useCallback(
    (item: InboxEntry) =>
      item.projectId &&
      openInboxTarget(router as never, { kind: 'project', projectId: item.projectId }),
    [router],
  );
  const onMenu = React.useCallback((item: InboxEntry) => {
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

  const openSettings = () => router.push('/profile/notifications' as never);
  const readAll = () => markRead(unreadIds(unread.data));

  const retry = async () => {
    if (!pid) return;
    setRetrying(true);
    try {
      await refreshFromServer(pid);
      await new Promise((resolve) => setTimeout(resolve, RETRY_SETTLE_MS));
    } catch {
      toast(S.common.refreshFailed);
    }
    setRetrying(false);
  };

  const bar = (
    <View className="mx-gutter mb-stack flex-row flex-wrap items-center justify-between gap-2">
      <View className="max-w-[420px] grow basis-64">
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
      {wideBar && !empty ? (
        <Button
          variant="outline"
          testID={TestIds.inbox.markAllReadButton}
          disabled={!hasUnread}
          onPress={readAll}
          className="border-border"
        >
          <Icon as={CheckCheck} size="md" className="text-foreground" />
          <Text variant="subhead" className="font-semibold">
            {IS.markAllRead}
          </Text>
        </Button>
      ) : null}
    </View>
  );
  const offCard = showOffRow ? (
    <Callout
      testID={TestIds.inbox.notificationsOff}
      className="mx-gutter mb-stack"
      icon={BellOff}
      compact
      actions={[
        {
          label: IS.turnOn,
          testID: TestIds.inbox.notificationsTurnOn,
          onPress: () => (permission === 'denied' ? openSystemSettings() : openPriming('inbox')),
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
  ) : null;
  const nothing = !inbox.answered ? (
    // No rows, and the server never said that there are none.
    <EmptyState
      icon={CloudOff}
      title={IS.cantLoad.title}
      body={IS.cantLoad.body}
      testID={TestIds.inbox.cantLoad}
      action={{
        label: S.common.tryAgain,
        testID: TestIds.inbox.retry,
        onPress: () => void retry(),
      }}
    />
  ) : filter === 'mentions' ? (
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
  );

  const menuUnread = menuItem ? isUnread(menuItem) : false;

  return (
    <View testID={TestIds.inbox.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderIconButton
              icon={Ellipsis}
              testID={TestIds.inbox.more}
              onPress={() => moreMenu.current?.present()}
              label={IS.more}
            />
          ),
        }}
      />
      <TabSubtitle />
      {bar}
      {inbox.loading || (retrying && empty) ? (
        <InboxSkeleton />
      ) : (
        <View className="flex-1">
          <SectionList
            refreshControl={refreshControl}
            ref={list}
            sections={sections}
            keyExtractor={(item) => item.id}
            stickySectionHeadersEnabled
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={GROW}
            ListHeaderComponent={offCard ?? undefined}
            ListEmptyComponent={nothing}
            ListFooterComponent={
              !empty && inbox.answered && !inbox.hasMore ? (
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
              <GroupHeader
                testID={TestIds.inbox.section(section.key)}
                title={section.title}
                first={section.key === sections[0]?.key}
              />
            )}
            renderItem={({ item, index, section }) => (
              <GroupItem
                position={groupPositionAt(index, section.data.length)}
                inset={INBOX_ROW_TEXT_INSET}
              >
                <InboxRow
                  item={item}
                  nowMs={nowMs}
                  directory={directory}
                  formatTime={formatTime}
                  projectName={projectById.get(item.projectId ?? '')?.name ?? null}
                  canOpenProject={canOpenProject(item)}
                  compact={oldSummaries.has(item.id)}
                  onPress={onPress}
                  onToggleRead={onToggleRead}
                  onMenu={onMenu}
                  onOpenProject={onOpenProject}
                />
              </GroupItem>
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
          {newUpdates ? (
            // Under the day header that stays at the top.
            <View className="absolute left-0 right-0 top-14 items-center" pointerEvents="box-none">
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
        </View>
      )}

      <OptionMenu
        ref={moreMenu}
        title={IS.title}
        sections={[
          {
            options: [
              {
                key: 'all-read',
                label: IS.markAllRead,
                icon: CheckCheck,
                disabled: !hasUnread,
                testID: TestIds.inbox.markAllRead,
              },
              {
                key: 'settings',
                label: IS.menu.notificationSettings,
                icon: Bell,
                testID: TestIds.inbox.settings,
              },
            ],
          },
        ]}
        onSelect={(key) => (key === 'settings' ? openSettings() : readAll())}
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
          else if (key === 'settings') openSettings();
        }}
      />
    </View>
  );
}
