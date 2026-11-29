import * as React from 'react';
import { View } from 'react-native';

import type { Tag } from '@karyavali/shared';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import { tagClasses } from './meta';

/** Tag pill: tinted background + darker text (design-tokens §2.6). The name is always shown. */
export function TagPill({ tag, className }: { tag: Tag; className?: string }) {
  const c = tagClasses(tag.color);
  return (
    <View className={cn('rounded-full px-2.5 py-1', c.bg, className)}>
      <Text variant="footnote" className={cn('font-medium', c.fg)}>
        {tag.name}
      </Text>
    </View>
  );
}

/** Small colour dot for tag rows (the name sits next to it, so colour is never alone). */
export function TagDot({ color }: { color: string | null | undefined }) {
  const c = tagClasses(color);
  return <View className={cn('h-3 w-3 rounded-full border border-input', c.bg)} />;
}
