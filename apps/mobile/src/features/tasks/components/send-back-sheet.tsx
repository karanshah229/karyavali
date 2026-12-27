import * as React from 'react';
import { View } from 'react-native';

import { LIMITS } from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { SheetTextInput } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { APS } from '../approval-strings';

type Props = {
  open: boolean;
  onClose(): void;
  onSend(reason: string): void;
};

/** KD-94 "Send back": what still needs doing, optional. */
export function SendBackSheet({ open, onClose, onSend }: Props) {
  const { colors } = useColorScheme();
  const [reason, setReason] = React.useState('');
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setReason('');
  }
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={APS.sheet.title}
      testID={TestIds.approval.reasonSheet}
    >
      <SheetHeader title={APS.sheet.title} description={APS.sheet.note} onClose={onClose} />
      <View className="px-4 py-2">
        <SheetTextInput
          testID={TestIds.approval.reason}
          value={reason}
          onChangeText={setReason}
          multiline
          autoFocus
          maxLength={LIMITS.sentBackReason}
          placeholder={APS.sheet.placeholder}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={APS.sheet.title}
          textAlignVertical="top"
          className="min-h-24 rounded-control border border-input bg-background px-3 py-3 text-foreground ios:text-body-ios android:text-body-android"
        />
      </View>
      <SheetFooter>
        <Button
          testID={TestIds.approval.reasonConfirm}
          onPress={() => {
            onSend(reason);
            onClose();
          }}
        >
          <Text>{APS.sheet.confirm}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
