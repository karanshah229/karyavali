import { Stack, useFocusEffect } from 'expo-router';
import {
  AtSign,
  Bell,
  BellOff,
  CheckCheck,
  CloudOff,
  Ellipsis,
  Inbox as InboxIcon,
  MailOpen,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, SectionList, useWindowDimensions, View } from 'react-native';

import { waitingApprover } from '@karyavali/shared';

import { Callout } from '@/components/callout';
import { EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { ListRow } from '@/components/list-row';
import { HeaderIconButton } from '@/components/navigation/header-buttons';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { GroupItem, groupPositionAt } from '@/components/row-group';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { useAllProjects, useTasksWaitingForMe } from '@/data/queries';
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
import { fmt, formatNumber, plural, S } from '@/i18n';
import { openSystemSettings } from '@/lib/system-settings';
import { useAuthStore } from '@/stores/auth';

import { INBOX_ROW_TEXT_INSET, InboxRow } from '../components/inbox-row';
import { InboxSkeleton } from '../components/inbox-skeleton';
import { markRead, setRead, useInbox, useUnreadInbox } from '../data/inbox';
import { canDecide, FOR_YOU_SHOWN, inboxLists, UNREAD_LIMIT } from '../domain/for-you';
import {
  isUnread,
  targetOf,
  unreadIds,
  type InboxDoc,
  type InboxEntry,
  type InboxFilter,
  type InboxSection,
} from '../domain/inbox-view';
import { focusRow } from '../focus-row';
import { useDecide } from '../hooks/use-decide';
import { openInboxTarget } from '../navigation';
import { useInboxUi } from '../stores/inbox-ui';
import { IS } from '../strings';

/** After "Try again" the list listener may answer a moment later than the server check. */
const RETRY_SETTLE_MS = 1000;
/** Empty states sit in the middle of the list, which can still be pulled to refresh. */
const GROW = { flexGrow: 1 } as const;

/** One time at the Inbox: from coming here until coming back. */
type Visit = {
  /** The unread docs that `seen` has taken in. */
  unread: readonly InboxDoc[] | null;
  /** All that was unread since I came: once read, it keeps its place until I come back. */
  seen: ReadonlyMap<string, InboxDoc>;
  /** "Mark all as read", or approved or sent back here: these leave at once. */
  cleared: ReadonlySet<string>;
};
/** Key of the "For you" section; the others have their day. */
const FOR_YOU = 'for-you';
const NEW_VISIT: Visit = { unread: null, seen: new Map(), cleared: new Set() };

/** The last lines of the "For you" group. */
type Extra = { id: 'show-more' | 'more-approvals'; label: string };
type Item = InboxEntry | Extra;
/** In the place of a row's avatar: their text is in line with the text of the rows. */
const NO_AVATAR = <View className="w-10" />;
const isExtra = (item: Item): item is Extra => 'label' in item;

/** No rows yet, or "no rows" that the server has not confirmed. */
const settling = (list: { loading: boolean; unconfirmed?: boolean }) =>
  list.loading || !!list.unconfirmed;

/**
 * I1 Inbox (ux-spec 12.3): what waits for me ("For you"), then news in day sections, 50 rows a page.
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
  const inbox = useInbox(filter === 'mentions' ? 'mentions' : 'all', pages);
  const unread = useUnreadInbox();
  // A mention is never a request to approve.
  const approvals = filter !== 'mentions';
  const waitingForMe = useTasksWaitingForMe(approvals);
  const { data: projects, loading: projectsLoading } = useAllProjects();
  const permission = useNotifyLocal((s) => s.permission);
  const { prefs } = usePrefs();
  const moreMenu = React.useRef<MenuHandle>(null);
  const rowMenu = React.useRef<MenuHandle>(null);
  const list = React.useRef<SectionList<Item, InboxSection<Item>>>(null);
  const [menuItem, setMenuItem] = React.useState<InboxEntry | null>(null);
  const [offRowHidden, setOffRowHidden] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const [newUpdates, setNewUpdates] = React.useState(false);
  const [allForYou, setAllForYou] = React.useState(false);
  const [visit, setVisit] = React.useState(NEW_VISIT);
  if (visit.unread !== unread.data)
    setVisit({
      ...visit,
      unread: unread.data,
      seen: new Map([
        ...visit.seen,
        ...unread.data.filter((d) => !visit.cleared.has(d.id)).map((d) => [d.id, d] as const),
      ]),
    });
  // Coming back, also from a task: what I have read moves to its day.
  useFocusEffect(React.useCallback(() => setVisit(NEW_VISIT), []));
  const scrolledDown = React.useRef(false);
  const refreshControl = usePullToRefresh();
  const firstId = React.useRef<string | null>(null);
  const { uses24h } = deviceClock();

  const projectById = React.useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  // As in My Tasks: the stored `waitingFor` is a moment behind, and archived projects do not count.
  const waiting = React.useMemo(
    () =>
      new Map(
        waitingForMe.data
          .filter((t) => {
            const project = projectById.get(t.projectId);
            return (
              !!project && !project.archived && !t.archived && waitingApprover(t, project) === pid
            );
          })
          .map((t) => [t.id, t] as const),
      ),
    [waitingForMe.data, projectById, pid],
  );
  // Only what the app knows anyway: the list is complete once the server has answered, and a task in
  // it that does not wait has been decided here.
  const listed = React.useMemo(
    () => new Set(waitingForMe.data.map((t) => t.id)),
    [waitingForMe.data],
  );
  const isDecided = (item: InboxEntry) =>
    approvals &&
    !projectsLoading &&
    !!item.taskId &&
    !waiting.has(item.taskId) &&
    (!!waitingForMe.answered || listed.has(item.taskId));
  const lists = React.useMemo(
    () =>
      inboxLists({
        filter,
        loaded: inbox.data,
        unread: unread.data,
        seen: [...visit.seen.values()],
        waiting: new Set(waiting.keys()),
        nowMs,
      }),
    [filter, inbox.data, unread.data, visit.seen, waiting, nowMs],
  );
  const { forYou, moreApprovals, approvalList, days, oldSummaries, hasUnread } = lists;
  // For "Unread", how far the list of everything is loaded does not matter.
  const answered = filter === 'unread' ? !settling(unread) && !!unread.answered : inbox.answered;
  const hasMore = filter === 'unread' ? unread.data.length >= UNREAD_LIMIT : inbox.hasMore;
  const loading =
    // Else a row would show in its day first and then move up, or get its buttons later.
    (approvals && (settling(waitingForMe) || projectsLoading)) ||
    (filter === 'unread'
      ? settling(unread)
      : inbox.loading || (inbox.data.length > 0 && settling(unread)));

  const sections = React.useMemo((): InboxSection<Item>[] => {
    const extras: Extra[] = [];
    const rows = allForYou ? forYou : forYou.slice(0, FOR_YOU_SHOWN);
    if (rows.length < forYou.length)
      extras.push({
        id: 'show-more',
        label: fmt(IS.forYou.showMore, { n: formatNumber(forYou.length - rows.length) }),
      });
    if (moreApprovals > 0)
      extras.push({
        id: 'more-approvals',
        // "More" only when none of them can be meant by a row above.
        label:
          forYou.length > 0 && !approvalList
            ? plural(moreApprovals, {
                one: IS.forYou.moreApprovalsOne,
                other: IS.forYou.moreApprovals,
              })
            : plural(moreApprovals, { one: IS.forYou.approvalsOne, other: IS.forYou.approvals }),
      });
    // Saved tasks without any Inbox: "could not load" says more.
    if (rows.length + extras.length === 0 || (rows.length + days.length === 0 && !answered))
      return days;
    return [{ key: FOR_YOU, title: IS.forYou.title, data: [...rows, ...extras] }, ...days];
  }, [forYou, allForYou, moreApprovals, approvalList, days, answered]);
  const empty = sections.length === 0;

  const actorIds = React.useMemo(
    () => [
      ...new Set(
        [...forYou, ...days.flatMap((d) => d.data)]
          .flatMap((row) => row.parts)
          .flatMap((i) => [...i.actorIds, ...(i.meta.personId ? [i.meta.personId] : [])]),
      ),
    ],
    [forYou, days],
  );
  const directory = usePersonDirectory(actorIds);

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
  // Approved or sent back: it leaves "For you" at once, all of it read, as if it was opened.
  const onDecided = (item: InboxEntry) => {
    const ids = item.parts.map((doc) => doc.id);
    setVisit((v) => ({
      ...v,
      seen: new Map([...v.seen].filter(([id]) => !ids.includes(id))),
      cleared: new Set([...v.cleared, ...ids]),
    }));
    markRead(unreadIds(item.parts));
    const keys = forYou.map((row) => row.groupKey);
    const at = keys.indexOf(item.groupKey);
    focusRow(item.groupKey, [...keys.slice(at + 1), ...keys.slice(0, at).reverse()]);
  };
  const decide = useDecide({
    waiting,
    projects: projectById,
    onDecided,
    onTooLate: (item) => focusRow(item.groupKey, [item.groupKey]),
  });
  const onMenu = React.useCallback((item: InboxEntry) => {
    setMenuItem(item);
    rowMenu.current?.present();
  }, []);

  const showOffRow =
    !offRowHidden &&
    showNotificationsOffRow(permission, prefs.dismissedCards.inbox_notifications_off, nowMs);

  const setFilter = (next: InboxFilter) => {
    setPages(1);
    // Another list: it starts at the top, without what was read in this one.
    setVisit(NEW_VISIT);
    setNewUpdates(false);
    scrolledDown.current = false;
    useInboxUi.getState().setFilter(next);
  };

  const openSettings = () => router.push('/profile/notifications' as never);
  // At once, also what was read before: I am done with all of it. Approvals stay (RFC 3.6).
  const readAll = () => {
    // The loaded ones as well: the listener of the unread rows has a limit.
    const ids = [...new Set(unreadIds([...unread.data, ...inbox.data]))];
    setVisit({ ...NEW_VISIT, cleared: new Set(ids) });
    markRead(ids);
  };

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
            { value: 'unread', label: IS.filter.unread, testID: TestIds.inbox.filter('unread') },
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
  const nothing = !answered ? (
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
  ) : filter === 'unread' ? (
    <EmptyState
      icon={MailOpen}
      title={IS.caughtUp.title}
      body={IS.caughtUp.body}
      titleTestID={TestIds.inbox.emptyTitle}
      action={{
        label: IS.caughtUp.action,
        testID: TestIds.inbox.showAll,
        onPress: () => setFilter('all'),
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
      {loading || (retrying && empty) ? (
        <InboxSkeleton />
      ) : (
        <View className="flex-1">
          <SectionList
            key={filter}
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
              !empty && answered && !hasMore ? (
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
                count={section.key === FOR_YOU ? forYou.length || moreApprovals : undefined}
                first={section.key === sections[0]?.key}
              />
            )}
            renderItem={({ item, index, section }) => (
              <GroupItem
                position={groupPositionAt(index, section.data.length)}
                inset={INBOX_ROW_TEXT_INSET}
              >
                {isExtra(item) ? (
                  <ListRow
                    testID={TestIds.inbox[item.id === 'show-more' ? 'showMore' : 'moreApprovals']}
                    title={item.label}
                    primary
                    navigates={item.id === 'more-approvals'}
                    onPress={() =>
                      item.id === 'show-more'
                        ? setAllForYou(true)
                        : openInboxTarget(router as never, { kind: 'my-tasks', toApprove: true })
                    }
                    avatar={NO_AVATAR}
                  />
                ) : (
                  <InboxRow
                    item={item}
                    nowMs={nowMs}
                    directory={directory}
                    formatTime={formatTime}
                    projectName={projectById.get(item.projectId ?? '')?.name ?? null}
                    canOpenProject={canOpenProject(item)}
                    compact={oldSummaries.has(item.id)}
                    decided={isDecided(item)}
                    decidable={section.key === FOR_YOU && canDecide(item, waiting)}
                    onPress={onPress}
                    onToggleRead={onToggleRead}
                    onMenu={onMenu}
                    onOpenProject={onOpenProject}
                    onApprove={decide.approve}
                    onSendBack={decide.sendBack}
                  />
                )}
              </GroupItem>
            )}
            onEndReachedThreshold={0.5}
            onEndReached={() => {
              if (hasMore && filter !== 'unread') setPages((p) => p + 1);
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
              // An older daily summary never counts as unread.
              ...(menuItem && oldSummaries.has(menuItem.id)
                ? []
                : [
                    {
                      key: 'read',
                      label: menuUnread ? IS.menu.markRead : IS.menu.markUnread,
                      testID: TestIds.inbox.menuRead,
                    },
                  ]),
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
      {decide.element}
    </View>
  );
}
