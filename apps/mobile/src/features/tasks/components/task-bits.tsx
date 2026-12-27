import { Clock, CloudUpload } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import type { StatusCategory } from '@karyavali/shared';

import { Icon, scaledIconSize } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { ProgressRing } from './collab-bits';
import { STATUS_META } from './meta';
import { APS } from '../approval-strings';
import { taskStrings as T } from '../strings';

/**
 * Completion circle (9.2): empty (Not started), half (In progress), filled check (Done). 24 pt
 * visual, 48 dp target. Role checkbox with checked state; label "Complete …" / "Reopen …".
 * `scaleWithText` (task rows): the circle grows with the font size, up to 1.5x, like the title
 * next to it (audit F14).
 */
export function CompletionCircle({
  category,
  title,
  onPress,
  disabled,
  size = 24,
  testID,
  ring,
  waiting,
  scaleWithText,
}: {
  category: StatusCategory;
  title: string;
  onPress(): void;
  disabled?: boolean;
  size?: number;
  testID?: string;
  /** M2 Everyone completes: a progress ring instead of the circle (12.4.2). */
  ring?: { arcs: readonly { done: boolean }[]; label: string; testID?: string } | null;
  /** KD-94: finished, waiting for its approver. The words are beside it, never the clock alone. */
  waiting?: boolean;
  scaleWithText?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const px = scaleWithText ? scaledIconSize(size, fontScale) : size;
  const meta = STATUS_META[category];
  const done = category === 'done';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className="h-12 w-12 items-center justify-center rounded-pill active:bg-accent"
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: !!disabled }}
      accessibilityLabel={[
        fmt(done ? T.detail.reopenLabel : T.detail.completeLabel, { title }),
        waiting ? APS.waiting : ring?.label,
      ]
        .filter(Boolean)
        .join(', ')}
    >
      {waiting ? (
        <Icon as={Clock} size={px} className="text-primary" />
      ) : ring ? (
        <View testID={ring.testID}>
          <ProgressRing arcs={ring.arcs} done={done} size={px} />
        </View>
      ) : (
        <Icon as={meta.icon} size={px} className={meta.fg} />
      )}
    </Pressable>
  );
}

/** KD-94, in the meta line of a card or row: the clock with its words. */
export function WaitingMeta({ testID }: { testID?: string }) {
  return (
    <View testID={testID} className="flex-row items-center gap-1">
      <Icon as={Clock} size="sm" scaleWithText className="text-primary" />
      <Text variant="footnote" className="shrink text-primary">
        {APS.waiting}
      </Text>
    </View>
  );
}

/** "Pending" chip in place of the short ID while unsynced (design-tokens §2.5). */
export function PendingChip({ testID, className }: { testID?: string; className?: string }) {
  return (
    <View
      testID={testID}
      className={cn(
        'flex-row items-center gap-1 self-start rounded-full bg-muted px-2 py-0.5',
        className,
      )}
      accessible
      accessibilityLabel={T.detail.pendingLabel}
    >
      <Icon as={CloudUpload} size="sm" className="text-muted-foreground" />
      <Text variant="footnote" className="text-muted-foreground">
        {T.detail.pending}
      </Text>
    </View>
  );
}

/**
 * Section header of task detail ("SUBTASKS · 1 of 3"): the `section` text style (uppercase on
 * screen; the string stays sentence case), text at the row inset (32 from the screen edge, P13),
 * 24 above (`groups`) and 8 above its group (`stack`), as in design-tokens §7.1.
 */
export function SectionHeader({ text, testID }: { text: string; testID?: string }) {
  return (
    <Text testID={testID} variant="section" role="heading" className="px-gutter pb-stack pt-groups">
      {text}
    </Text>
  );
}
