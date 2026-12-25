import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useRouter } from '@/hooks/use-router';
import { fmt, S } from '@/i18n';
import { formatInternational } from '@/lib/phone';

import { CODE_LENGTH, CodeField } from '../components/code-field';
import { confirmCode, startPhoneVerification } from '../data/phone-auth';
import { classifyAuthError, codeErrorMessage, type AuthProblem } from '../domain/auth-errors';
import { RESEND_AFTER_S, useOnboardingStore } from '../stores/onboarding';

/** "0:30" */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds left before "Resend code" is available. */
export function resendSecondsLeft(sentAt: number, now: number): number {
  return Math.max(0, RESEND_AFTER_S - (now - sentAt) / 1000);
}

/** O4 Enter code (ux-spec §10). Auto-submits on the 6th digit; there is no Verify button. */
export function CodeScreen() {
  const router = useRouter();
  const pending = useOnboardingStore((s) => s.pending);
  const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);

  const [code, setCode] = React.useState('');
  const [checking, setChecking] = React.useState(false);
  const [problem, setProblem] = React.useState<AuthProblem | null>(null);
  const [shakeKey, setShakeKey] = React.useState(0);
  const [resending, setResending] = React.useState(false);
  const [codeSent, setCodeSent] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!pending) router.replace('/phone');
  }, [pending, router]);

  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const submit = React.useCallback(
    async (value: string) => {
      if (!pending || checking) return;
      if ((await NetInfo.fetch()).isConnected === false) {
        setProblem({ kind: 'offline' });
        return;
      }
      setChecking(true);
      setProblem(null);
      try {
        await confirmCode(pending.verificationId, value);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // onAuthStateChanged takes over (session bootstrap → Your profile or the shell) and
        // clears the pending code in the same update, so this screen never redirects. It stays in
        // "checking": changing how it looks while it is being removed can crash Android (KD-72).
      } catch (error) {
        const next = classifyAuthError(error);
        setProblem(next);
        if (next.kind === 'wrongCode') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          setShakeKey((k) => k + 1);
          inputRef.current?.focus();
        }
        setChecking(false);
      }
    },
    [pending, checking],
  );

  const latest = React.useRef({ submit, code, problem });
  React.useEffect(() => {
    latest.current = { submit, code, problem };
  });

  // Android: the provider read the SMS. Consumed from the store, outside render.
  React.useEffect(() => {
    const consume = (autoCode: string | null) => {
      if (autoCode === null) return;
      useOnboardingStore.getState().setAutoCode(null);
      if (autoCode) setCode(autoCode);
      void latest.current.submit(autoCode);
    };
    const timer = setTimeout(() => consume(useOnboardingStore.getState().autoCode), 0);
    const unsubscribe = useOnboardingStore.subscribe((s) => consume(s.autoCode));
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  // Offline while checking: retry automatically when the connection returns.
  React.useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        const { code: current, problem: last, submit: retry } = latest.current;
        if (state.isConnected && last?.kind === 'offline' && current.length === CODE_LENGTH) {
          void retry(current);
        }
      }),
    [],
  );

  const handleChange = (text: string) => {
    // After a wrong code the old digits are "selected": typing replaces them.
    const next = problem?.kind === 'wrongCode' && text.length > code.length ? text.slice(-1) : text;
    setCode(next);
    if (problem?.kind === 'wrongCode') setProblem(null);
    if (next.length === CODE_LENGTH) void submit(next);
  };

  const resend = async () => {
    if (!pending || resending) return;
    setResending(true);
    setProblem(null);
    try {
      const verificationId = await startPhoneVerification(pending.e164, {
        forceResend: true,
        onAutoVerified: (_id, c) => useOnboardingStore.getState().setAutoCode(c ?? ''),
      });
      useOnboardingStore.getState().setPending({ ...pending, verificationId, sentAt: Date.now() });
      setNow(Date.now());
      setCode('');
      setCodeSent(true);
      setTimeout(() => setCodeSent(false), 3000);
    } catch (error) {
      setProblem(classifyAuthError(error));
    } finally {
      setResending(false);
    }
  };

  if (!pending) return null;

  const secondsLeft = resendSecondsLeft(pending.sentAt, now);
  const locked = problem?.kind === 'tooMany';
  const expired = problem?.kind === 'expired';
  const message = problem ? codeErrorMessage(problem) : null;

  return (
    <FormScreen testID={TestIds.code.screen}>
      <Text testID={TestIds.code.title} variant="title1">
        {S.code.title}
      </Text>
      <View className="flex-row flex-wrap items-center">
        <Text testID={TestIds.code.sentTo} variant="subhead" className="text-muted-foreground">
          {fmt(S.code.sentTo, { phone: formatInternational(pending.e164) })}{' '}
        </Text>
        <Button
          variant="link"
          size="sm"
          className="min-h-12 px-2"
          testID={TestIds.code.change}
          accessibilityLabel={S.code.changeLabel}
          onPress={() => router.back()}
        >
          <Text variant="subhead">{S.code.change}</Text>
        </Button>
      </View>

      <View className="mt-4">
        <CodeField
          testID={TestIds.code.codeInput}
          inputRef={inputRef}
          value={code}
          onChange={handleChange}
          error={problem?.kind === 'wrongCode'}
          dimmed={checking}
          editable={!checking && !locked}
          shakeKey={shakeKey}
        />
      </View>

      <View testID={TestIds.code.status} className="min-h-6">
        {checking ? (
          <View
            className="flex-row items-center gap-2"
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={S.code.checking}
          >
            <ActivityIndicator size="small" />
            <Text variant="subhead" className="text-muted-foreground">
              {S.code.checking}
            </Text>
          </View>
        ) : (
          <ErrorLine message={message} />
        )}
        {codeSent && !message ? <ErrorLine tone="muted" message={S.code.codeSent} /> : null}
      </View>

      {expired ? (
        <Button
          testID={TestIds.code.sendNewCode}
          variant="secondary"
          disabled={resending}
          onPress={() => void resend()}
        >
          <Text>{S.code.sendNew}</Text>
        </Button>
      ) : (
        <Button
          testID={TestIds.code.resend}
          variant="ghost"
          className="self-start"
          disabled={secondsLeft > 0 || resending || locked}
          onPress={() => void resend()}
        >
          <Text className={secondsLeft > 0 ? 'text-muted-foreground' : 'text-primary'}>
            {secondsLeft > 0
              ? fmt(S.code.resendIn, { time: formatCountdown(secondsLeft) })
              : S.code.resend}
          </Text>
        </Button>
      )}
    </FormScreen>
  );
}
