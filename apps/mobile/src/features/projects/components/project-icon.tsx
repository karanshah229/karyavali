import * as React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { readableOn } from '@/theme/color';
import { colors as palette, TAG_NAMES, type TagName } from '@/theme/tokens';

import { PS } from '../strings';

/** Project icon colours: the 9 tag hues plus 3 brand shades (design-tokens.md §2.6). */
export const PROJECT_COLORS = [...TAG_NAMES, 'brand', 'navy', 'sky'] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];

const BRAND: Record<'brand' | 'navy' | 'sky', { light: string; dark: string }> = {
  brand: { light: '#0062C4', dark: '#4DA3FF' },
  navy: { light: '#1E3A8A', dark: '#93B4FF' },
  sky: { light: '#0B6FA4', dark: '#6CC4F0' },
};

/** Fill colour of a project icon for the current scheme. Unknown/none → brand. */
export function projectFill(color: string | null | undefined, scheme: 'light' | 'dark'): string {
  if (color && (TAG_NAMES as readonly string[]).includes(color)) {
    const key = `tag${color.charAt(0).toUpperCase()}${color.slice(1)}Fg` as const;
    return palette[scheme][key as `tag${Capitalize<TagName>}Fg`];
  }
  const brand = BRAND[(color as keyof typeof BRAND) ?? 'brand'] ?? BRAND.brand;
  return brand[scheme];
}

export function projectColorName(color: ProjectColor): string {
  return PS.colours[color];
}

/** Two letters for the tile: "Personal" → "PE", "Home setup" → "HS". */
export function projectInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

type ProjectIconProps = {
  name: string;
  color?: string | null;
  avatar?: string | null;
  /** 40 in rows, 72 in the New project preview, 24 in the nav title. */
  size?: number;
};

/**
 * Rounded-square project icon (radius 10, distinguishes projects from people): colour fill with
 * an emoji or 1–2 letters in white or near-black, whichever has more contrast. Decorative: the
 * project name is always next to it. The letters are a fixed-size badge: they do not follow the
 * system font size (allowlisted in maestro/a11y-allowlist.json).
 */
export function ProjectIcon({ name, color, avatar, size = 40 }: ProjectIconProps) {
  const { colorScheme } = useColorScheme();
  const fill = projectFill(color, colorScheme);
  const fg = readableOn(fill);
  const letters = avatar?.trim() ? avatar.trim() : projectInitials(name);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size / 4),
        backgroundColor: fill,
      }}
      className="items-center justify-center"
    >
      <Text
        testID={TestIds.projectsList.iconLetters}
        allowFontScaling={false}
        style={{ color: fg, fontSize: Math.round(size * 0.4), lineHeight: Math.round(size * 0.5) }}
        className="font-semibold"
      >
        {letters}
      </Text>
    </View>
  );
}
