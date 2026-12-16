import { BellRing } from 'lucide-react-native';
import * as React from 'react';
import { Keyboard, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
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
  const insets = useSafeAreaInsets();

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
      <SheetView>
        <View
          testID={TestIds.notify.primingCard}
          className="gap-3 px-4 pt-2"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="h-14 w-14 items-center justify-center rounded-xl bg-primary-tint">
            <Icon as={BellRing} size={28} className="text-primary" />
          </View>
          <Text variant="title3" role="heading">
            {title}
          </Text>
          <Text variant="muted">{NS.priming.body}</Text>
          <Button
            testID={TestIds.notify.primingTurnOn}
            className="mt-2"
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
        </View>
      </SheetView>
    </Sheet>
  );
}
