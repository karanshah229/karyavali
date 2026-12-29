import { Stack, useFocusEffect } from 'expo-router';
import { RefreshCw, UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { Platform, View } from 'react-native';

import { Callout, type CalloutAction } from '@/components/callout';
import { EmptyRow, EmptyState } from '@/components/empty-state';
import { ErrorLine } from '@/components/error-line';
import { ListRow, ListSection } from '@/components/list-row';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { Button } from '@/components/ui/button';
import { Fab, FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useGroups } from '@/data/groups';
import { GS } from '@/features/groups/strings';
import { shareInvite } from '@/features/members/data/invites';
import { MS } from '@/features/members/strings';
import { useIsOnline } from '@/hooks/use-network';
import { useRouter } from '@/hooks/use-router';
import { fmt, plural, S } from '@/i18n';
import { canPickContacts } from '@/lib/contact-picker';
import { openSystemSettings } from '@/lib/system-settings';
import { useAuthStore } from '@/stores/auth';

import { PeopleList } from '../components/people-list';
import {
  addFromContactPicker,
  chooseMoreContacts,
  matchAll,
  refreshContacts,
  requestPermission,
  setWebNames,
} from '../data/contacts-service';
import { filterRows, sortByName, type PersonRow } from '../domain/people';
import { usePeopleRows } from '../hooks/use-people';
import { useContactsStore } from '../stores/contacts';

/**
 * P3 People (ux-spec §10): who is on Karyavali, contacts permission in context. "Add by phone
 * number" is the floating "+" (KD-30), away while the list is empty and the content offers it.
 */
export function PeopleScreen() {
  const router = useRouter();
  const online = useIsOnline();
  const rows = usePeopleRows();
  const permission = useContactsStore((s) => s.permission);
  const deviceLoaded = useContactsStore((s) => s.deviceLoaded);
  const matchStatus = useContactsStore((s) => s.matchStatus);
  const highlight = useContactsStore((s) => s.highlight);
  const webNames = useContactsStore((s) => s.webNames);
  const deviceCount = useContactsStore((s) => s.device.length);
  const [query, setQuery] = React.useState('');
  const [refreshing, setRefreshing] = React.useState(false);
  const groupCount = useGroups().data.length;

  useFocusEffect(
    React.useCallback(() => {
      void refreshContacts();
      return () => useContactsStore.getState().set({ highlight: null });
    }, []),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshContacts();
    } finally {
      setRefreshing(false);
    }
  };

  const addByPhone = () => router.push('/profile/add-person');
  const granted = permission.status === 'granted';
  const checking = matchStatus === 'checking';
  const showChecking = checking && online;
  // Sorted before the search, so a letter only looks through the names (KD-97).
  const visible = React.useMemo(() => filterRows(sortByName(rows), query), [rows, query]);
  const noneOnApp =
    rows.length > 0 && !checking && matchStatus === 'idle' && !rows.some((r) => r.onKaryavali);

  const header = (
    <View className="gap-groups px-gutter pt-gutter">
      {/* M3 (12A.17): "Groups" above the search, shown even with 0 groups (where groups are made). */}
      <ListSection>
        <ListRow
          testID={TestIds.groups.peopleRow}
          icon={UsersRound}
          title={GS.row}
          value={String(groupCount)}
          navigates
          onPress={() => router.push('/profile/groups' as never)}
          accessibilityLabel={`${GS.row}, ${groupCount}`}
        />
      </ListSection>
      {rows.length > 0 ? (
        <SearchField
          testID={TestIds.people.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder={S.people.search}
          plainText
        />
      ) : null}
      <PermissionCard
        status={permission.status}
        canAskAgain={permission.canAskAgain}
        onAllow={() => void requestPermission()}
        onAddByPhone={addByPhone}
        hasPhoneNames={deviceCount > 0}
      />
      {granted && !WEB ? (
        <ListSection>
          <ListRow
            testID={TestIds.people.webNames}
            title={S.people.webNames}
            subtitle={S.people.webNamesHelp}
            switch={{ checked: !!webNames, onCheckedChange: setWebNames }}
            accessibilityLabel={S.people.webNames}
            accessibilityHint={S.people.webNamesHelp}
          />
        </ListSection>
      ) : null}
      {granted && permission.limited ? (
        <ListSection>
          <ListRow
            testID={TestIds.people.limitedRow}
            title={plural(deviceCount, { one: S.people.limitedOne, other: S.people.limited })}
            trailing={
              <Button
                variant="link"
                testID={TestIds.people.chooseMore}
                onPress={() => void chooseMoreContacts()}
              >
                <Text>{S.people.chooseMore}</Text>
              </Button>
            }
          />
        </ListSection>
      ) : null}
      {!online ? (
        <ErrorLine testID={TestIds.people.offline} tone="muted" message={S.people.offline} />
      ) : null}
      {online && matchStatus === 'failed' ? (
        <View testID={TestIds.people.matchError} className="flex-row flex-wrap items-center gap-2">
          <View className="flex-1">
            <ErrorLine message={S.people.matchFailed} />
          </View>
          <Button variant="link" testID={TestIds.people.retry} onPress={() => void matchAll()}>
            <Text>{S.common.tryAgain}</Text>
          </Button>
        </View>
      ) : null}
      {noneOnApp ? (
        <ListSection>
          <EmptyRow testID={TestIds.people.noneOnApp} text={S.people.noneOnApp} />
        </ListSection>
      ) : null}
      {query && visible.length === 0 ? (
        <ListSection>
          <EmptyRow text={fmt(S.people.noResults, { q: query.trim() })} />
        </ListSection>
      ) : null}
    </View>
  );

  // The list ends clear of the floating "+" (FAB_CLEARANCE), under "Refresh" when it shows.
  const footer = (
    <View style={{ paddingBottom: FAB_CLEARANCE }}>
      {granted || WEB ? (
        <View className="items-center px-gutter pt-6">
          <Button variant="ghost" testID={TestIds.people.refresh} onPress={() => void refresh()}>
            <Icon as={RefreshCw} size="md" className="text-primary" />
            <Text className="text-primary">{S.people.refresh}</Text>
          </Button>
        </View>
      ) : null}
    </View>
  );

  const empty =
    granted && deviceLoaded && rows.length === 0 ? (
      <View className="min-h-80">
        <EmptyState
          icon={UsersRound}
          title={S.people.emptyTitle}
          body={S.people.emptyBody}
          titleTestID={TestIds.people.emptyTitle}
          action={{
            label: S.people.addByPhone,
            onPress: addByPhone,
            testID: TestIds.people.emptyAdd,
          }}
        />
      </View>
    ) : null;
  // With no one listed, "Add by phone number" is already in the content: in the empty state (not
  // drawn while the skeleton rows show) or on the contacts card, which the web always has.
  const addInContent =
    rows.length === 0 &&
    (hasPermissionCard(permission.status) || (empty !== null && !showChecking));

  return (
    <View testID={TestIds.people.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: S.people.title }} />
      <PeopleList
        rows={visible}
        checking={showChecking}
        highlightedKey={highlight}
        header={header}
        footer={footer}
        empty={empty}
        refreshing={granted ? refreshing : undefined}
        onRefresh={granted ? () => void refresh() : undefined}
        renderTrailing={inviteButton}
      />
      {addInContent ? null : (
        <Fab
          accessibilityLabel={S.people.addLabel}
          testID={TestIds.people.addButton}
          onPress={addByPhone}
        />
      )}
    </View>
  );
}

