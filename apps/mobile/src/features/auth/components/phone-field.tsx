import { ChevronDown } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { fmt, S } from '@/i18n';
import {
  capNational,
  detectInternational,
  digitsOnly,
  flagOf,
  formatNational,
  type Country,
} from '@/lib/phone';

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
  /**
   * Own number at sign-up (O2, F-1b): an Indian number keeps exactly its 10 digits. Off for
   * contacts (Add person, people picker), whose numbers are taken as typed.
   */
  capToCountry?: boolean;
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
  capToCountry = false,
}: PhoneFieldProps) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const cap = (d: string, c: Country) => (capToCountry ? capNational(d, c) : d);

  // A cap in the handler, not maxLength: maxLength counts the formatting spaces and would cut a
  // pasted "+91 98765 43210" before it is read.
  const handleChange = (text: string) => {
    const international = detectInternational(text);
    if (international) {
      onCountryChange(international.country);
      onDigitsChange(cap(international.national, international.country));
      return;
    }
    onDigitsChange(cap(digitsOnly(text), country));
  };

  const pickCountry = (next: Country) => {
    onCountryChange(next);
    const capped = cap(digits, next);
    if (capped !== digits) onDigitsChange(capped);
  };

  return (
    <View className="flex-row flex-wrap gap-2">
      <Pressable
        testID={countryTestID}
        onPress={() => setPickerOpen(true)}
        disabled={!editable}
        className="min-h-12 flex-row items-center gap-1.5 rounded-control border border-input bg-card px-3 active:bg-accent"
        accessibilityRole="button"
        accessibilityLabel={fmt(S.phone.countryLabel, {
          country: country.name,
          code: country.callingCode,
        })}
      >
        <Text importantForAccessibility="no">{flagOf(country.region)}</Text>
        <Text>+{country.callingCode}</Text>
        <Icon as={ChevronDown} size="sm" className="text-muted-foreground" />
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
        onSelect={pickCountry}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}
