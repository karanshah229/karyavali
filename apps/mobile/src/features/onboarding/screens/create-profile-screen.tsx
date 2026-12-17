import * as React from 'react';
import { View } from 'react-native';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { PhotoPicker } from '@/features/profile/components/photo-picker';
import { cleanName, NAME_MAX, saveProfile } from '@/features/profile/data/save-profile';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { useSetupStore } from '../stores/setup';

/** O5 Your profile (ux-spec §10): name (required) and photo (optional), no Back. */
export function CreateProfileScreen() {
  const pid = useAuthStore((s) => s.pid);
  const [name, setName] = React.useState('');
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [showError, setShowError] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const valid = cleanName(name).length > 0;

  const done = async () => {
    if (!valid) {
      setShowError(true);
      return;
    }
    if (!pid || saving) return;
    setSaving(true);
    // O6 starts with the language slide for this new account; set before the app opens.
    useSetupStore.getState().markNewSignUp(pid);
    try {
      await saveProfile(pid, name, photo ? { kind: 'set', uri: photo } : { kind: 'keep' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormScreen
      testID={TestIds.profileSetup.screen}
      topInset
      footer={
        <Button
          size="lg"
          testID={TestIds.profileSetup.done}
          disabled={!valid || saving}
          accessibilityState={{ disabled: !valid || saving, busy: saving }}
          onPress={() => void done()}
        >
          <Text>{S.profileSetup.done}</Text>
        </Button>
      }
    >
      <Text testID={TestIds.profileSetup.title} variant="title1" className="mt-8">
        {S.profileSetup.title}
      </Text>
      <Text variant="subhead" className="text-muted-foreground">
        {S.profileSetup.body}
      </Text>
      <View className="mt-4">
        <PhotoPicker
          name={name}
          uri={photo}
          onChange={setPhoto}
          avatarTestID={TestIds.profileSetup.avatar}
          buttonTestID={TestIds.profileSetup.photoButton}
        />
      </View>
      <View className="mt-2 gap-2">
        <Label nativeID="profile-name">{S.profileSetup.name}</Label>
        <Input
          testID={TestIds.profileSetup.nameInput}
          value={name}
          onChangeText={(text) => {
            setName(text);
            if (showError) setShowError(false);
          }}
          onSubmitEditing={() => void done()}
          accessibilityLabelledBy="profile-name"
          accessibilityLabel={S.profileSetup.name}
          textContentType="name"
          autoComplete="name"
          autoCapitalize="words"
          returnKeyType="done"
          maxLength={NAME_MAX}
          autoFocus
        />
        <ErrorLine
          testID={TestIds.profileSetup.nameError}
          message={showError ? S.profileSetup.nameRequired : null}
        />
      </View>
    </FormScreen>
  );
}