/** "Invite" on people who are not on Karyavali yet. */
function inviteButton(row: PersonRow): React.ReactNode {
  if (row.onKaryavali) return null;
  return (
    <Button
      variant="link"
      testID={TestIds.peopleInvite(row.match?.personId ?? row.phoneE164)}
      accessibilityLabel={fmt(MS.invite.inviteLabel, { name: row.displayName })}
      onPress={() => void shareInvite({ kind: 'general' })}
    >
      <Text>{MS.invite.inviteButton}</Text>
    </Button>
  );
}

/** Browsers have no address book: no settings to open. */
const WEB = Platform.OS === 'web';

/** The contacts card shows, with its "Add by phone number", until contacts are allowed. */
const hasPermissionCard = (status: string) => status === 'undetermined' || status === 'denied';

function PermissionCard({
  status,
  canAskAgain,
  onAllow,
  onAddByPhone,
  hasPhoneNames,
}: {
  status: string;
  canAskAgain: boolean;
  onAllow(): void;
  onAddByPhone(): void;
  /** Web: one of the person's phones saved contact names. */
  hasPhoneNames: boolean;
}) {
  const pid = useAuthStore((s) => s.pid);
  if (!hasPermissionCard(status)) return null;
  const denied = status === 'denied';
  // Android "Don't ask again": the system will not show the dialog, so offer Settings.
  const settingsInstead = !denied && !canAskAgain;
  const openSettings = () => openSystemSettings();
  const title = WEB
    ? hasPhoneNames
      ? S.web.contactsSynced
      : S.web.contactsTitle
    : denied
      ? S.people.deniedTitle
      : S.people.notAskedTitle;
  const body = WEB
    ? hasPhoneNames
      ? S.web.contactsSyncedBody
      : S.web.contactsBody
    : denied
      ? S.people.deniedBody
      : S.people.notAskedBody;
  const addByPhone: CalloutAction = {
    label: S.people.addByPhone,
    testID: TestIds.people.addByPhone,
    onPress: onAddByPhone,
  };
  const actions: CalloutAction[] = denied
    ? [
        { ...addByPhone, primary: true },
        ...(canPickContacts()
          ? [
              {
                label: S.web.pickContacts,
                testID: TestIds.people.pickContacts,
                onPress: () => pid && void addFromContactPicker(pid),
              },
            ]
          : []),
        ...(WEB
          ? []
          : [
              {
                label: S.people.openSettings,
                testID: TestIds.people.openSettings,
                onPress: openSettings,
              },
            ]),
      ]
    : [
        settingsInstead
          ? {
              label: S.people.openSettings,
              testID: TestIds.people.openSettings,
              onPress: openSettings,
              primary: true,
            }
          : {
              label: S.people.allow,
              testID: TestIds.people.allowContacts,
              onPress: onAllow,
              primary: true,
            },
        addByPhone,
      ];
  // No icon: the body keeps the full width, so the P3 text stays within two lines (KD-27).
  return (
    <Callout testID={TestIds.people.permissionCard} title={title} actions={actions}>
      {body}
    </Callout>
  );
}
