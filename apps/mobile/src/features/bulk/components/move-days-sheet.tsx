import * as React from 'react';
import { View } from 'react-native';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SheetBody, SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { Stepper } from '@/features/tasks/components/repeat-pages';
import { taskStrings as T } from '@/features/tasks/strings';
import { plural } from '@/i18n';

import { BKS } from '../strings';

const QUICK = [1, 7, 14, 30] as const;
const MAX_DAYS = 365;
const days = (n: number) => plural(n, { one: BKS.daysOne, other: BKS.days });

/** Due date of several tasks (KD-60): later or earlier by a number of days. */
export function MoveDaysSheet({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose(): void;
  /** Negative: earlier. */
  onDone(days: number): void;
}) {
  const [to, setTo] = React.useState<'later' | 'earlier'>('later');
  const [n, setN] = React.useState(1);
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={BKS.moveDays}
      testID={TestIds.bulk.moveDaysSheet}
    >
      <SheetHeader title={BKS.moveDays} onClose={onClose} />
      <SheetBody>
        <View className="gap-4 px-4 pb-2">
          <SegmentedControl
            accessibilityLabel={BKS.moveDays}
            value={to}
            onChange={setTo}
            options={[
              { value: 'later', label: T.date.later, testID: TestIds.bulk.moveDaysTo('later') },
              {
                value: 'earlier',
                label: T.date.earlier,
                testID: TestIds.bulk.moveDaysTo('earlier'),
              },
            ]}
          />
          <Stepper
            testID={TestIds.bulk.moveDaysCount}
            value={n}
            text={days(n)}
            label={days(n)}
            min={1}
            max={MAX_DAYS}
            onChange={setN}
          />
          <View className="flex-row flex-wrap gap-2">
            {QUICK.map((q) => (
              <Button
                key={q}
                testID={TestIds.bulk.moveDaysQuick(q)}
                variant={q === n ? 'default' : 'secondary'}
                className="min-h-12 rounded-full"
                accessibilityState={{ selected: q === n }}
                onPress={() => setN(q)}
              >
                <Text>{days(q)}</Text>
              </Button>
            ))}
          </View>
          <Text variant="footnote" className="text-muted-foreground">
            {BKS.moveDaysNote}
          </Text>
        </View>
      </SheetBody>
      <SheetFooter>
        <Button testID={TestIds.bulk.moveDaysDone} onPress={() => onDone(to === 'later' ? n : -n)}>
          <Text>{BKS.ask.statusConfirm}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
