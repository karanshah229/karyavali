import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';
import { cn } from '@/lib/utils';

import type { PersonRow } from '../domain/people';

/** Screen-reader label (ux-spec §9.4): "Rajesh, not on Karyavali yet". */
export function personLabel(row: PersonRow): string {
  return [
    row.displayName,
    row.numberLabel,
    row.onKaryavali ? null : S.common.notOnKaryavali.toLowerCase(),
  ]
    .filter((part) => !!part)
    .join(', ');
}

type PersonRowViewProps = {
  row: PersonRow;
  onPress?: (row: PersonRow) => void;
  /** Picker mode (M2): shows a check when selected. */
  selected?: boolean;
  highlighted?: boolean;
  /** Extra control at the end (P3 "Invite", M2a). */
  trailing?: React.ReactNode;
};

/** Person row (ux-spec §9.4). Neutral dormant marker: dashed ring + "Not on Karyavali yet". */
export const PersonRowView = React.memo(function PersonRowView({
  row,
  onPress,
  selected,
  highlighted,
  trailing,
}: PersonRowViewProps) {
  const subtitle = [row.numberLabel, row.onKaryavali ? null : S.common.notOnKaryavali]
    .filter((part) => !!part)
    .join(' · ');
  const content = (
    <>
      <PersonAvatar name={row.displayName} uri={row.avatarUrl} dormant={!row.onKaryavali} />
      <View className="flex-1 gap-0.5">
        <Text>{row.displayName}</Text>
        {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
      </View>
      {selected ? <Icon as={Check} size={20} className="text-primary" /> : null}
      {trailing}
    </>
  );
  const className = cn(
    'min-h-14 flex-row items-center gap-3 bg-card px-4 py-2',
    highlighted && 'bg-primary-tint',
  );
  const testID = TestIds.people.row(row.phoneE164);
  if (!onPress && trailing) {
    // The trailing button stays its own screen-reader element next to the person.
    return (
      <View testID={testID} className={className}>
        <View
          className="flex-1 flex-row items-center gap-3"
          accessible
          accessibilityLabel={personLabel(row)}
        >
          <PersonAvatar name={row.displayName} uri={row.avatarUrl} dormant={!row.onKaryavali} />
          <View className="flex-1 gap-0.5">
            <Text>{row.displayName}</Text>
            {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
          </View>
        </View>
        {trailing}
      </View>
    );
  }
  if (!onPress) {
    return (
      <View testID={testID} className={className} accessible accessibilityLabel={personLabel(row)}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      className={cn(className, 'active:bg-accent')}
      onPress={() => onPress(row)}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={personLabel(row)}
    >
      {content}
    </Pressable>
  );
});
