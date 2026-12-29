import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { BS } from '../strings';

type StatusStripProps = {
  /** The columns: Statuses, or projects in My Tasks (KD-68). */
  groups: readonly { column: { id: string; name: string }; tasks: readonly unknown[] }[];
  current: number;
  onSelect(index: number): void;
  /** Index of the column under the finger while dragging (highlighted), or -1. */
  dragTarget?: number;
  /** M3: while a Linked task is lifted, the statuses it can go to (others dim); null = none. */
  dimmedIds?: ReadonlySet<string> | null;
  /** What the columns are, for screen readers. */
  label?: string;
  itemTestID?(columnId: string): string;
};

/**
 * Status strip (ux-spec J3 Board view): name + count per status (D5: no type icon); tap scrolls to the
 * column. The current column is bold with an underline (not colour alone). Role tab + selected.
 *
 * Selected-state logic matches SegmentedControl (KD-10.9): selected label semibold `--foreground`,
 * the others `--muted-foreground`. The strip has no selected fill (the 2 pt `--primary` underline
 * marks it), so nothing in it can sit darker than the screen in dark mode (audit P5); the drag
 * target's `--primary-tint` is lighter than `--background` in dark.
 */
export function StatusStrip({
  groups,
  current,
  onSelect,
  dragTarget = -1,
  dimmedIds = null,
  label = BS.status.statusesLabel,
  itemTestID = TestIds.board.stripItem,
}: StatusStripProps) {
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = React.useRef<number[]>([]);

  React.useEffect(() => {
    const x = offsets.current[current];
    if (x != null) scrollRef.current?.scrollTo({ x: Math.max(0, x - 16), animated: true });
  }, [current]);

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      role="tablist"
      accessibilityLabel={label}
      contentContainerClassName="gap-1 px-2"
      className="grow-0 border-b border-border"
    >
      {groups.map((g, i) => {
        const selected = i === current;
        const count = g.tasks.length;
        return (
          <Pressable
            key={g.column.id}
            testID={itemTestID(g.column.id)}
            onLayout={(e) => {
              offsets.current[i] = e.nativeEvent.layout.x;
            }}
            onPress={() => onSelect(i)}
            role="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={plural(
              count,
              { one: BS.status.stripOne, other: BS.status.strip },
              { status: g.column.name },
            )}
            className={cn(
              'min-h-12 flex-row items-center gap-1.5 border-b-2 px-3',
              selected ? 'border-primary' : 'border-transparent',
              dragTarget === i && 'rounded-control bg-primary-tint',
              dimmedIds && !dimmedIds.has(g.column.id) && 'opacity-40',
            )}
          >
            <Text
              variant="subhead"
              className={cn(selected ? 'font-semibold text-foreground' : 'text-muted-foreground')}
            >
              {g.column.name}
            </Text>
            <View>
              <Text variant="subhead" className="text-muted-foreground">
                {count}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
