import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, RefreshCw, UserPlus, UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ErrorLine } from '@/components/error-line';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useGroups } from '@/data/groups';
import { GS } from '@/features/groups/strings';
import { shareInvite } from '@/features/members/data/invites';
import { MS } from '@/features/members/strings';
import { useIsOnline } from '@/hooks/use-network';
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
import { filterRows } from '../domain/people';
import { usePeopleRows } from '../hooks/use-people';
import { useContactsStore } from '../stores/contacts';

/** P3 People (ux-spec §10): who is on Karyavali, contacts permission in context. */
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
  const visible = filterRows(rows, query);
  const noneOnApp =
    rows.length > 0 && !checking && matchStatus === 'idle' && !rows.some((r) => r.onKaryavali);

  const header = (
    <View className="gap-3 px-4 pb-2 pt-3">
      {/* M3 (12A.17): "Groups" above the search, shown even with 0 groups (where groups are made). */}
      <Pressable
        testID={TestIds.groups.peopleRow}
        onPress={() => router.push('/profile/groups' as never)}
        className="min-h-12 flex-row items-center gap-3 rounded-xl bg-card px-4 py-2 active:bg-accent"
        android_ripple={{ borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={`${GS.row}, ${groupCount}`}
      >
        <Icon as={UsersRound} size={20} className="text-primary" />
        <Text className="flex-1">{GS.row}</Text>
        <Text variant="muted">{String(groupCount)}</Text>
        {Platform.OS === 'ios' ? (
          <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
        ) : null}
      </Pressable>
      {rows.length > 0 ? (
        <Input
          testID={TestIds.people.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder={S.people.search}
          accessibilityLabel={S.people.search}
          autoCorrect={false}
          returnKeyType="search"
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
        <Pressable
          testID={TestIds.people.webNames}
          onPress={() => setWebNames(!webNames)}
          className="min-h-14 flex-row items-center gap-3 rounded-xl bg-card px-4 py-3 active:bg-accent"
          accessibilityRole="switch"
          accessibilityState={{ checked: !!webNames }}
          accessibilityLabel={S.people.webNames}
          accessibilityHint={S.people.webNamesHelp}
        >
          <View className="flex-1 gap-0.5">
            <Text>{S.people.webNames}</Text>
            <Text variant="footnote" className="text-muted-foreground">
              {S.people.webNamesHelp}
            </Text>
          </View>
          <Switch
            checked={!!webNames}
            onCheckedChange={setWebNames}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>
      ) : null}
      {granted && permission.limited ? (
        <Card testID={TestIds.people.limitedRow}>
          <CardContent className="flex-row flex-wrap items-center gap-2">
            <Text className="flex-1">
              {plural(deviceCount, { one: S.people.limitedOne, other: S.people.limited })}
            </Text>
            <Button
              variant="link"
              testID={TestIds.people.chooseMore}
              onPress={() => void chooseMoreContacts()}
            >
              <Text>{S.people.chooseMore}</Text>
            </Button>
          </CardContent>
        </Card>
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
        <Text testID={TestIds.people.noneOnApp} variant="muted">
          {S.people.noneOnApp}
        </Text>
      ) : null}
      {query && visible.length === 0 ? (
        <Text variant="muted" className="py-4 text-center">
          {fmt(S.people.noResults, { q: query.trim() })}
        </Text>
      ) : null}
    </View>
  );

  const footer =
    granted || WEB ? (
      <View className="items-center px-4 py-6">
        <Button variant="ghost" testID={TestIds.people.refresh} onPress={() => void refresh()}>
          <Icon as={RefreshCw} size={18} className="text-primary" />
          <Text className="text-primary">{S.people.refresh}</Text>
        </Button>
      </View>
    ) : null;

  const empty =
    granted && deviceLoaded && rows.length === 0 ? (
      <View className="min-h-80">
        <EmptyState
          icon={UsersRound}
          title={S.people.emptyTitle}
          body={S.people.emptyBody}
          titleTestID={TestIds.people.emptyTitle}
          action={{ label: S.people.addByPhone, onPress: addByPhone }}
        />
      </View>
    ) : null;

  return (
    <View testID={TestIds.people.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: S.people.title,
          headerRight: () => (
            <Button
              variant="ghost"
              size="icon"
              testID={TestIds.people.addButton}
              accessibilityLabel={S.people.addLabel}
              onPress={addByPhone}
            >
              <Icon as={UserPlus} size={22} className="text-primary" />
            </Button>
          ),
        }}
      />
      <PeopleList
        rows={visible}
        checking={checking && online}
        highlightedKey={highlight}
        header={header}
        footer={footer}
        empty={empty}
        refreshing={granted ? refreshing : undefined}
        onRefresh={granted ? () => void refresh() : undefined}
        renderTrailing={(row) =>
          row.onKaryavali ? null : (
            <Button
              variant="link"
              testID={TestIds.peopleInvite(row.match?.personId ?? row.phoneE164)}
              accessibilityLabel={fmt(MS.invite.inviteLabel, { name: row.displayName })}
              onPress={() => void shareInvite({ kind: 'general' })}
            >
              <Text>{MS.invite.inviteButton}</Text>
            </Button>
          )
        }
      />
    </View>
  );
}

/** Browsers have no address book: no settings to open. */
const WEB = Platform.OS === 'web';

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
  if (status !== 'undetermined' && status !== 'denied') return null;
  const denied = status === 'denied';
  // Android "Don't ask again": the system will not show the dialog, so offer Settings.
  const settingsInstead = !denied && !canAskAgain;
  const openSettings = () => openSystemSettings();
  return (
    <Card testID={TestIds.people.permissionCard}>
      <CardContent className="gap-3">
        <Text variant="headline" role="heading">
          {WEB
            ? hasPhoneNames
              ? S.web.contactsSynced
              : S.web.contactsTitle
            : denied
              ? S.people.deniedTitle
              : S.people.notAskedTitle}
        </Text>
        <Text variant="muted">
          {WEB
            ? hasPhoneNames
              ? S.web.contactsSyncedBody
              : S.web.contactsBody
            : denied
              ? S.people.deniedBody
              : S.people.notAskedBody}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {denied ? (
            <>
              <Button testID={TestIds.people.addByPhone} onPress={onAddByPhone}>
                <Text>{S.people.addByPhone}</Text>
              </Button>
              {canPickContacts() ? (
                <Button
                  variant="secondary"
                  testID={TestIds.people.pickContacts}
                  onPress={() => pid && void addFromContactPicker(pid)}
                >
                  <Text>{S.web.pickContacts}</Text>
                </Button>
              ) : null}
              {WEB ? null : (
                <Button
                  variant="secondary"
                  testID={TestIds.people.openSettings}
                  onPress={openSettings}
                >
                  <Text>{S.people.openSettings}</Text>
                </Button>
              )}
            </>
          ) : (
            <>
              {settingsInstead ? (
                <Button testID={TestIds.people.openSettings} onPress={openSettings}>
                  <Text>{S.people.openSettings}</Text>
                </Button>
              ) : (
                <Button testID={TestIds.people.allowContacts} onPress={onAllow}>
                  <Text>{S.people.allow}</Text>
                </Button>
              )}
              <Button variant="secondary" testID={TestIds.people.addByPhone} onPress={onAddByPhone}>
                <Text>{S.people.addByPhone}</Text>
              </Button>
            </>
          )}
        </View>
      </CardContent>
    </Card>
  );
}
