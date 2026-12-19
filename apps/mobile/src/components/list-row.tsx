import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const VALUE_STYLE = { maxWidth: '50%', flexShrink: 1, textAlign: 'right' } as const;
const HAIRLINE_TOP = { borderTopWidth: StyleSheet.hairlineWidth } as const;
/** Font scale from which the value moves under the title (as elsewhere in the app). */
export const STACK_AT = 1.3;

/**
 * Where a row sits in its group. `ListSection` (and `ListGroupItem` in virtualised lists) set it;
 * a row that is not first draws the group's inset hairline above its text column (O2). Outside a
 * group a row is "first and last": no hairline.
 */
type ListPosition = { first: boolean; last: boolean };
const ListPositionContext = React.createContext<ListPosition>({ first: true, last: true });

type ListRowProps = {
  title: string;
  subtitle?: string | null;
  /** Lines the subtitle may take before it ends with "…" (default: all). */
  subtitleLines?: number;
  /** Trailing value text ("System"). Moves under the title at large text. */
  value?: string | null;
  /** Leading icon: `--muted-foreground` at `md` 20 (O4), red on destructive rows. */
  icon?: LucideIcon;
  /** Leading avatar slot (person avatar, group faces), in place of `icon`. */
  avatar?: React.ReactNode;
  /** Switch slot: the whole row is the switch (role switch), the switch itself is decorative. */
  switch?: { checked: boolean; onCheckedChange: (next: boolean) => void };
  /** Extra content under the text (a progress bar). */
  detail?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Navigation rows get a chevron on iOS (ux-spec §15). */
  navigates?: boolean;
  /** Defined = a choice row: shows the check when true, read as a radio (or checkbox). */
  selected?: boolean;
  selectionRole?: 'radio' | 'checkbox';
  destructive?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  /** Trailing control. On a row without `onPress` it stays its own screen-reader element. */
  trailing?: React.ReactNode;
  className?: string;
};

/**
 * Row of a grouped list (design-tokens §7.1, audit P2/P11/P13): 48 minimum, 16 padding, wraps at
 * large text sizes, one accessible element with role button (radio or checkbox for choices,
 * switch with the switch slot). Leading column: icon or avatar; the text column starts after it,
 * and so does the hairline above the row when it is not first in its group.
 */
export function ListRow({
  title,
  subtitle,
  subtitleLines,
  value,
  icon,
  avatar,
  switch: toggle,
  detail,
  onPress,
  onLongPress,
  navigates,
  selected,
  selectionRole = 'radio',
  destructive,
  testID,
  accessibilityLabel,
  accessibilityHint,
  accessibilityActions,
  onAccessibilityAction,
  trailing,
  className,
}: ListRowProps) {
  const { first } = React.useContext(ListPositionContext);
  const label = accessibilityLabel ?? [title, subtitle, value].filter((part) => !!part).join(', ');
  // Large text: the value goes under the title so neither is squeezed ("Default completion").
  const stacked = useWindowDimensions().fontScale >= STACK_AT;
  const press = toggle ? () => toggle.onCheckedChange(!toggle.checked) : onPress;
  const pressable = !!press || !!onLongPress;
  // A row that is not pressable but has a control at the end: the text is one element and the
  // control another (P3 "Invite", the iOS time picker).
  const splitA11y = !pressable && !!trailing;

  const leading =
    avatar ??
    (icon ? (
      <Icon
        as={icon}
        size="md"
        scaleWithText
        className={destructive ? 'text-destructive' : 'text-muted-foreground'}
      />
    ) : null);

  const body = (
    <View
      className="flex-1 gap-0.5"
      accessible={splitA11y || undefined}
      accessibilityLabel={splitA11y ? label : undefined}
    >
      <Text className={cn(destructive && 'text-destructive')}>{title}</Text>
      {subtitle ? (
        <Text variant="muted" numberOfLines={subtitleLines}>
          {subtitle}
        </Text>
      ) : null}
      {value && stacked ? <Text variant="muted">{value}</Text> : null}
      {detail}
    </View>
  );

  const content = (
    <>
      {leading ? <View className="justify-center py-2 pr-3">{leading}</View> : null}
      <View
        className="min-h-12 flex-1 flex-row items-center gap-3 border-border py-3 pr-gutter"
        // A style, not the Tailwind hairline border width: on the web that class is invalid CSS.
        style={first ? undefined : HAIRLINE_TOP}
      >
        {body}
        {value && !stacked ? (
          // At most half the row, wrapping, so a long value ("Anyone completes" at 200% text)
          // never squeezes the title to a letter per line.
          <Text variant="muted" style={VALUE_STYLE}>
            {value}
          </Text>
        ) : null}
        {toggle ? (
          <Switch
            checked={toggle.checked}
            onCheckedChange={toggle.onCheckedChange}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        ) : null}
        {trailing}
        {selected ? <Icon as={Check} size="md" className="text-primary" /> : null}
        {navigates && Platform.OS === 'ios' ? (
          <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
        ) : null}
      </View>
    </>
  );
  const rowClass = cn('flex-row bg-card pl-gutter', className);
  if (!pressable) {
    return (
      <View
        testID={testID}
        className={rowClass}
        accessible={!splitA11y}
        accessibilityLabel={splitA11y ? undefined : label}
        accessibilityHint={accessibilityHint}
      >
        {content}
      </View>
    );
  }
  const isChoice = selected !== undefined;
  return (
    <Pressable
      testID={testID}
      onPress={press}
      onLongPress={onLongPress}
      className={cn(rowClass, 'active:bg-accent')}
      android_ripple={{ borderless: false }}
      accessibilityRole={
        toggle ? 'switch' : isChoice ? selectionRole : press ? 'button' : undefined
      }
      accessibilityState={
        toggle
          ? { checked: toggle.checked }
          : isChoice
            ? { checked: selected, selected }
            : undefined
      }
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      {content}
    </Pressable>
  );
}

