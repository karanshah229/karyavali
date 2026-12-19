import * as React from 'react';
import { View } from 'react-native';

import { ListRow } from '@/components/list-row';

/** A labelled switch row (48 dp, whole row toggles), as in T16: a `ListRow` with its switch slot. */
export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  testID,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange(next: boolean): void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <ListRow
      testID={testID}
      title={label}
      subtitle={hint}
      switch={{ checked: value, onCheckedChange: onChange }}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityHint={hint}
    />
  );
}

/** A thin determinate progress bar (P11 status row, P13 step 7). */
export function ProgressBar({ value, testID }: { value: number; testID?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      testID={testID}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View className="h-full rounded-full bg-primary" style={{ width: `${pct * 100}%` }} />
    </View>
  );
}
