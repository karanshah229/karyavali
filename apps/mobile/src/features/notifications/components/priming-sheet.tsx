import { BellRing } from 'lucide-react-native';
import * as React from 'react';
import { Keyboard, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';

import { askPermission } from '../data/push';
import { useNotifyLocal } from '../stores/notify-local';
import { NS } from '../strings';

/** Host for the priming card, mounted once in the signed-in shell. */
export function PrimingSheetHost() {
  const priming = useNotifyLocal((s) => s.priming);
  const sheet = React.useRef<SheetRef>(null);

  React.useEffect(() => {
    if (!priming) return;
    // Android gives a text field the focus back when the card closes, and the keyboard with it.
    Keyboard.dismiss();
    sheet.current?.present();
  }, [priming]);

  const close = () => useNotifyLocal.getState().set({ priming: null });
  const title =
    priming?.reason === 'assign'
      ? priming.name
        ? fmt(NS.priming.assignTitle, { name: priming.name })
        : NS.priming.assignTitleNoName
      : NS.priming.inboxTitle;

  return (
    <Sheet ref={sheet} onDismiss={close} accessibilityLabel={title}>
      <SheetView testID={TestIds.notify.primingCard}>
        <SheetHeader title={title} />
        <View className="flex-row items-start gap-3 px-4">
          <View className="size-12 items-center justify-center rounded-control bg-primary-tint">
            <Icon as={BellRing} size="lg" className="text-primary" />
          </View>
          <Text variant="muted" className="flex-1">
            {NS.priming.body}
          </Text>
        </View>
        <SheetFooter>
          <Button
            testID={TestIds.notify.primingTurnOn}
            onPress={() => {
              sheet.current?.dismiss();
              void askPermission();
            }}
          >
            <Text>{NS.priming.turnOn}</Text>
          </Button>
          <Button
            variant="ghost"
            testID={TestIds.notify.primingNotNow}
            onPress={() => sheet.current?.dismiss()}
          >
            <Text>{NS.priming.notNow}</Text>
          </Button>
        </SheetFooter>
      </SheetView>
    </Sheet>
  );
}
