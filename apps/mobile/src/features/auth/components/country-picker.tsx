import { Check, X } from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Modal, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt, S } from '@/i18n';
import { useBackLayer } from '@/lib/back-layer';
import { simCountryIso } from '@/lib/notify-native';
import { flagOf, searchCountries, suggestedCountries, type Country } from '@/lib/phone';

type Item = { type: 'header'; title: string } | { type: 'country'; country: Country; key: string };

type CountryPickerProps = {
  visible: boolean;
  selected: Country;
  onSelect(country: Country): void;
  onClose(): void;
};

/** O3 Country (ux-spec §10): large sheet, search by name or code, Suggested then All countries. */
export function CountryPicker({ visible, selected, onSelect, onClose }: CountryPickerProps) {
  const [query, setQuery] = React.useState('');

  const items = React.useMemo<Item[]>(() => {
    const results = searchCountries(query);
    if (query.trim()) {
      return results.map((country) => ({ type: 'country', country, key: country.region }));
    }
    // D1: the SIM / network country (Android, no permission) leads when it is not India. No
    // "Suggested" section when neither is known (never the device locale).
    const suggested = suggestedCountries(simCountryIso());
    if (suggested.length === 0) {
      return results.map((country) => ({ type: 'country', country, key: country.region }));
    }
    return [
      { type: 'header', title: S.country.suggested },
      ...suggested.map((country) => ({
        type: 'country' as const,
        country,
        key: `s-${country.region}`,
      })),
      { type: 'header', title: S.country.all },
      ...results.map((country) => ({ type: 'country' as const, country, key: country.region })),
    ];
  }, [query]);

  const close = () => {
    setQuery('');
    onClose();
  };

  useBackLayer(visible, close);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <SafeAreaView
        testID={TestIds.country.screen}
        className="flex-1 bg-background"
        edges={['top', 'bottom']}
      >
        <View className="flex-row items-center justify-between gap-2 px-2 py-1">
          {Platform.OS === 'ios' ? (
            <Button variant="ghost" onPress={close} testID={TestIds.country.cancel}>
              <Text className="text-primary">{S.common.cancel}</Text>
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              onPress={close}
              testID={TestIds.country.cancel}
              accessibilityLabel={S.country.close}
            >
              <Icon as={X} size={22} />
            </Button>
          )}
          <Text variant="headline" role="heading" className="flex-1 text-center">
            {S.country.title}
          </Text>
          <View className="w-12" />
        </View>
        <View className="px-4 pb-2">
          <Input
            testID={TestIds.country.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={S.country.search}
            accessibilityLabel={S.country.search}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
        </View>
        <FlatList
          data={items}
          keyExtractor={(item) => (item.type === 'header' ? `h-${item.title}` : item.key)}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          ListEmptyComponent={
            <Text testID={TestIds.country.empty} variant="muted" className="px-4 py-8 text-center">
              {fmt(S.country.empty, { q: query.trim() })}
            </Text>
          }
          renderItem={({ item }) =>
            item.type === 'header' ? (
              <Text variant="section" role="heading" className="px-4 pb-1 pt-4">
                {item.title}
              </Text>
            ) : (
              <CountryRow
                country={item.country}
                selected={item.country.region === selected.region}
                onPress={() => {
                  onSelect(item.country);
                  close();
                }}
              />
            )
          }
        />
      </SafeAreaView>
    </Modal>
  );
}

const CountryRow = React.memo(function CountryRow({
  country,
  selected,
  onPress,
}: {
  country: Country;
  selected: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={TestIds.country.row(country.region)}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${country.name}, plus ${country.callingCode}`}
    >
      <Text importantForAccessibility="no">{flagOf(country.region)}</Text>
      <Text className="flex-1">{country.name}</Text>
      <Text variant="muted">+{country.callingCode}</Text>
      {selected ? <Icon as={Check} size={18} className="text-primary" /> : null}
    </Pressable>
  );
});
