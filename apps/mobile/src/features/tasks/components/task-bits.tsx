import { CloudUpload } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import type { StatusCategory } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { ProgressRing } from './collab-bits';
import { STATUS_META } from './meta';
import { taskStrings as T } from '../strings';

/**
 * Completion circle (9.2): empty (Not started), half (In progress), filled check (Done). 24 pt
 * visual, 48 dp target. Role checkbox with checked state; label "Complete …" / "Reopen …".
 */
export function CompletionCircle({
  category,
  title,
  onPress,
  disabled,
  size = 24,
  testID,
  ring,
}: {
  category: StatusCategory;
  title: string;
  onPress(): void;
  disabled?: boolean;
  size?: number;
  testID?: string;
  /** M2 Everyone completes: a progress ring instead of the circle (12.4.2). */
  ring?: { arcs: readonly { done: boolean }[]; label: string; testID?: string } | null;
}) {
  const meta = STATUS_META[category];
  const done = category === 'done';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className="h-12 w-12 items-center justify-center rounded-full active:bg-accent"
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: !!disabled }}
      accessibilityLabel={[
        fmt(done ? T.detail.reopenLabel : T.detail.completeLabel, { title }),
        ring?.label,
      ]
        .filter(Boolean)
        .join(', ')}
    >
      {ring ? (
        <View testID={ring.testID}>
          <ProgressRing arcs={ring.arcs} done={done} size={size} />
        </View>
      ) : (
        <Icon as={meta.icon} size={size} className={meta.fg} />
      )}
    </Pressable>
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
      <Icon as={CloudUpload} size={14} className="text-muted-foreground" />
      <Text variant="footnote" className="text-muted-foreground">
        {T.detail.pending}
      </Text>
    </View>
  );
}

/** Uppercase section header with count ("SUBTASKS · 1 of 3"). */
export function SectionHeader({ text, testID }: { text: string; testID?: string }) {
  return (
    <Text testID={testID} variant="section" role="heading" className="px-4 pb-1 pt-4">
      {text}
    </Text>
  );
}
