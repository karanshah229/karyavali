import { useRouter } from 'expo-router';
import * as React from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';

/**
 * O2 Phone number (ux-spec §10). Placeholder with the final structure and copy. Wave 2 adds the
 * country sheet (O3), as-you-type formatting, validation and Firebase phone sign-in.
 */
export function PhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = React.useState('');
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View className="flex-1 gap-3 px-4 pt-4">
        <Text variant="title1">Your phone number</Text>
        <Text variant="subhead" className="text-muted-foreground">
          {"We'll text you a code to confirm it's you. Carrier rates may apply."}
        </Text>
        <View className="mt-4 flex-row gap-2">
          <Button variant="outline" accessibilityLabel="Country code, India, plus 91">
            <Text>+91</Text>
          </Button>
          <Input
            className="flex-1"
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            accessibilityLabel="Phone number"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            autoFocus
          />
        </View>
      </View>
      <View className="px-4 pb-6">
        <Button size="lg" disabled={phone.trim().length === 0} onPress={() => router.push('/code')}>
          <Text>Send code</Text>
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
