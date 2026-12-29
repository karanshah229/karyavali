/**
 * FlashList for tests that count work (KD-97): shows a window of rows like the real one, and draws
 * a row again under the same conditions as FlashList 2's ViewHolder (the item, `extraData` or
 * `renderItem` changed). The header, footer and empty slot are drawn as usual.
 */
import * as React from 'react';
import { View } from 'react-native';
import { create } from 'zustand';

/** Rows drawn at a time: a phone screen and what FlashList keeps ready around it. */
export const WINDOW = 16;

/** Where the list is scrolled to. */
export const useListWindow = create<{ start: number }>()(() => ({ start: 0 }));

type Item = unknown;
type Props = {
  data: readonly Item[];
  renderItem(info: { item: Item; index: number; extraData?: unknown }): React.ReactElement | null;
  keyExtractor(item: Item, index: number): string;
  extraData?: unknown;
  testID?: string;
  ListHeaderComponent?: React.ReactElement | null;
  ListFooterComponent?: React.ReactElement | null;
  ListEmptyComponent?: React.ReactElement | null;
};

const Cell = React.memo(function Cell({
  item,
  index,
  extraData,
  renderItem,
}: { item: Item; index: number } & Pick<Props, 'extraData' | 'renderItem'>) {
  return <View>{renderItem({ item, index, extraData })}</View>;
});

export function FlashList(props: Props) {
  const start = useListWindow((s) => s.start);
  const { data, renderItem, keyExtractor, extraData } = props;
  return (
    <View testID={props.testID}>
      {props.ListHeaderComponent}
      {data.length === 0 ? props.ListEmptyComponent : null}
      {data.slice(start, start + WINDOW).map((item, i) => (
        <Cell
          key={keyExtractor(item, start + i)}
          item={item}
          index={start + i}
          extraData={extraData}
          renderItem={renderItem}
        />
      ))}
      {props.ListFooterComponent}
    </View>
  );
}
