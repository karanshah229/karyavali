import { Stack, useFocusEffect } from 'expo-router';
import { BellOff, BellRing, Settings2 } from 'lucide-react-native';
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { PUSH_CATEGORIES, REMINDER_LEADS, type ReminderLead } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { fmt } from '@/i18n';
import { openNotificationSettings } from '@/lib/notify-native';
import { openSystemSettings } from '@/lib/system-settings';

import { DigestSection } from '../components/digest-section';
import { deviceClock, saveDigest, savePushPref, saveReminderLead, usePrefs } from '../data/prefs';
import { readPermission } from '../data/push';
import { reminderHourLabel } from '../domain/push-logic';
import { openPriming } from '../priming';
import { useNotifyLocal } from '../stores/notify-local';
import { NS } from '../strings';

const LEAD_TEST_KEY: Record<ReminderLead, 'at-time' | '1h' | '1d'> = {
  at_time: 'at-time',
  '1h': '1h',
  '1d': '1d',
};

/**
 * P7 Notifications (ux-spec 12.11): which updates send a push. Per account (prefs/main), saved at
 * once (offline too). Switches stay usable when the system permission is off.
 */
export function NotificationsScreen() {
  const { prefs } = usePrefs();
  const permission = useNotifyLocal((s) => s.permission);
  const leadMenu = React.useRef<MenuHandle>(null);
  const { uses24h } = deviceClock();

  // Re-read on focus: the user may come back from the system settings.
  useFocusEffect(
    React.useCallback(() => {
      void readPermission();
    }, []),
  );

  return (
    <>
      <Stack.Screen options={{ title: NS.title }} />
      <ScrollView
        testID={TestIds.notifications.screen}
        className="flex-1 bg-background"
        contentContainerClassName="gap-groups p-gutter"
      >
        {permission === 'undetermined' || permission === 'denied' ? (
          <View
            testID={TestIds.notifications.permissionCard}
            className="gap-2 rounded-xl bg-card p-4"
          >
            <View className="flex-row items-center gap-3">
              <Icon
                as={permission === 'denied' ? BellOff : BellRing}
                size={22}
                className="text-primary"
              />
              <Text variant="headline" className="flex-1">
                {permission === 'denied' ? NS.card.deniedTitle : NS.card.askTitle}
              </Text>
            </View>
            <Text variant="muted">
              {permission === 'denied' ? NS.card.deniedBody : NS.card.askBody}
            </Text>
            {permission === 'denied' ? (
              <Button
                variant="secondary"
                className="mt-1 self-start"
                testID={TestIds.notifications.openSettings}
                onPress={() => openSystemSettings()}
              >
                <Text>{NS.card.deniedButton}</Text>
              </Button>
            ) : (
              <Button
                className="mt-1 self-start"
                testID={TestIds.notifications.turnOn}
                onPress={() => openPriming('inbox')}
              >
                <Text>{NS.card.askButton}</Text>
              </Button>
            )}
          </View>
        ) : null}

        <ListSection header={NS.pushSection}>
          {PUSH_CATEGORIES.map((key) => {
            const t = NS.toggles[key];
            return (
              <ListRow
                key={key}
                testID={TestIds.notifications.toggle(key)}
                title={t.title}
                subtitle={t.subtitle || null}
                switch={{
                  checked: prefs.push[key],
                  onCheckedChange: (next) => savePushPref(key, next),
                }}
                accessibilityLabel={t.title}
                accessibilityHint={t.subtitle || undefined}
              />
            );
          })}
        </ListSection>

        {prefs.push.reminders ? (
          <ListSection
            header={NS.remindersSection}
            footer={fmt(NS.remindersFootnote, { time: reminderHourLabel(uses24h) })}
          >
            <ListRow
              testID={TestIds.notifications.remindMe}
              title={NS.remindMe}
              value={NS.leads[prefs.reminderLead]}
              navigates
              onPress={() => leadMenu.current?.present()}
            />
          </ListSection>
        ) : null}

        <DigestSection
          digest={prefs.digest ?? { enabled: false, time: '08:00' }}
          uses24h={uses24h}
          onChange={saveDigest}
        />

        {Platform.OS === 'android' ? (
          <ListSection>
            <ListRow
              testID={TestIds.notifications.moreSettings}
              icon={Settings2}
              title={NS.moreSettings}
              navigates
              onPress={openNotificationSettings}
            />
          </ListSection>
        ) : null}

        <Text variant="footnote" className="px-gutter text-center text-muted-foreground">
          {NS.footer}
        </Text>
      </ScrollView>

      <OptionMenu
        ref={leadMenu}
        title={NS.remindMe}
        sections={[
          {
            options: REMINDER_LEADS.map((lead) => ({
              key: lead,
              label: NS.leads[lead],
              checked: prefs.reminderLead === lead,
              testID: TestIds.notifications.remind(LEAD_TEST_KEY[lead]),
            })),
          },
        ]}
        onSelect={(key) => saveReminderLead(key as ReminderLead)}
      />
    </>
  );
}
