import { Stack, useRouter } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { HeaderTextButton } from '@/components/navigation/header-buttons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { PhoneField } from '@/features/auth/components/phone-field';
import { fmt, S } from '@/i18n';
import { evaluatePhone, INDIA } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';

import { addManualContact } from '../data/contacts-service';
import { usePeopleRows } from '../hooks/use-people';
import { useContactsStore } from '../stores/contacts';

const NAME_MAX = 100;

/** P4 Add by phone number (ux-spec §10): country, number, private name. */
export function AddPersonScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const rows = usePeopleRows();
  // D1: India by default, whatever the device locale; the SIM country is "Suggested" in O3.
  const [country, setCountry] = React.useState(INDIA);
  const [digits, setDigits] = React.useState('');
  const [name, setName] = React.useState('');
  const [blurred, setBlurred] = React.useState(false);

  const evaluation = evaluatePhone(digits, country);
  const duplicate = evaluation.e164
    ? (rows.find((r) => r.phoneE164 === evaluation.e164) ?? null)
    : null;
  const canAdd = !!evaluation.e164 && !duplicate && name.trim().length > 0 && !!pid;
  const lengthError =
    blurred && evaluation.problem
      ? evaluation.problem === 'long'
        ? S.phone.tooLong
        : S.phone.tooShort
      : null;

  const add = () => {
    if (!canAdd || !evaluation.e164 || !pid) return;
    addManualContact(pid, name, evaluation.e164);
    useContactsStore.getState().set({ highlight: evaluation.e164 });
    router.back();
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: S.addPerson.title,
          // P15: Cancel / title / Add.
          headerBackVisible: false,
          headerLeft: () => (
            <HeaderTextButton
              testID={TestIds.addPerson.cancel}
              label={S.common.cancel}
              onPress={() => router.back()}
            />
          ),
          headerRight: () => (
            <HeaderTextButton
              testID={TestIds.addPerson.add}
              label={S.addPerson.add}
              onPress={add}
              disabled={!canAdd}
              primary
            />
          ),
        }}
      />
      <FormScreen testID={TestIds.addPerson.screen}>
        <View className="gap-2">
          <Label nativeID="add-person-phone">{S.addPerson.phone}</Label>
          <PhoneField
            country={country}
            onCountryChange={setCountry}
            digits={digits}
            onDigitsChange={(d) => {
              setDigits(d);
              if (blurred && evaluatePhone(d, country).e164) setBlurred(false);
            }}
            onBlur={() => setBlurred(digits.length > 0)}
            autoFocus
            countryTestID={TestIds.addPerson.countryButton}
            inputTestID={TestIds.addPerson.numberInput}
          />
          <ErrorLine testID={TestIds.addPerson.error} message={lengthError} />
          {duplicate ? (
            <View
              testID={TestIds.addPerson.duplicate}
              className="flex-row flex-wrap items-center gap-1"
            >
              <View className="flex-1">
                <ErrorLine message={fmt(S.addPerson.duplicate, { name: duplicate.displayName })} />
              </View>
              <Button
                variant="link"
                testID={TestIds.addPerson.duplicateShow}
                onPress={() => {
                  useContactsStore.getState().set({ highlight: duplicate.phoneE164 });
                  router.back();
                }}
              >
                <Text>{S.addPerson.show}</Text>
              </Button>
            </View>
          ) : null}
        </View>
        <View className="mt-2 gap-2">
          <Label nativeID="add-person-name">{S.addPerson.name}</Label>
          <Input
            testID={TestIds.addPerson.nameInput}
            value={name}
            onChangeText={setName}
            onSubmitEditing={add}
            accessibilityLabel={`${S.addPerson.name}. ${S.addPerson.nameHelp}`}
            accessibilityLabelledBy="add-person-name"
            textContentType="name"
            autoCapitalize="words"
            returnKeyType="done"
            maxLength={NAME_MAX}
          />
          <Text variant="footnote" className="text-muted-foreground">
            {S.addPerson.nameHelp}
          </Text>
        </View>
      </FormScreen>
    </>
  );
}
