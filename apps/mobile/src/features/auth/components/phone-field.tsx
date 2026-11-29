import { ChevronDown } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { fmt, S } from '@/i18n';
import { detectInternational, digitsOnly, flagOf, formatNational, type Country } from '@/lib/phone';

import { CountryPicker } from './country-picker';

type PhoneFieldProps = {
  country: Country;
  onCountryChange(country: Country): void;
  /** National digits only. */
  digits: string;
  onDigitsChange(digits: string): void;
  onBlur?(): void;
  onSubmit?(): void;
  editable?: boolean;
  autoFocus?: boolean;
  countryTestID: string;
  inputTestID: string;
};

/**
 * Country button + phone number input (O2, P4). Formats as you type; pasting "+44 7…" switches the
 * country automatically.
 */
export function PhoneField({
  country,
  onCountryChange,
  digits,
  onDigitsChange,
  onBlur,
  onSubmit,
  editable = true,
  autoFocus,
  countryTestID,
  inputTestID,
}: PhoneFieldProps) {
  const [pickerOpen, setPickerOpen] = React.useState(false);

  const handleChange = (text: string) => {
    const international = detectInternational(text);
    if (international) {
      onCountryChange(international.country);
      onDigitsChange(international.national);
      return;
    }
    onDigitsChange(digitsOnly(text));
  };

  return (
    <View className="flex-row flex-wrap gap-2">
      <Pressable
        testID={countryTestID}
        onPress={() => setPickerOpen(true)}
        disabled={!editable}
        className="min-h-12 flex-row items-center gap-1.5 rounded-md border border-input bg-card px-3 active:bg-accent"
        accessibilityRole="button"
        accessibilityLabel={fmt(S.phone.countryLabel, {
          country: country.name,
          code: country.callingCode,
        })}
      >
        <Text importantForAccessibility="no">{flagOf(country.region)}</Text>
        <Text>+{country.callingCode}</Text>
        <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
      </Pressable>
      <Input
        testID={inputTestID}
        className="min-w-40 flex-1"
        value={formatNational(digits, country.region)}
        onChangeText={handleChange}
        onBlur={onBlur}
        onSubmitEditing={onSubmit}
        placeholder={S.phone.placeholder}
        accessibilityLabel={S.phone.placeholder}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        returnKeyType="done"
        editable={editable}
        autoFocus={autoFocus}
      />
      <CountryPicker
        visible={pickerOpen}
        selected={country}
        onSelect={onCountryChange}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}
