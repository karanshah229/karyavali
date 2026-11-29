import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { readableOn } from '@/theme/color';

import { PS } from '../strings';
import { PROJECT_COLORS, projectColorName, projectFill, type ProjectColor } from './project-icon';

type Props = {
  value: string | null | undefined;
  onChange(color: ProjectColor): void;
  testID?: (color: string) => string;
};

/** 12 project colours as swatches with names for screen readers (J2, J5). 48 dp targets. */
export function ProjectColorPicker({ value, onChange, testID }: Props) {
  const { colorScheme } = useColorScheme();
  const current = value ?? 'brand';
  return (
    <View
      role="radiogroup"
      accessibilityLabel={PS.newProject.icon}
      className="flex-row flex-wrap justify-center gap-1"
    >
      {PROJECT_COLORS.map((c) => {
        const selected = c === current;
        const fill = projectFill(c, colorScheme);
        return (
          <Pressable
            key={c}
            testID={testID?.(c)}
            onPress={() => onChange(c)}
            role="radio"
            accessibilityLabel={fmt(PS.newProject.colour, { name: projectColorName(c) })}
            accessibilityState={{ checked: selected }}
            className="size-12 items-center justify-center"
          >
            <View
              style={{ backgroundColor: fill }}
              className={cn(
                'size-9 items-center justify-center rounded-full',
                selected && 'border-2 border-foreground',
              )}
            >
              {selected ? <Check size={16} color={readableOn(fill)} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
