import * as React from 'react';

import { ListRow } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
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
  /** Extra control at the end (P3 "Invite", M2a). Keep it the same function between renders. */
  renderTrailing?: (row: PersonRow) => React.ReactNode;
};

/** Person row (ux-spec §9.4). Neutral dormant marker: dashed ring + "Not on Karyavali yet". */
export const PersonRowView = React.memo(function PersonRowView({
  row,
  onPress,
  selected,
  highlighted,
  renderTrailing,
}: PersonRowViewProps) {
  const subtitle = [row.numberLabel, row.onKaryavali ? null : S.common.notOnKaryavali]
    .filter((part) => !!part)
    .join(' · ');
  return (
    <ListRow
      testID={TestIds.people.row(row.phoneE164)}
      avatar={
        <PersonAvatar name={row.displayName} uri={row.avatarUrl} dormant={!row.onKaryavali} />
      }
      title={row.displayName}
      subtitle={subtitle || null}
      onPress={onPress ? () => onPress(row) : undefined}
      selected={onPress ? selected : undefined}
      selectionRole="checkbox"
      accessibilityLabel={personLabel(row)}
      // The trailing button ("Invite") stays its own screen-reader element next to the person.
      trailing={renderTrailing?.(row)}
      className={cn(highlighted && 'bg-primary-tint')}
    />
  );
});
