import { Stack, useRouter } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';
import { formatInternational } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';

import { PhotoPicker } from '../components/photo-picker';
import { cleanName, NAME_MAX, saveProfile, uploadPhotoInBackground } from '../data/save-profile';
import { useOwnAvatar } from '../hooks/use-own-avatar';
import { useLocalProfile } from '../stores/local-profile';

/** P2 Edit profile (ux-spec §10): name, photo, read-only phone number. */
export function EditProfileScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const savedName = useAuthStore((s) => s.profile?.displayName ?? '');
  const phone = useAuthStore((s) => s.user?.phoneNumber ?? null);
  const savedAvatar = useOwnAvatar();
  const photoState = useLocalProfile((s) => s.photoState);
  const failedUri = useLocalProfile((s) => s.localAvatarUri);
  const [name, setName] = React.useState(savedName);
  const [photo, setPhoto] = React.useState<string | null>(savedAvatar);
  const [saving, setSaving] = React.useState(false);

  const photoChanged = photo !== savedAvatar;
  const changed = cleanName(name) !== cleanName(savedName) || photoChanged;
  const valid = cleanName(name).length > 0;
  const canSave = changed && valid && !saving && !!pid;

  const save = async () => {
    if (!canSave || !pid) return;
    setSaving(true);
    try {
      await saveProfile(
        pid,
        name,
        !photoChanged ? { kind: 'keep' } : photo ? { kind: 'set', uri: photo } : { kind: 'remove' },
      );
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: S.editProfile.title,
          headerRight: () => (
            <Button
              variant="ghost"
              testID={TestIds.editProfile.save}
              disabled={!canSave}
              onPress={() => void save()}
            >
              <Text className="font-semibold text-primary">{S.common.save}</Text>
            </Button>
          ),
        }}
      />
      <FormScreen testID={TestIds.editProfile.screen}>
        <PhotoPicker
          name={name}
          uri={photo}
          onChange={setPhoto}
          avatarTestID={TestIds.editProfile.avatar}
          buttonTestID={TestIds.editProfile.photoButton}
        />
        {photoState === 'failed' && failedUri && pid ? (
          <View
            testID={TestIds.editProfile.photoError}
            className="flex-row flex-wrap items-center gap-2"
          >
            <View className="flex-1">
              <ErrorLine message={S.editProfile.photoFailed} />
            </View>
            <Button variant="link" onPress={() => void uploadPhotoInBackground(pid, failedUri)}>
              <Text>{S.common.tryAgain}</Text>
            </Button>
          </View>
        ) : null}
        <View className="gap-2">
          <Label nativeID="edit-name">{S.profileSetup.name}</Label>
          <Input
            testID={TestIds.editProfile.nameInput}
            value={name}
            onChangeText={setName}
            onSubmitEditing={() => void save()}
            accessibilityLabel={S.profileSetup.name}
            accessibilityLabelledBy="edit-name"
            textContentType="name"
            autoCapitalize="words"
            returnKeyType="done"
            maxLength={NAME_MAX}
          />
          <ErrorLine
            testID={TestIds.editProfile.nameError}
            message={valid ? null : S.profileSetup.nameRequired}
          />
        </View>
        {phone ? (
          <ListSection footer={S.editProfile.phoneFootnote}>
            <ListRow
              testID={TestIds.editProfile.phoneRow}
              title={S.editProfile.phone}
              value={formatInternational(phone)}
            />
          </ListSection>
        ) : null}
      </FormScreen>
    </>
  );
}
