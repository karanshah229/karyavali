import * as React from 'react';
import { Platform } from 'react-native';

import { Text } from '@/components/ui/text';

/**
 * Navigation-bar title as app text, so it follows the system font size (ux-spec §17: titles scale
 * to 200 %; the native toolbar title stays fixed on Android). One line, truncated; screen readers
 * get the full title.
 */
export function HeaderTitle({ children }: { children: string }) {
  return (
    <Text
      // iOS inline title: headline (17 semibold). Android top app bar: title-large (22).
      variant={Platform.OS === 'android' ? 'title3' : 'headline'}
      role="heading"
      numberOfLines={1}
      accessibilityLabel={children}
      className="shrink"
    >
      {children}
    </Text>
  );
}

/** For `screenOptions.headerTitle`. */
export function renderHeaderTitle({ children }: { children: string }) {
  return <HeaderTitle>{children}</HeaderTitle>;
}
