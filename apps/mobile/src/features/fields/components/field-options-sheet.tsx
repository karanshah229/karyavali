import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fieldOptions, type FieldDef } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { TestIds } from '@/constants/test-ids';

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
    return (
      <ListRow
        key={id ?? 'none'}
        testID={testID}
        title={label}
        onPress={() => pick(id)}
        selected={value === id}
      />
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
      <SheetHeader
        title={name}
        action={{ label: FS.task.done, onPress: close, testID: TestIds.taskFields.pickerDone }}
      />
      {options.length > SEARCH_AFTER ? (
        <View className="px-4 pb-2">
          <SearchField
            testID={TestIds.taskFields.pickerSearch}
            value={q}
            onChangeText={setQ}
            placeholder={FS.task.searchOptions}
          />
        </View>
      ) : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
      >
        <ListSection className="mx-4">
          {row(null, FS.task.none, TestIds.taskFields.pickerNone)}
          {shown.map((o) => row(o.id, o.name, TestIds.taskFields.pickerOption(o.id)))}
        </ListSection>
      </ScrollView>
    </ControlledSheet>
  );
}
