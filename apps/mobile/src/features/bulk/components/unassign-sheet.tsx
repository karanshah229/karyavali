import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SheetBody, SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { MS } from '@/features/members/strings';
import { fmt, formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { BKS } from '../strings';

export type AssignedPerson = { personId: string; count: number };

type Props = {
  open: boolean;
  /** Who is on the ticked tasks, and on how many of them. */
  people: readonly AssignedPerson[];
  /** How many tasks are ticked. */
  total: number;
  onClose(): void;
  onDone(personIds: string[]): void;
};

/** "Unassign" for several tasks (KD-59): the people on them, ticked to take them off. */
export function UnassignSheet({ open, people, total, onClose, onDone }: Props) {
  const [ticked, setTicked] = React.useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = React.useState(people);
  if (shown !== people) {
    setShown(people);
    setTicked(new Set());
  }
  const pid = useAuthStore((s) => s.pid);
  const directory = usePersonDirectory(
    React.useMemo(() => people.map((p) => p.personId), [people]),
  );

  const toggle = (personId: string) =>
    setTicked((now) => {
      const next = new Set(now);
      if (!next.delete(personId)) next.add(personId);
      return next;
    });

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={BKS.unassignTitle}
      testID={TestIds.bulk.unassignSheet}
    >
      <SheetHeader title={BKS.unassignTitle} onClose={onClose} />
      <SheetBody>
        {people.map(({ personId, count }) => {
          const person = directory.get(personId);
          const name = personId === pid ? MS.picker.you : person.name;
          const on = fmt(BKS.unassignOn, { n: formatNumber(count), m: formatNumber(total) });
          const checked = ticked.has(personId);
          return (
            <Pressable
              key={personId}
              testID={TestIds.bulk.unassignRow(personId)}
              onPress={() => toggle(personId)}
              role="checkbox"
              aria-checked={checked}
              accessibilityState={{ checked }}
              accessibilityLabel={`${name}, ${on}`}
              className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
            >
              <PersonAvatar name={person.name} uri={person.avatarUrl} dormant={person.dormant} />
              <View className="flex-1 gap-0.5">
                <Text>{name}</Text>
                <Text variant="muted">{on}</Text>
              </View>
              <View
                className={cn(
                  'size-6 items-center justify-center rounded-full border-2',
                  checked ? 'border-primary bg-primary' : 'border-input',
                )}
              >
                {checked ? <Icon as={Check} size="sm" className="text-primary-foreground" /> : null}
              </View>
            </Pressable>
          );
        })}
      </SheetBody>
      <SheetFooter>
        <Button
          testID={TestIds.bulk.unassignDone}
          onPress={() => onDone([...ticked])}
          disabled={ticked.size === 0}
        >
          <Text>{BKS.unassign}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