/** Flattens fragments so `<>{a}{b}</>` inside a section counts as two rows. */
function rowsOf(children: React.ReactNode): React.ReactElement[] {
  const out: React.ReactElement[] = [];
  React.Children.toArray(children).forEach((child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      out.push(...rowsOf((child.props as { children?: React.ReactNode }).children));
    } else {
      out.push(child);
    }
  });
  return out;
}

/**
 * Inset rounded group of rows (O1, design-tokens §7.1): `--card` fill, `rounded-group` 16, rows
 * clipped to it, an inset hairline between rows (drawn by `ListRow` from its text column, O2).
 * Optional section header above and footnote below, both at the row text inset (P13: 16 inside
 * the group, so 32 from the screen edge when the screen has the 16 gutter).
 */
export function ListSection({
  header,
  children,
  footer,
  footerTestID,
  className,
}: {
  header?: string;
  children: React.ReactNode;
  footer?: string | null;
  footerTestID?: string;
  className?: string;
}) {
  const rows = rowsOf(children);
  return (
    <View className={cn('gap-stack', className)}>
      {header ? (
        <Text variant="section" role="heading" className="px-gutter">
          {header}
        </Text>
      ) : null}
      {rows.length > 0 ? (
        <View className="overflow-hidden rounded-group bg-card">
          {rows.map((row, i) => (
            <ListPositionContext.Provider
              key={row.key ?? i}
              value={{ first: i === 0, last: i === rows.length - 1 }}
            >
              {row}
            </ListPositionContext.Provider>
          ))}
        </View>
      ) : null}
      {footer ? (
        <Text testID={footerTestID} variant="footnote" className="px-gutter text-muted-foreground">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One item of a group in a virtualised list (FlashList / FlatList), where the group cannot be a
 * single view: the 16 gutter, `--card` fill, the group radius on the first and last item, and the
 * position its `ListRow` uses for the hairline.
 */
export function ListGroupItem({
  first,
  last,
  children,
}: ListPosition & { children: React.ReactNode }) {
  const position = React.useMemo(() => ({ first, last }), [first, last]);
  return (
    <View
      className={cn(
        'mx-gutter overflow-hidden bg-card',
        first && 'rounded-t-group',
        last && 'rounded-b-group',
      )}
    >
      <ListPositionContext.Provider value={position}>{children}</ListPositionContext.Provider>
    </View>
  );
}

/** Text at the row inset above a group in a virtualised list (32 from the screen edge, P13). */
export const GROUP_HEADER_INSET = 'mx-gutter px-gutter';
