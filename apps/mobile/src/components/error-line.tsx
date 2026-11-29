import { CircleAlert } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type ErrorLineProps = {
  message: string | null;
  testID?: string;
  className?: string;
  tone?: 'error' | 'muted';
};

/**
 * Inline message under a field: icon + text (never colour alone), announced as a live region
 * (ux-spec O2, O4). Renders nothing when there is no message.
 */
export function ErrorLine({ message, testID, className, tone = 'error' }: ErrorLineProps) {
  if (!message) return null;
  const color = tone === 'error' ? 'text-destructive' : 'text-muted-foreground';
  return (
    <View
      testID={testID}
      className={cn('flex-row items-start gap-2', className)}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      accessibilityLabel={message}
    >
      {tone === 'error' ? (
        <Icon as={CircleAlert} size={18} className={cn('mt-0.5', color)} />
      ) : null}
      <Text variant="subhead" className={cn('flex-1', color)}>
        {message}
      </Text>
    </View>
  );
}
