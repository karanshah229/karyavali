import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { Pressable, type Insets } from 'react-native';

import { PressableLabel, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * React Native Reusables `Button`, adapted for Karyavali (native only, no web classes):
 * - every size reaches a 48 dp touch target (ux-spec §17), with hit slop where the visual is
 *   smaller;
 * - `min-h`, not `h`, so labels wrap and the button grows at 200 % font scale;
 * - destructive text uses `--destructive-foreground` (dark mode needs dark text on red).
 */
const buttonVariants = cva(
  'group shrink-0 flex-row items-center justify-center gap-2 rounded-control',
  {
    variants: {
      variant: {
        default: 'bg-primary active:opacity-90',
        destructive: 'bg-destructive active:opacity-90',
        outline: 'border border-input bg-card active:bg-accent',
        secondary: 'bg-secondary active:bg-accent',
        ghost: 'active:bg-accent',
        link: '',
      },
      size: {
        default: 'min-h-12 px-4 py-2',
        sm: 'min-h-10 gap-1.5 px-3 py-1',
        lg: 'min-h-12 px-6 py-3',
        icon: 'h-12 w-12',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

const buttonTextVariants = cva(
  // shrink-0, not shrink: see text.tsx (labels were clipped to their first words on Android).
  'shrink-0 text-center ios:text-label-ios android:text-label-android text-foreground',
  {
    variants: {
      variant: {
        default: 'text-primary-foreground',
        destructive: 'text-destructive-foreground',
        outline: 'text-foreground',
        secondary: 'text-secondary-foreground',
        ghost: 'text-foreground',
        link: 'text-primary group-active:underline',
      },
      size: {
        default: '',
        sm: '',
        lg: 'ios:text-headline-ios android:text-label-android',
        icon: '',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

type ButtonProps = React.ComponentProps<typeof Pressable> &
  React.RefAttributes<React.ComponentRef<typeof Pressable>> &
  VariantProps<typeof buttonVariants>;

/** Extra hit area so small buttons still reach 48 dp. A `hitSlop` prop overrides it. */
const HIT_SLOP: Record<NonNullable<ButtonProps['size']>, Insets | undefined> = {
  default: undefined,
  sm: { top: 4, bottom: 4 },
  lg: undefined,
  icon: undefined,
};

function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <PressableLabel>
        <Pressable
          className={cn(
            props.disabled && 'opacity-40',
            buttonVariants({ variant, size }),
            className,
          )}
          role="button"
          accessibilityState={{ disabled: !!props.disabled }}
          hitSlop={HIT_SLOP[size ?? 'default']}
          {...props}
        />
      </PressableLabel>
    </TextClassContext.Provider>
  );
}

export { Button, buttonTextVariants, buttonVariants };
export type { ButtonProps };
