import { X, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View, type ViewProps } from 'react-native';

import { STACK_AT } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { PressableLabel, Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * Tone of a callout: its fill and icon colour (design-tokens §7.3, audit F9).
 * - `neutral`: `--card` fill, `--muted-foreground` icon. Information, invitations and notes. On a
 *   sheet `--card` is the sheet's raised group fill, so it reads there too (sheet.tsx).
 * - `primary`: `--primary-tint` fill, `--primary` icon. Something to go to (Search "Go to HOME-12").
 * - `destructive`: `--destructive-tint` fill, `--destructive` icon. Something stopped or refused
 *   (a paused rule, a refused linked task).
 */
export type CalloutTone = 'neutral' | 'primary' | 'destructive';

const TONE: Record<CalloutTone, { box: string; icon: string }> = {
  neutral: { box: 'bg-card', icon: 'text-muted-foreground' },
  primary: { box: 'bg-primary-tint', icon: 'text-primary' },
  destructive: { box: 'bg-destructive-tint', icon: 'text-destructive' },
};

export type CalloutAction = {
  label: string;
  onPress: () => void;
  testID?: string;
  /**
   * The one action that answers the callout ("Allow contacts", "Turn on notifications"): a filled
   * button. Every other action is a text button in `--primary`. At most one per callout.
   */
  primary?: boolean;
};

export type CalloutProps = Omit<ViewProps, 'children'> & {
  tone?: CalloutTone;
  /** Leading 20 icon, scales with text. Leave out where the text needs the full width (P3 card). */
  icon?: LucideIcon;
  /** A leading element in place of `icon`, in the same column (the spinner of "Moving to …"). */
  leading?: React.ReactNode;
  /** Optional `headline` title, announced as a heading. */
  title?: string;
  titleTestID?: string;
  /**
   * The text. A string is drawn as `subhead`: `--foreground`, or `--muted-foreground` under a
   * title. Pass your own `Text` for rich text (bold names, several lines).
   */
  children?: React.ReactNode;
  /** Under the text, left-aligned, wrapping. */
  actions?: readonly CalloutAction[];
  /**
   * One compact line: the actions beside a short text, not under it (Inbox "Notifications are off").
   * At large text they go back under it, or the text would break mid-word.
   */
  compact?: boolean;
  /** Adds the trailing 48 dp X. Its label is required (it has no visible text). */
  onDismiss?: () => void;
  dismissLabel?: string;
  dismissTestID?: string;
  /** The whole callout is one button (Search "Go to HOME-12"). Not with `actions` or `onDismiss`. */
  onPress?: () => void;
};

/**
 * One layout for banners and info cards (audit F9, KD-10.10): radius 16, 16 padding, no outline
 * (P6), a leading icon column, then title, text and actions in one column, and an optional X
 * dismiss at the top right. It does not set its own outer margin: it sits at the 16 gutter of a
 * padded screen, or takes `mx-gutter` in a list that runs edge to edge.
 */
export function Callout({
  tone = 'neutral',
  icon,
  leading,
  title,
  titleTestID,
  children,
  actions,
  compact,
  onDismiss,
  dismissLabel,
  dismissTestID,
  onPress,
  className,
  ...rest
}: CalloutProps) {
  const toneClass = TONE[tone];
  const inline = useWindowDimensions().fontScale < STACK_AT && !!compact;
  const buttons = actions?.map((a, i) =>
    a.primary ? (
      <Button key={a.label} testID={a.testID} onPress={a.onPress}>
        <Text>{a.label}</Text>
      </Button>
    ) : (
      // Text button: the label lines up with the text above when it comes first.
      <Button
        key={a.label}
        variant="ghost"
        testID={a.testID}
        onPress={a.onPress}
        className={cn('px-2', i === 0 && !inline && '-ml-2')}
      >
        <Text className="text-primary">{a.label}</Text>
      </Button>
    ),
  );
  const body =
    typeof children === 'string' ? (
      <Text variant="subhead" className={title ? 'text-muted-foreground' : undefined}>
        {children}
      </Text>
    ) : (
      children
    );
  const content = (
    <>
      {icon ? (
        <Icon
          as={icon}
          size="md"
          scaleWithText
          className={cn(toneClass.icon, title ? 'mt-0.5' : undefined)}
        />
      ) : (
        (leading ?? null)
      )}
      <View className="flex-1 gap-1">
        {title ? (
          <Text testID={titleTestID} variant="headline" role="heading">
            {title}
          </Text>
        ) : null}
        {body}
        {actions && actions.length > 0 && !inline ? (
          <View
            className={cn(
              'flex-row flex-wrap items-center gap-2',
              // Text buttons only: their 48 dp target reaches into the padding below, so the
              // labels sit as close to the text as a filled button's edge would.
              actions.some((a) => a.primary) ? 'mt-2' : '-mb-3 mt-1',
            )}
          >
            {buttons}
          </View>
        ) : null}
      </View>
      {inline ? buttons : null}
      {onDismiss ? (
        <Pressable
          testID={dismissTestID}
          onPress={onDismiss}
          // The 48 dp target reaches into the padding so the X sits 16 from the corner.
          className={cn(
            'h-12 w-12 items-center justify-center rounded-full active:bg-accent',
            inline ? '-ml-3' : '-mr-3 -mt-3',
          )}
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
        >
          <Icon as={X} size="md" className="text-muted-foreground" />
        </Pressable>
      ) : null}
    </>
  );
  const boxClass = cn(
    'flex-row gap-3 rounded-group',
    inline ? 'items-center pl-4 pr-1' : 'items-start p-4',
    toneClass.box,
    className,
  );
  if (onPress)
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        className={cn(boxClass, 'active:opacity-90')}
        {...rest}
      >
        <PressableLabel>{content}</PressableLabel>
      </Pressable>
    );
  return (
    <View className={boxClass} {...rest}>
      {content}
    </View>
  );
}
