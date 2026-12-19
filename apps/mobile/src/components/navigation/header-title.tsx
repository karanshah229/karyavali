import * as React from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { Text } from '@/components/ui/text';

/**
 * Text style of every header title, pushed screens and the project screen alike (audit P15):
 * iOS inline title: headline (17 semibold). Android top app bar: title-large (22). The web
 * follows iOS.
 */
export const HEADER_TITLE_VARIANT = Platform.OS === 'android' ? 'title3' : 'headline';

/**
 * Navigation-bar title as app text, so it follows the system font size (ux-spec §17: titles scale
 * to 200 %; the native toolbar title stays fixed on Android). One line: at large font sizes a
 * title that does not fit next to the header actions shrinks to fit, but never below its size at
 * 100 % ("Project settings" beside Save at 200 %); only then is it truncated. Screen readers get
 * the full title.
 */
export function HeaderTitle({ children }: { children: string }) {
  const { fontScale } = useWindowDimensions();
  return (
    <Text
      variant={HEADER_TITLE_VARIANT}
      role="heading"
      numberOfLines={1}
      adjustsFontSizeToFit={fontScale > 1}
      minimumFontScale={headerTitleMinScale(fontScale)}
      accessibilityLabel={children}
      className="shrink"
    >
      {children}
    </Text>
  );
}

/** Smallest shrink factor for the title: back to (not below) its 100 % size. */
export function headerTitleMinScale(fontScale: number): number {
  return fontScale > 1 && Number.isFinite(fontScale) ? 1 / fontScale : 1;
}

/** For `screenOptions.headerTitle`. */
export function renderHeaderTitle({ children }: { children: string }) {
  return <HeaderTitle>{children}</HeaderTitle>;
}
