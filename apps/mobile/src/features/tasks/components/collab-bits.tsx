import { Check, OctagonAlert } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { CS } from '../collab-strings';

import type { PersonView } from '../hooks/use-people-directory';

/**
 * Small M2 pieces shared by T3, cards and rows: Blocked badge, progress ring, facepile.
 */

/** Octagon-alert + "Blocked", `--blocked` on `--blocked-tint`, radius 6 (12.4.4). */
export function BlockedBadge({
  count,
  onPress,
  testID,
  compact,
}: {
  count?: number;
  onPress?: () => void;
  testID?: string;
  /** Card/row meta size, hidden from screen readers (the parent label says "Blocked"). */
  compact?: boolean;
}) {
  const body = (
    <View
      className={cn(
        'flex-row items-center gap-1 self-start rounded-[6px] bg-blocked-tint',
        compact ? 'px-1.5 py-0.5' : 'px-2 py-1',
      )}
    >
      <Icon as={OctagonAlert} size={compact ? 12 : 16} scaleWithText className="text-blocked" />
      <Text variant={compact ? 'footnote' : 'subhead'} className="font-medium text-blocked">
        {CS.blocked.badge}
      </Text>
    </View>
  );
  if (!onPress)
    return (
      <View
        testID={testID}
        importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={compact}
      >
        {body}
      </View>
    );
  const n = count ?? 1;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      hitSlop={10}
      className="min-h-12 justify-center"
      accessibilityRole="button"
      accessibilityLabel={plural(n, {
        one: CS.blocked.badgeLabelOne,
        other: CS.blocked.badgeLabel,
      })}
    >
      {body}
    </Pressable>
  );
}

function arcPath(cx: number, cy: number, r: number, start: number, end: number): string {
  const a0 = ((start - 90) * Math.PI) / 180;
  const a1 = ((end - 90) * Math.PI) / 180;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  const large = end - start > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

/**
 * Everyone completes ring (12.4.2): one arc per assignee, done arcs filled `--primary`, the
 * viewer's arc last (clockwise). Closes into a filled check when the task is done.
 */
export function ProgressRing({
  arcs,
  done,
  size = 24,
}: {
  arcs: readonly { done: boolean }[];
  done: boolean;
  size?: number;
}) {
  const { colors } = useColorScheme();
  const stroke = Math.max(2, size / 10);
  const r = (size - stroke) / 2;
  const c = size / 2;
  if (done)
    return (
      <View
        className="items-center justify-center rounded-full bg-primary"
        style={{ width: size, height: size }}
      >
        <Icon as={Check} size={size * 0.65} className="text-primary-foreground" />
      </View>
    );
  const gap = arcs.length > 1 ? 8 : 0;
  const step = 360 / Math.max(1, arcs.length);
  return (
    <Svg width={size} height={size}>
      {arcs.length <= 1 ? (
        <Circle
          cx={c}
          cy={c}
          r={r}
          stroke={colors.mutedForeground}
          strokeWidth={stroke}
          fill="none"
        />
      ) : (
        arcs.map((a, i) => (
          <Path
            key={i}
            d={arcPath(c, c, r, i * step + gap / 2, (i + 1) * step - gap / 2)}
            stroke={a.done ? colors.primary : colors.mutedForeground}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
          />
        ))
      )}
    </Svg>
  );
}

/** Up to 3 overlapping avatars + "+n" (decorative; the parent carries the names). */
export function Facepile({
  people,
  max = 3,
  testID,
}: {
  people: readonly PersonView[];
  max?: number;
  testID?: string;
}) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <View
      testID={testID}
      className="flex-row items-center"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {shown.map((p, i) => (
        <View
          key={p.personId}
          className={cn('rounded-full border-2 border-card', i > 0 && '-ml-2')}
        >
          <PersonAvatar name={p.name} uri={p.avatarUrl} size="sm" dormant={p.dormant} />
        </View>
      ))}
      {more > 0 ? (
        <Text variant="footnote" className="ml-1 text-muted-foreground">
          {`+${more}`}
        </Text>
      ) : null}
    </View>
  );
}
