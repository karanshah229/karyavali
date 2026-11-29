import * as LabelPrimitive from '@rn-primitives/label';
import { Platform } from 'react-native';

import { cn } from '@/lib/utils';

function Label({
  className,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Text>) {
  const textClass = cn(
    'text-foreground ios:text-subhead-ios android:text-subhead-android font-medium',
    Platform.select({ web: 'leading-none' }),
    className,
  );
  // A field label above an input that carries its own accessibilityLabel: plain text, not a
  // control. A pressable label would be a second, unlabelled-size TalkBack stop that repeats the
  // input's name (WCAG duplicate label, 48 dp target).
  if (!onPress && !onLongPress && !onPressIn && !onPressOut) {
    return (
      <LabelPrimitive.Text
        className={textClass}
        accessible={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        {...props}
      />
    );
  }
  return (
    <LabelPrimitive.Root
      className={cn(
        'flex select-none flex-row items-center gap-2',
        Platform.select({
          web: 'cursor-default leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50 group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50',
        }),
        disabled && 'opacity-50',
      )}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
    >
      <LabelPrimitive.Text className={textClass} {...props} />
    </LabelPrimitive.Root>
  );
}

export { Label };
