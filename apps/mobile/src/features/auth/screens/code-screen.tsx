import * as React from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useAuthStore } from '@/stores/auth';

/**
 * O4 Enter code (ux-spec §10). Placeholder: wave 2 builds the 6-box code field, auto-submit,
 * resend countdown and the Firebase confirmation. "Verify" here only advances the stubbed
 * session so the shell can be reviewed.
 */
export function CodeScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const [code, setCode] = React.useState('');
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View className="flex-1 gap-3 px-4 pt-4">
        <Text variant="title1">Enter the code</Text>
        <Text variant="subhead" className="text-muted-foreground">
          Sent to your phone number.
        </Text>
        <Input
          className="mt-4"
          value={code}
          onChangeText={setCode}
          accessibilityLabel="Verification code, 6 digits"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={6}
          autoFocus
        />
      </View>
      <View className="px-4 pb-6">
        <Button
          size="lg"
          disabled={code.length !== 6}
          onPress={() =>
            setSession('needsProfile', { uid: 'stub', phoneNumber: null, displayName: null })
          }
        >
          <Text>Verify</Text>
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
