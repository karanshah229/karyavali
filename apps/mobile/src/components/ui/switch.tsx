import * as SwitchPrimitives from '@rn-primitives/switch';
import { Platform, View } from 'react-native';

import { cn } from '@/lib/utils';

type SwitchProps = React.ComponentProps<typeof SwitchPrimitives.Root>;

function trackClass(checked: boolean, disabled: boolean | null | undefined, className?: string) {
  return cn(
    'flex h-7 w-12 shrink-0 flex-row items-center rounded-pill border border-transparent px-0.5',
    Platform.select({
      web: 'focus-visible:border-ring focus-visible:ring-ring/50 peer inline-flex outline-none transition-all focus-visible:ring-[3px] disabled:cursor-not-allowed',
    }),
    checked ? 'bg-primary' : 'bg-input dark:bg-input/80',
    disabled && 'opacity-50',
    className,
  );
}

function Thumb({ checked, decorative }: { checked: boolean; decorative?: boolean }) {
  // The web primitive's thumb only works inside its root.
  const Part = decorative ? View : SwitchPrimitives.Thumb;
  return (
    <Part
      className={cn(
        'bg-card size-6 rounded-pill shadow-sm shadow-black/20 transition-transform',
        Platform.select({
          web: 'pointer-events-none block ring-0',
        }),
        checked ? 'dark:bg-primary-foreground translate-x-5' : 'dark:bg-foreground translate-x-0',
      )}
    />
  );
}

/** A switch whose row is the control (the row has role switch): hidden from screen readers. */
export function isDecorativeSwitch(
  props: Pick<SwitchProps, 'importantForAccessibility'> & {
    accessibilityElementsHidden?: boolean;
  },
): boolean {
  return (
    props.importantForAccessibility === 'no-hide-descendants' || !!props.accessibilityElementsHidden
  );
}

/**
 * Switch. Inside a row that is itself the accessible switch (pass `accessibilityElementsHidden` /
 * `importantForAccessibility="no-hide-descendants"`), it draws a plain, non-focusable picture: a
 * hidden Pressable was still reported as an extra control labelled "on" (P7). The state is spoken
 * from `accessibilityState` only; the primitive's default "on"/"off" value text doubled it
 * ("On, on" in J21).
 */
function Switch({ className, ...props }: SwitchProps) {
  if (isDecorativeSwitch(props)) {
    return (
      <View
        testID={props.testID}
        className={trackClass(!!props.checked, props.disabled, className)}
        accessible={false}
        focusable={false}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Thumb checked={!!props.checked} decorative />
      </View>
    );
  }
  return (
    <SwitchPrimitives.Root
      className={trackClass(!!props.checked, props.disabled, className)}
      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
      {...(Platform.OS === 'web' ? null : { 'aria-valuetext': '' })}
      {...props}
    >
      <Thumb checked={!!props.checked} />
    </SwitchPrimitives.Root>
  );
}

export { Switch };
