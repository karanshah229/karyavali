import { Check } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { APP_LOCALES, LOCALE_ENGLISH_NAMES, LOCALE_NATIVE_NAMES, useLocale } from '@/i18n';

import { chooseLocale } from '../data/locale';

/**
 * The four languages, each in its own script with a checkmark (O6 first card, P14). Applies at
 * once; the English name follows for the other three so everyone can find theirs.
 */
export function LanguageOptions({ footer }: { footer?: string }) {
  const locale = useLocale();
  return (
    <View accessibilityRole="radiogroup">
      <ListSection footer={footer}>
        {APP_LOCALES.map((l) => {
          const native = LOCALE_NATIVE_NAMES[l];
          const english = LOCALE_ENGLISH_NAMES[l];
          return (
            <ListRow
              key={l}
              testID={TestIds.intro.languageOption(l)}
              title={native}
              subtitle={english === native ? null : english}
              selected={locale === l}
              onPress={() => chooseLocale(l)}
              trailing={
                locale === l ? <Icon as={Check} size={20} className="text-primary" /> : null
              }
            />
          );
        })}
      </ListSection>
    </View>
  );
}
