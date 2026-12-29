import { FlashList } from '@shopify/flash-list';
import * as React from 'react';
import { View } from 'react-native';

import { GROUP_HEADER_INSET, ListGroupItem } from '@/components/list-row';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';
import { cn } from '@/lib/utils';

import { PersonRowView } from './person-row';
import { groupRows, type PersonRow } from '../domain/people';

type ListItem =
  | { type: 'section'; key: string; title: string; count: number; testID: string }
  | { type: 'skeleton'; key: string }
  | { type: 'checking'; key: string }
  | { type: 'person'; key: string; row: PersonRow };

export type PeopleListProps = {
  /** Sorted by name (`sortByName`). */
  rows: PersonRow[];
  /** Matching in progress: "On Karyavali" shows skeleton rows (ux-spec P3 Loading). */
  checking?: boolean;
  onPressRow?: (row: PersonRow) => void;
  /** Picker mode (M2 assignment): keys of selected rows (E.164). */
  selectedKeys?: ReadonlySet<string>;
  highlightedKey?: string | null;
  header?: React.ReactElement | null;
  footer?: React.ReactElement | null;
  empty?: React.ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Trailing control per row (P3 "Invite" on Not-on-Karyavali rows); a stable function. */
  renderTrailing?: (row: PersonRow) => React.ReactNode;
};

/** Builds the flat list from sorted rows: section header, rows (or skeletons while checking), next section. */
export function buildPeopleItems(rows: PersonRow[], checking: boolean): ListItem[] {
  const { on, notOn } = groupRows(rows);
  const items: ListItem[] = [];
  if (checking || on.length > 0) {
    items.push({
      type: 'section',
      key: 'on',
      title: S.people.sectionOn,
      count: on.length,
      testID: TestIds.people.sectionOn,
    });
    if (checking && on.length === 0) {
      items.push({ type: 'checking', key: 'checking' });
      for (let i = 0; i < 3; i += 1) items.push({ type: 'skeleton', key: `skeleton-${i}` });
    }
    for (const row of on) items.push({ type: 'person', key: row.phoneE164, row });
  }
  if (notOn.length > 0) {
    items.push({
      type: 'section',
      key: 'not-on',
      title: S.people.sectionNotOn,
      count: notOn.length,
      testID: TestIds.people.sectionNotOn,
    });
    for (const row of notOn) items.push({ type: 'person', key: row.phoneE164, row });
  }
  return items;
}

/**
 * People list (P3), reusable as the M2 people picker: pass `onPressRow` and `selectedKeys`.
 * Virtualised (FlashList): address books can hold thousands of numbers.
 */
export function PeopleList({
  rows,
  checking = false,
  onPressRow,
  selectedKeys,
  highlightedKey,
  header,
  footer,
  empty,
  refreshing,
  onRefresh,
  renderTrailing,
}: PeopleListProps) {
  const items = React.useMemo(() => buildPeopleItems(rows, checking), [rows, checking]);
  // The same object while nothing changed: a new one draws every row on screen again.
  const marks = React.useMemo(
    () => ({ selectedKeys, highlightedKey }),
    [selectedKeys, highlightedKey],
  );
  return (
    <FlashList
      testID={TestIds.people.list}
      data={items}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.type}
      extraData={marks}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      ListEmptyComponent={empty}
      // KD-71: rows change height while contacts load (more at large text). Keeping the "visible"
      // row in place then scrolled the header (Groups, search) off a list nobody had touched.
      maintainVisibleContentPosition={{ disabled: true }}
      refreshing={refreshing}
      onRefresh={onRefresh}
      renderItem={({ item, index }) => {
        // Skeleton and person rows sit in an inset rounded group under their section header.
        const inGroup = (i: number) => {
          const type = items[i]?.type;
          return type === 'person' || type === 'skeleton';
        };
        const position = { first: !inGroup(index - 1), last: !inGroup(index + 1) };
        switch (item.type) {
          case 'section':
            return (
              <Text
                testID={item.testID}
                variant="section"
                role="heading"
                className={cn(GROUP_HEADER_INSET, 'pb-stack pt-groups')}
              >
                {`${item.title} (${item.count})`}
              </Text>
            );
          case 'checking':
            return (
              <Text
                testID={TestIds.people.checking}
                variant="muted"
                className={cn(GROUP_HEADER_INSET, 'pb-stack')}
                accessibilityLiveRegion="polite"
              >
                {S.people.checking}
              </Text>
            );
          case 'skeleton':
            return (
              <ListGroupItem {...position}>
                <View
                  testID={TestIds.people.skeleton}
                  className="min-h-14 flex-row items-center gap-3 px-gutter py-2"
                >
                  <Skeleton className="size-10 rounded-pill" />
                  <Skeleton className="h-4 flex-1" />
                </View>
              </ListGroupItem>
            );
          case 'person':
            return (
              <ListGroupItem {...position}>
                <PersonRowView
                  row={item.row}
                  onPress={onPressRow}
                  selected={selectedKeys ? selectedKeys.has(item.row.phoneE164) : undefined}
                  highlighted={highlightedKey === item.row.phoneE164}
                  renderTrailing={renderTrailing}
                />
              </ListGroupItem>
            );
        }
      }}
    />
  );
}
