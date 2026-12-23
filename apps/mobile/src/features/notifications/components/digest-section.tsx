import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as React from 'react';
import { Platform } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { TestIds } from '@/constants/test-ids';
import { clockLabel } from '@/features/inbox/domain/digest-line';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { section } from '@/i18n/section';

import { NS } from '../strings';

const D = section(() => NS.digest);

/** 'HH:mm' → a Date today at that time (for the time picker). */
function dateAt(time: string): Date {
  const [h = 8, m = 0] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}

const pad = (n: number) => String(n).padStart(2, '0');
const hmOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * P7 "DAILY SUMMARY" (ux-spec 12A.15): the switch (on by default, KD-42; it controls the Inbox row
 * and the push, not "push only") and, when on, the time (8:00 by default; iOS compact time
 * picker, Android Material time dialog, device 12/24-hour format).
 */
export function DigestSection({
  digest,
  uses24h,
  onChange,
}: {
  digest: { enabled: boolean; time: string };
  uses24h: boolean;
  onChange(changes: { enabled?: boolean; time?: string }): void;
}) {
  const { colors, colorScheme } = useColorScheme();
  const label = clockLabel(digest.time, uses24h) ?? digest.time;
  const toggle = (next: boolean) => onChange({ enabled: next });

  return (
    <ListSection header={D.section} footer={D.footnote} footerTestID={TestIds.digest.footnote}>
      <ListRow
        testID={TestIds.digest.toggle}
        title={D.title}
        subtitle={D.subtitle}
        switch={{ checked: digest.enabled, onCheckedChange: toggle }}
        accessibilityLabel={D.title}
        accessibilityHint={D.subtitle}
      />
      {digest.enabled ? (
        Platform.OS === 'ios' ? (
          <ListRow
            testID={TestIds.digest.time}
            title={D.time}
            accessibilityLabel={fmt(D.timeLabel, { time: label })}
            trailing={
              <DateTimePicker
                value={dateAt(digest.time)}
                mode="time"
                display="compact"
                accentColor={colors.primary}
                themeVariant={colorScheme}
                onValueChange={(_e, picked) => onChange({ time: hmOf(picked) })}
              />
            }
          />
        ) : (
          <ListRow
            testID={TestIds.digest.time}
            title={D.time}
            value={label}
            navigates
            accessibilityLabel={fmt(D.timeLabel, { time: label })}
            onPress={() =>
              DateTimePickerAndroid.open({
                mode: 'time',
                is24Hour: uses24h,
                value: dateAt(digest.time),
                onValueChange: (_e, picked) => onChange({ time: hmOf(picked) }),
              })
            }
          />
        )
      ) : null}
    </ListSection>
  );
}
