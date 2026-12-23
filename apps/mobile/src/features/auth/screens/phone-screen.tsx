import * as React from 'react';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useIsOnline } from '@/hooks/use-network';
import { useRouter } from '@/hooks/use-router';
import { S } from '@/i18n';
import { countryFor, evaluatePhone, INDIA, nationalOf, type Country } from '@/lib/phone';

import { PhoneField } from '../components/phone-field';
import { startPhoneVerification } from '../data/phone-auth';
import { classifyAuthError, phoneErrorMessage } from '../domain/auth-errors';
import { useOnboardingStore } from '../stores/onboarding';

/** The last number's country when there is one, else India (F-1a). The country stays selectable. */
function initialNumber(): { country: Country; digits: string } {
  const last = useOnboardingStore.getState().lastNumber;
  if (last) {
    const country = countryFor(last.region);
    return { country, digits: nationalOf(last.e164, country) };
  }
  return { country: INDIA, digits: '' };
}

/** O2 Phone number (ux-spec §10). */
export function PhoneScreen() {
  const router = useRouter();
  const online = useIsOnline();
  const [initial] = React.useState(initialNumber);
  const [country, setCountry] = React.useState(initial.country);
  const [digits, setDigits] = React.useState(initial.digits);
  const [blurred, setBlurred] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);

  const evaluation = evaluatePhone(digits, country);
  const lengthError =
    blurred && evaluation.problem
      ? evaluation.problem === 'long'
        ? S.phone.tooLong
        : evaluation.problem === 'short'
          ? S.phone.tooShort
          : S.phone.invalid
      : null;

  const send = async () => {
    const e164 = evaluation.e164;
    if (!e164 || sending) return;
    if (!online) {
      setSendError(S.phone.offline);
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const verificationId = await startPhoneVerification(e164, {
        onAutoVerified: (_id, code) => useOnboardingStore.getState().setAutoCode(code ?? ''),
      });
      useOnboardingStore
        .getState()
        .setPending({ e164, region: country.region, verificationId, sentAt: Date.now() });
      router.push('/code');
    } catch (error) {
      setSendError(phoneErrorMessage(classifyAuthError(error)));
    } finally {
      setSending(false);
    }
  };

  return (
    <FormScreen
      testID={TestIds.phone.screen}
      footer={
        <Button
          size="lg"
          testID={TestIds.phone.continue}
          disabled={!evaluation.e164 || sending}
          accessibilityState={{ disabled: !evaluation.e164 || sending, busy: sending }}
          onPress={() => void send()}
        >
          <Text>{sending ? S.phone.sending : S.phone.sendCode}</Text>
        </Button>
      }
    >
      <Text testID={TestIds.phone.title} variant="title1">
        {S.phone.title}
      </Text>
      <Text variant="subhead" className="text-muted-foreground">
        {S.phone.body}
      </Text>
      <PhoneField
        country={country}
        onCountryChange={(c) => {
          setCountry(c);
          setSendError(null);
        }}
        digits={digits}
        onDigitsChange={(d) => {
          setDigits(d);
          setSendError(null);
          if (blurred && evaluatePhone(d, country).e164) setBlurred(false);
        }}
        onBlur={() => setBlurred(digits.length > 0)}
        onSubmit={() => void send()}
        editable={!sending}
        autoFocus
        countryTestID={TestIds.phone.countryButton}
        inputTestID={TestIds.phone.numberInput}
        capToCountry
      />
      <ErrorLine testID={TestIds.phone.error} message={sendError ?? lengthError} />
    </FormScreen>
  );
}
