import { CopyCheck } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions } from 'react-native';

import { BAR_STACK_AT } from '@/components/search-filter-bar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import { BKS } from '../strings';

/** Windows from this width have a Select button (tablets, desktops, a phone browser on its side). */
export const SELECT_BUTTON_AT = 600;

/**
 * "Select" after filter and sort (`SearchFilterBar` `trailing`), on wide layouts only: phones hold
 * a task instead (owner decision, KD-48).
 */
export function SelectButton({ place, onPress }: { place: string; onPress(): void }) {
  const { width, fontScale } = useWindowDimensions();
  if (width < SELECT_BUTTON_AT) return null;
  return (
    <Pressable
      testID={TestIds.bulk.selectButton(place)}
      onPress={onPress}
      role="button"
      accessibilityLabel={BKS.select}
      accessibilityHint={BKS.selectHint}
      className="h-12 min-w-12 flex-row items-center justify-center gap-2 rounded-control border border-border bg-card px-3 active:bg-accent"
    >
      <Icon as={CopyCheck} size="md" className="text-foreground" />
      {fontScale < BAR_STACK_AT || width >= 768 ? (
        <Text variant="subhead" className="font-semibold" numberOfLines={1}>
          {BKS.select}
        </Text>
      ) : null}
    </Pressable>
  );
}
