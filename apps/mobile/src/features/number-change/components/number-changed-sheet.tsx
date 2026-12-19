import { usePathname } from 'expo-router';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { reassignCounts } from '@karyavali/shared';

import { Button } from '@/components/ui/button';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useVisibleCorpus } from '@/data/collab';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { fileNumberChanged, resolveNumberChanged } from '@/features/inbox/data/inbox';
import { tabForPath } from '@/features/session/home-route';
import { isOnlineNow } from '@/hooks/use-network';
import { fmt } from '@/i18n';
import { deviceClock } from '@/lib/device-clock';
import { formatInternational } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { reassignPerson } from '../data/number-change';
import { numbersLabel, type NumberChange } from '../domain/detect';
import { useNumberChange } from '../stores/number-change';
import { NCS } from '../strings';

type Phase =
  | { kind: 'choose'; error: boolean }
  | { kind: 'moving' }
  | { kind: 'result'; text: string; stay: boolean };

/**
 * Host for P8 (ux-spec F9, 12.12), mounted in the signed-in shell. Shows the next queued change
 * once the shell is on a tab root (never during onboarding or while a task is being edited), one
 * sheet per person with "1 of 2". Counts come from cached tasks; people with no tasks I created
 * assigned to the old number are skipped silently.
 */
export function NumberChangedHost() {
  const pending = useNumberChange((s) => s.queue.length > 0);
  // The task listeners for the counts run only while something is queued.
  return pending ? <NumberChangedQueue /> : null;
}

function NumberChangedQueue() {
  const pathname = usePathname();
  const queue = useNumberChange((s) => s.queue);
  const pid = useAuthStore((s) => s.pid);
  const corpus = useVisibleCorpus();
  const onTab = tabForPath(pathname) !== null;
  const current = queue[0] ?? null;

  const counts = React.useMemo(
    () =>
      current && pid ? reassignCounts(corpus.tasks, pid, current.personId) : { open: 0, done: 0 },
    [corpus.tasks, pid, current],
  );

  // Nothing of mine to move (and not opened from the Inbox): drop it without asking.
  React.useEffect(() => {
    if (!current || corpus.loading || current.inboxItemId) return;
    if (counts.open + counts.done === 0) useNumberChange.getState().finish(current, true);
  }, [current, corpus.loading, counts]);

  const ready =
    !!current &&
    !corpus.loading &&
    (onTab || !!current.inboxItemId) &&
    (counts.open + counts.done > 0 || !!current.inboxItemId);
  if (!ready || !current) return null;
  return (
    <NumberChangedSheet
      key={`${current.personId}:${current.newPhoneE164}`}
      change={current}
      counts={counts}
      step={queue.length > 1 ? fmt(NCS.step, { n: 1, m: queue.length }) : null}
    />
  );
}

