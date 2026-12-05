import { cssInterop } from 'nativewind';
import * as React from 'react';
import { useWindowDimensions } from 'react-native';

import { TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import type { LucideIcon, LucideProps } from 'lucide-react-native';

type IconProps = LucideProps & {
  as: LucideIcon;
  /**
   * For icons that sit inline with a text label (the + in "Add task", status icons in cards and
   * rows, chip icons): grow with the system font size, capped at 1.5x, so icon and label stay in
   * proportion. Standalone toolbar and header icons leave this off and stay fixed. Uses `size`;
   * a size set through `className` wins.
   */
  scaleWithText?: boolean;
} & React.RefAttributes<LucideIcon>;

/** Largest factor an inline icon grows by with the system font size (orchestrator decision, M2). */
export const MAX_ICON_FONT_SCALE = 1.5;

/** Icon size for a font scale: grows with text, never below the designed size, at most 1.5x. */
export function scaledIconSize(size: number, fontScale: number): number {
  const factor = Number.isFinite(fontScale)
    ? Math.min(Math.max(fontScale, 1), MAX_ICON_FONT_SCALE)
    : 1;
  return Math.round(size * factor);
}

function IconImpl({ as: IconComponent, ...props }: IconProps) {
  return <IconComponent {...props} />;
}

cssInterop(IconImpl, {
  className: {
    target: 'style',
    nativeStyleToProp: {
      height: 'size',
      width: 'size',
    },
  },
});

/**
 * A wrapper component for Lucide icons with Nativewind `className` support via `cssInterop`.
 *
 * This component allows you to render any Lucide icon while applying utility classes
 * using `nativewind`. It avoids the need to wrap or configure each icon individually.
 *
 * @component
 * @example
 * ```tsx
 * import { ArrowRight } from 'lucide-react-native';
 * import { Icon } from '@/registry/components/ui/icon';
 *
 * <Icon as={ArrowRight} className="text-red-500" size={16} />
 * ```
 *
 * @param {LucideIcon} as - The Lucide icon component to render.
 * @param {string} className - Utility classes to style the icon using Nativewind.
 * @param {number} size - Icon size (defaults to 14).
 * @param {boolean} scaleWithText - Grow with the system font size (inline-with-label icons only).
 * @param {...LucideProps} ...props - Additional Lucide icon props passed to the "as" icon.
 */
function Icon({ scaleWithText, ...props }: IconProps) {
  // Only text-scaled icons subscribe to window changes (font size), not every icon in the app.
  return scaleWithText ? <ScaledIcon {...props} /> : <FixedIcon {...props} />;
}

function ScaledIcon({ size = 14, ...props }: Omit<IconProps, 'scaleWithText'>) {
  const { fontScale } = useWindowDimensions();
  return <FixedIcon size={scaledIconSize(Number(size), fontScale)} {...props} />;
}

function FixedIcon({
  as: IconComponent,
  className,
  size = 14,
  ...props
}: Omit<IconProps, 'scaleWithText'>) {
  const textClass = React.useContext(TextClassContext);
  return (
    <IconImpl
      as={IconComponent}
      className={cn('text-foreground', textClass, className)}
      size={size}
      {...props}
    />
  );
}

export { Icon };
