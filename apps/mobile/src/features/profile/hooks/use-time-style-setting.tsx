import { Clock } from 'lucide-react-native';
import * as React from 'react';

import { TIME_STYLES, type TimeStyle } from '@karyavali/shared';

import { ListRow } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
import { TestIds } from '@/constants/test-ids';
import { saveTimeStyle } from '@/features/notifications/data/prefs';
import { formatDateTime, formatTimeAgo, S, useTimeStyle } from '@/i18n';

const HOUR_MS = 3_600_000;
const EXAMPLE = { ago: formatTimeAgo, date: formatDateTime };

/**
 * KD-98, P1 "Show times as": "9 h ago" or "31 Dec 08:20", for the person on all their devices. The
 * examples are the same moment, nine hours before the menu opened.
 */
export function useTimeStyleSetting() {
  const style = useTimeStyle();
  const [open, setOpen] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  const choose = (next: TimeStyle) => {
    if (next !== style) saveTimeStyle(next);
  };

  return {
    row: (
      <ListRow
        key="time-style"
        testID={TestIds.profile.timeStyleRow}
        icon={Clock}
        title={S.profile.timeStyle}
        value={S.profile.timeStyles[style]}
        onPress={() => {
          setNow(Date.now());
          setOpen(true);
        }}
      />
    ),
    elements: (
      <ActionSheet
        open={open}
        onClose={() => setOpen(false)}
        title={S.profile.timeStyle}
        message={S.profile.timeStyleHelp}
        testID={TestIds.profile.timeStyleSheet}
        actions={TIME_STYLES.map((key) => ({
          key,
          label: S.profile.timeStyles[key],
          detail: EXAMPLE[key](now - 9 * HOUR_MS, now),
          checked: key === style,
          testID: TestIds.profile.timeStyleOption(key),
          onPress: () => choose(key),
        }))}
      />
    ),
  };
}