function NumberChangedSheet({
  change,
  counts,
  step,
}: {
  change: NumberChange;
  counts: { open: number; done: number };
  step: string | null;
}) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const [option, setOption] = React.useState<'keep' | 'move'>('keep');
  const [phase, setPhase] = React.useState<Phase>({ kind: 'choose', error: false });
  const decided = React.useRef(false);
  const newOnKaryavali = useContactsStore(
    (s) => s.matches[change.newPhoneE164]?.state === 'active',
  );
  const name = change.contactName || NCS.someone;
  const total = counts.open + counts.done;

  React.useEffect(() => {
    sheet.current?.present();
  }, []);

  const finish = (handled: boolean) => {
    decided.current = true;
    sheet.current?.dismiss();
    useNumberChange.getState().finish(change, handled);
  };

  // "Decide later" (also system back and the scrim): file the Inbox row that reopens P8.
  const later = () => {
    if (!change.inboxItemId)
      fileNumberChanged({
        personId: change.personId,
        contactName: change.contactName,
        oldPhoneE164: change.oldPhoneE164,
        newPhoneE164: change.newPhoneE164,
        timeZone: deviceClock().timeZone ?? 'Asia/Kolkata',
      });
    finish(false);
  };

  const closeAfterResult = async (text: string) => {
    const screenReader = await AccessibilityInfo.isScreenReaderEnabled?.().catch(() => false);
    setPhase({ kind: 'result', text, stay: !!screenReader });
    if (!screenReader) setTimeout(() => finish(true), 1200);
  };

  const confirm = async () => {
    if (option === 'keep') {
      void reassignPerson({
        fromPersonId: change.personId,
        toPhoneE164: change.newPhoneE164,
        scope: 'keep_history',
      }).catch(() => undefined);
      if (change.inboxItemId) resolveNumberChanged(change.inboxItemId);
      finish(true);
      return;
    }
    if (!(await isOnlineNow())) {
      useNumberChange.getState().queueMove(change);
      await closeAfterResult(NCS.offline);
      return;
    }
    setPhase({ kind: 'moving' });
    try {
      const result = await reassignPerson({
        fromPersonId: change.personId,
        toPhoneE164: change.newPhoneE164,
        scope: 'all_mine',
      });
      if (change.inboxItemId) resolveNumberChanged(change.inboxItemId);
      await closeAfterResult(
        fmt(NCS.moved, { n: result.movedOpen + result.movedDone || total, name }),
      );
    } catch {
      setPhase({ kind: 'choose', error: true });
    }
  };

  const oldText = formatInternational(change.oldPhoneE164);
  const newText = formatInternational(change.newPhoneE164);
  const locked = phase.kind !== 'choose';

  return (
    <Sheet
      ref={sheet}
      accessibilityLabel={fmt(NCS.title, { name })}
      onDismiss={() => {
        if (!decided.current && !locked) later();
        else if (!decided.current) sheet.current?.present();
      }}
    >
      <SheetView testID={TestIds.numberChanged.sheet}>
        <SheetHeader title={fmt(NCS.title, { name })} />
        <View className="gap-3 px-4" style={{ paddingBottom: insets.bottom + 16 }}>
          {step ? (
            <Text
              testID={TestIds.numberChanged.step}
              variant="footnote"
              className="text-muted-foreground"
            >
              {step}
            </Text>
          ) : null}
          <Text accessibilityLabel={numbersLabel(oldText, newText)}>
            {`${oldText} → ${newText}`}
          </Text>
          <Text variant="muted">{NCS.question}</Text>

          <OptionCard
            testID={TestIds.numberChanged.optionKeep}
            selected={option === 'keep'}
            disabled={locked}
            title={NCS.keepTitle}
            body={NCS.keepBody}
            onPress={() => setOption('keep')}
          />
          <OptionCard
            testID={TestIds.numberChanged.optionMove}
            selected={option === 'move'}
            disabled={locked}
            title={NCS.moveTitle}
            body={[
              fmt(NCS.moveBody, { open: counts.open, done: counts.done }),
              newOnKaryavali ? fmt(NCS.onKaryavali, { name }) : null,
            ]
              .filter(Boolean)
              .join(' ')}
            onPress={() => setOption('move')}
          />

          {phase.kind === 'choose' && phase.error ? (
            <Text className="text-destructive" accessibilityRole="alert">
              {NCS.failed}
            </Text>
          ) : null}
          {phase.kind === 'result' ? (
            <Text testID={TestIds.numberChanged.result} accessibilityRole="alert">
              {phase.text}
            </Text>
          ) : null}

          {phase.kind === 'result' ? (
            phase.stay ? (
              <Button testID={TestIds.numberChanged.done} onPress={() => finish(true)}>
                <Text>{NCS.done}</Text>
              </Button>
            ) : null
          ) : (
            <>
              <Button
                testID={TestIds.numberChanged.confirm}
                disabled={locked}
                onPress={() => void confirm()}
                className="mt-2"
              >
                {phase.kind === 'moving' ? (
                  <View
                    testID={TestIds.numberChanged.progress}
                    className="flex-row items-center gap-2"
                  >
                    <ActivityIndicator color="white" />
                    <Text>{fmt(NCS.moving, { n: total })}</Text>
                  </View>
                ) : (
                  <Text>{NCS.confirm}</Text>
                )}
              </Button>
              <Button
                variant="ghost"
                testID={TestIds.numberChanged.later}
                disabled={locked}
                onPress={later}
              >
                <Text>{NCS.later}</Text>
              </Button>
            </>
          )}
        </View>
      </SheetView>
    </Sheet>
  );
}

function OptionCard({
  title,
  body,
  selected,
  disabled,
  onPress,
  testID,
}: {
  title: string;
  body: string;
  selected: boolean;
  disabled: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className={cn(
        // A filled card on the sheet (audit F8); only the chosen one gets an edge.
        'flex-row gap-3 rounded-group border bg-card p-3',
        selected ? 'border-primary' : 'border-transparent',
      )}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${title}. ${body}`}
    >
      <View
        className={cn(
          'mt-0.5 h-5 w-5 items-center justify-center rounded-full border-2',
          selected ? 'border-primary' : 'border-muted-foreground',
        )}
      >
        {selected ? <View className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{title}</Text>
        <Text variant="footnote" className="text-muted-foreground">
          {body}
        </Text>
      </View>
    </Pressable>
  );
}
