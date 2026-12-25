import { Check } from 'lucide-react-native';
import * as React from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Icon, scaledIconSize } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

/**
 * The round tick mark of a task while selecting (KD-48): in the place of the completion circle,
 * or at the top right of a Board card. Only a picture: the whole row is the button and says
 * "checked", and square boxes stay for Checklist.
 */
export function SelectTick({
  ticked,
  testID,
  /** The 48 leading column of a row; without it only the mark itself. */
  column,
}: {
  ticked: boolean;
  testID?: string;
  column?: boolean;
}) {
  const px = scaledIconSize(24, useWindowDimensions().fontScale);
  const mark = (
    <View
      testID={testID}
      style={{ width: px, height: px }}
      className={cn(
        'items-center justify-center rounded-pill border-2',
        ticked ? 'border-primary bg-primary' : 'border-input',
      )}
    >
      {ticked ? (
        <Icon as={Check} size={Math.round(px * 0.62)} className="text-primary-foreground" />
      ) : null}
    </View>
  );
  return (
    <View
      pointerEvents="none"
      className={column ? 'size-12 items-center justify-center' : undefined}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {mark}
    </View>
  );
}
