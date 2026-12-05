import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fieldOptions, type FieldDef } from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { SheetTextInput } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { cn } from '@/lib/utils';

import { FS } from '../strings';

export const SEARCH_AFTER = 12;

/** Options matching the T23 search text (ignoring case and accents). */
export function filterOptions<T extends { name: string }>(options: readonly T[], q: string): T[] {
  const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const needle = fold(q.trim());
  return needle ? options.filter((o) => fold(o.name).includes(needle)) : [...options];
}

/**
 * T23 Field options (ux-spec 12B.5): medium sheet with the field name, "Done", a search field
 * when there are more than 12 options, and a radio list "None" then the options. Tap selects
 * and closes.
 */
export function FieldOptionsSheet({
  open,
  name,
  def,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  name: string;
  def: Pick<FieldDef<unknown>, 'type' | 'options'> | null;
  value: string | null;
  onPick(optionId: string | null): void;
  onClose(): void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const [q, setQ] = React.useState('');
  const options = fieldOptions(def);
  const shown = filterOptions(options, q);
  const close = () => {
    setQ('');
    onClose();
  };
  const pick = (id: string | null) => {
    onPick(id);
    close();
  };
  const row = (id: string | null, label: string, testID: string) => {
    const checked = value === id;
    return (
      <Pressable
        key={id ?? 'none'}
        testID={testID}
        onPress={() => pick(id)}
        role="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        className="min-h-12 flex-row items-center border-b border-border px-4 active:bg-accent"
      >
        <Text className={cn('flex-1', id === null && 'text-muted-foreground')}>{label}</Text>
        {checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
      </Pressable>
    );
  };
  return (
    <ControlledSheet
      open={open}
      onClose={close}
      accessibilityLabel={name}
      testID={TestIds.taskFields.pickerSheet}
      snapPoints={['70%']}
    >
      <View className="min-h-12 flex-row items-center px-4">
        <Text variant="headline" role="heading" className="flex-1">
          {name}
        </Text>
        <Pressable
          testID={TestIds.taskFields.pickerDone}
          onPress={close}
          role="button"
          accessibilityLabel={FS.task.done}
          className="min-h-12 justify-center px-2"
        >
          <Text className="font-semibold text-primary">{FS.task.done}</Text>
        </Pressable>
      </View>
      {options.length > SEARCH_AFTER ? (
        <View className="px-4 pb-2">
          <SheetTextInput
            testID={TestIds.taskFields.pickerSearch}
            value={q}
            onChangeText={setQ}
            placeholder={FS.task.searchOptions}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={FS.task.searchOptions}
            className="min-h-11 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
          />
        </View>
      ) : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
      >
        {row(null, FS.task.none, TestIds.taskFields.pickerNone)}
        {shown.map((o) => row(o.id, o.name, TestIds.taskFields.pickerOption(o.id)))}
      </ScrollView>
    </ControlledSheet>
  );
}
