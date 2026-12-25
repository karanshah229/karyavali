import * as React from 'react';
import { Animated, TextInput, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { S } from '@/i18n';
import { cn } from '@/lib/utils';

export const CODE_LENGTH = 6;

type CodeFieldProps = {
  value: string;
  onChange(value: string): void;
  error?: boolean;
  dimmed?: boolean;
  editable?: boolean;
  /** Increments to play the wrong-code shake (skipped with Reduce Motion). */
  shakeKey?: number;
  testID: string;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
};

/**
 * Six boxes over one hidden TextInput (ux-spec O4): one field for screen readers
 * ("Verification code, 6 digits"), system autofill (oneTimeCode / sms-otp) and paste.
 */
export function CodeField({
  value,
  onChange,
  error,
  dimmed,
  editable = true,
  shakeKey = 0,
  testID,
  inputRef,
}: CodeFieldProps) {
  const localRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const ref = inputRef ?? localRef;
  const reduceMotion = useReduceMotion();
  const [shake] = React.useState(() => new Animated.Value(0));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!shakeKey || reduceMotion) return;
    const step = (to: number) =>
      Animated.timing(shake, { toValue: to, duration: 50, useNativeDriver: true });
    Animated.sequence([step(6), step(-6), step(6), step(-6), step(6), step(0)]).start();
  }, [shakeKey, reduceMotion, shake]);

  const digits = value.split('');
  const activeIndex = Math.min(value.length, CODE_LENGTH - 1);

  return (
    // Plain container (not pressable): the transparent input on top receives taps, and the
    // only TalkBack stop is the input itself ("Verification code, 6 digits").
    <View>
      <Animated.View
        className="flex-row justify-between gap-2"
        style={{ transform: [{ translateX: shake }] }}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const active = focused && editable && i === activeIndex;
          return (
            <View
              key={i}
              // KD-72: without this, Android moves the digit out of its box when the box stops being
              // dimmed, which blanks the app if the screen is leaving (react-native-screens 4677).
              collapsable={false}
              className={cn(
                'min-h-14 flex-1 items-center justify-center rounded-control border bg-card',
                error
                  ? 'border-2 border-destructive'
                  : active
                    ? 'border-2 border-ring'
                    : 'border-input',
                dimmed && 'opacity-40',
              )}
            >
              <Text variant="title2">{digits[i] ?? ''}</Text>
            </View>
          );
        })}
      </Animated.View>
      <TextInput
        ref={ref}
        testID={testID}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={CODE_LENGTH}
        editable={editable}
        autoFocus
        selectTextOnFocus
        caretHidden
        accessibilityLabel={S.code.fieldLabel}
        accessibilityState={{ disabled: !editable }}
        // Covers the boxes so taps focus it and screen readers find one field; text is invisible.
        className="absolute inset-0 text-transparent"
        style={{ color: 'transparent', opacity: 0.02 }}
      />
    </View>
  );
}
