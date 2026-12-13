import { Stack } from 'expo-router';
import * as React from 'react';
import { ScrollView } from 'react-native';

import { TestIds } from '@/constants/test-ids';

import { LanguageOptions } from '../components/language-options';
import { OS } from '../strings';

/** P14 Language (ux-spec P14, D16): the four languages with a checkmark, applied at once. */
export function LanguageScreen() {
  return (
    <ScrollView
      testID={TestIds.intro.languageScreen}
      className="flex-1 bg-background"
      contentContainerClassName="p-4"
    >
      <Stack.Screen options={{ title: OS.language.title }} />
      <LanguageOptions footer={OS.language.footer} />
    </ScrollView>
  );
}
