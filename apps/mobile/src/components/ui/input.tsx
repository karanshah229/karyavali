import * as React from 'react';
import { TextInput } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { cn } from '@/lib/utils';

/**
 * React Native Reusables `Input`, adapted: 48 dp minimum height, `--input` boundary (≥ 3:1,
 * WCAG 1.4.11), full-strength placeholder colour (the `/50` RNR default fails contrast), and
 * body text that scales with the system font size.
 */
function Input({
  className,
  ...props
}: React.ComponentProps<typeof TextInput> & React.RefAttributes<TextInput>) {
  const { colors } = useColorScheme();
  return (
    <TextInput
      // Explicit: the placeholder: class is not applied on Android, which fell back to a 3.6:1
      // grey. --muted-foreground on --card passes 4.5:1 in both themes (contrast test pair).
      placeholderTextColor={colors.mutedForeground}
      className={cn(
        'min-h-12 w-full min-w-0 flex-row items-center rounded-control border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android placeholder:text-muted-foreground',
        props.editable === false && 'opacity-40',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
