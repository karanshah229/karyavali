import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { BoardColumn } from '@/data';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { BS } from '../strings';
import { StatusIcon } from './meta-icons';

type StatusStripProps = {
  groups: readonly BoardColumn[];
  current: number;
  onSelect(index: number): void;
  /** Index of the column under the finger while dragging (highlighted), or -1. */
  dragTarget?: number;
  /** M3: while a Linked task is lifted, the statuses it can go to (others dim); null = none. */
  dimmedIds?: ReadonlySet<string> | null;
};

/**
 * Status strip (ux-spec J3 Board view): type icon + name + count per status; tap scrolls to the
 * column. The current column is bold with an underline (not colour alone). Role tab + selected.
 */
export function StatusStrip({
  groups,
  current,
  onSelect,
  dragTarget = -1,
  dimmedIds = null,
}: StatusStripProps) {
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = React.useRef<number[]>([]);

  React.useEffect(() => {
    const x = offsets.current[current];
    if (x != null) scrollRef.current?.scrollTo({ x: Math.max(0, x - 16), animated: true });
  }, [current]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      role="tablist"
      accessibilityLabel={BS.status.statusesLabel}
      contentContainerClassName="gap-1 px-2"
      className="grow-0 border-b border-border"
    >
      {groups.map((g, i) => {
        const selected = i === current;
        const count = g.tasks.length;
        return (
          <Pressable
            key={g.column.id}
            testID={TestIds.board.stripItem(g.column.id)}
            onLayout={(e) => {
              offsets.current[i] = e.nativeEvent.layout.x;
            }}
            onPress={() => onSelect(i)}
            role="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={fmt(count === 1 ? BS.status.stripOne : BS.status.strip, {
              status: g.column.name,
              n: count,
            })}
            className={cn(
              'min-h-12 flex-row items-center gap-1.5 border-b-2 px-3',
              selected ? 'border-primary' : 'border-transparent',
              dragTarget === i && 'rounded-md bg-primary-tint',
              dimmedIds && !dimmedIds.has(g.column.id) && 'opacity-40',
            )}
          >
            <StatusIcon category={g.column.category} size={16} />
            <Text
              variant="subhead"
              className={cn(selected ? 'font-semibold' : 'text-muted-foreground')}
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
