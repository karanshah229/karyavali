import * as React from 'react';
import { StyleSheet, View } from 'react-native';

import { cn } from '@/lib/utils';

/** Where a row sits in its group: decides the rounded corners and the hairline above it. */
export type GroupPosition = 'only' | 'first' | 'middle' | 'last';

/** Position of a row from whether a row of the same group sits before and after it. */
export function groupPosition(hasPrev: boolean, hasNext: boolean): GroupPosition {
  if (hasPrev) return hasNext ? 'middle' : 'last';
  return hasNext ? 'first' : 'only';
}

/** Position of item `index` in a list of `length` rows that form one group. */
export function groupPositionAt(index: number, length: number): GroupPosition {
  return groupPosition(index > 0, index < length - 1);
}

const SEPARATOR = { height: StyleSheet.hairlineWidth };

/**
 * One row's slot in an inset rounded group (design-tokens §7.1, decisions O1 and O2), for
 * virtualised lists where the rows of a group are separate list items: 16 gutter, `--card` fill,
 * the top corners rounded on the first row and the bottom corners on the last (radius 16), and
 * an inset hairline above every row but the first. The row inside draws no separator and no
 * horizontal margin of its own.
 *
 * `inset` is where the hairline starts, from the group's left edge: the row's text column (after
 * the leading circle, icon or avatar), so the line runs under the text, not under the icons.
 * Leave it out when the row draws the hairline itself: `ListGroupItem` (list-row.tsx) shares this
 * slot, and its `ListRow` draws the line from its own text column, which grows with the text.
 */
export function GroupItem({
  position,
  inset,
  inGroup,
  className,
  testID,
  children,
}: {
  position: GroupPosition;
  inset?: number;
  /**
   * The row sits in a `RowGroup`, which draws the gutter, fill and corners for all its rows; the
   * item only draws the hairline.
   */
  inGroup?: boolean;
  className?: string;
  testID?: string;
  children: React.ReactNode;
}) {
  const first = position === 'only' || position === 'first';
  const last = position === 'only' || position === 'last';
  return (
    <View
      testID={testID}
      className={cn(
        !inGroup && 'mx-gutter overflow-hidden bg-card',
        !inGroup && first && 'rounded-t-group',
        !inGroup && last && 'rounded-b-group',
        className,
      )}
    >
      {first || inset === undefined ? null : (
        <View
          className="bg-border"
          style={[SEPARATOR, { marginLeft: inset }]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        />
      )}
      {children}
    </View>
  );
}

/**
 * One inset rounded group for rows that are not virtualised (the Calendar agenda): 16 gutter,
 * `--card` fill and radius 16 drawn once for the whole group, so no seam can open between rows
 * whose heights fall between device pixels (large text). Its rows are `GroupItem`s with `inGroup`,
 * which draw only the inset hairline.
 */
export function RowGroup({ testID, children }: { testID?: string; children: React.ReactNode }) {
  return (
    <View testID={testID} className="mx-gutter overflow-hidden rounded-group bg-card">
      {children}
    </View>
  );
}
