import { Slot } from '@rn-primitives/slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { Platform, Text as RNText, type Role } from 'react-native';

import { cn } from '@/lib/utils';

/**
 * React Native Reusables `Text`, with Karyavali's type scale (design-tokens.md §4) as variants.
 * iOS uses the iOS text styles, Android the Material 3 roles. Sizes scale with the system font
 * size (allowFontScaling stays on).
 */
// shrink-0: on Android, Yoga can lay a Text out narrower than it measured it when the parent row
// uses gap (and in some stretch cases). The text then wraps inside a box sized for one line and
// its last word is clipped with no ellipsis ("Add task" shows "Add"). A Text that does not shrink
// keeps its measured width; it still wraps to the available width when measured. Opt back in
// with the shrink or flex-1 classes (truncated titles, fill-the-row labels).
const textVariants = cva('shrink-0 text-foreground ios:text-body-ios android:text-body-android', {
  variants: {
    variant: {
      default: '',
      largeTitle: 'ios:text-large-title-ios android:text-large-title-android',
      title1: 'ios:text-title1-ios android:text-title1-android',
      title2: 'ios:text-title2-ios android:text-title2-android',
      title3: 'ios:text-title3-ios android:text-title3-android',
      headline: 'ios:text-headline-ios android:text-headline-android',
      body: '',
      callout: 'ios:text-callout-ios android:text-callout-android',
      subhead: 'ios:text-subhead-ios android:text-subhead-android',
      footnote: 'ios:text-footnote android:text-footnote',
      caption: 'ios:text-caption android:text-caption',
      /** Uppercase, letter-spaced section label ("TODAY · 3"), old-app identity. */
      section:
        'ios:text-caption android:text-caption font-semibold uppercase tracking-wider text-muted-foreground',
      muted: 'ios:text-subhead-ios android:text-subhead-android text-muted-foreground',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

type TextVariantProps = VariantProps<typeof textVariants>;
type TextVariant = NonNullable<TextVariantProps['variant']>;

/** Screen and section titles are headings, so rotor / heading navigation works (ux-spec §17). */
const HEADING: ReadonlySet<TextVariant> = new Set(['largeTitle', 'title1', 'title2', 'title3']);

const TextClassContext = React.createContext<string | undefined>(undefined);

/**
 * True inside a pressable container (Button, AlertDialogAction, …). A label there must never
 * become the touch target itself: NativeWind gives a Text with an `active:` class its own
 * `onPress`, so the Text would swallow the touch and the parent's `onPress` would never fire.
 */
const PressableLabelContext = React.createContext(false);

type TextProps = React.ComponentProps<typeof RNText> &
  React.RefAttributes<RNText> &
  TextVariantProps & {
    asChild?: boolean;
  };

function Text({ className, asChild = false, variant = 'default', ...props }: TextProps) {
  const textClass = React.useContext(TextClassContext);
  const insidePressable = React.useContext(PressableLabelContext);
  const Component = asChild ? Slot : RNText;
  const role: Role | undefined = variant && HEADING.has(variant) ? 'heading' : undefined;
  const passThrough = insidePressable && props.onPress == null && props.onLongPress == null;
  return (
    <Component
      className={cn(textVariants({ variant }), textClass, className)}
      role={role}
      pointerEvents={passThrough ? 'none' : undefined}
      {...props}
    />
  );
}

/**
 * For a text of several words in a box that is only as wide as the text (a link in a row, a chip):
 * on Android such a text can lose its last word ("Voice" for "Voice qzgnf", "just" for "just now").
 * React Native measures it a second time against its own width, rounded down to a whole pixel
 * (TextLayoutManager.createLayout), and then it no longer fits on its one line. A space at the end
 * is measured too, but may hang over the edge, so it is the room that is missing. Better where it is
 * possible: let the text fill the row (flex-1).
 */
function withRoom(text: string): string {
  return Platform.OS === 'android' && text ? `${text} ` : text;
}

/** Marks its children as the label of a pressable (see `PressableLabelContext`). */
function PressableLabel({ children }: { children: React.ReactNode }) {
  return <PressableLabelContext.Provider value={true}>{children}</PressableLabelContext.Provider>;
}

export { PressableLabel, Text, TextClassContext, textVariants, withRoom };
export type { TextProps };
