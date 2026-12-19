import * as React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * A labelled text field on a grouped-list screen (audit P13): the label is set like a group
 * header (`section` style, at the row text inset), 8 above the field, and the help or error text
 * under it at the same inset, so labels and headers line up down the screen.
 */
export function FormField({
  label,
  help,
  children,
  className,
}: {
  label: string;
  help?: string | null;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('gap-stack', className)}>
      <Text variant="section" role="heading" className="px-gutter">
        {label}
      </Text>
      {children}
      {help ? (
        <Text variant="footnote" className="px-gutter text-muted-foreground">
          {help}
        </Text>
      ) : null}
    </View>
  );
}
