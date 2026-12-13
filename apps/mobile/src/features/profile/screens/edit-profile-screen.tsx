import { Stack } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { ErrorLine } from '@/components/error-line';
import { FormScreen } from '@/components/form-screen';
import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { fmt, S } from '@/i18n';
import { formatInternational } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';

import { PhotoPicker } from '../components/photo-picker';
import { cleanName, NAME_MAX, saveProfile, uploadPhotoInBackground } from '../data/save-profile';
import { useOwnAvatar } from '../hooks/use-own-avatar';
import { useLocalProfile } from '../stores/local-profile';

/**
 * P2 Edit profile (ux-spec §10): name, photo, read-only phone number. No Save (D14): the name saves
 * after a typing pause, on blur or when leaving; an emptied name goes back with a message. A new
 * photo saves at once; Remove photo asks first (D15).
 */
export function EditProfileScreen() {
  const pid = useAuthStore((s) => s.pid);
  const savedName = useAuthStore((s) => s.profile?.displayName ?? '');
  const pendingName = useLocalProfile((s) => s.pendingName);
  const phone = useAuthStore((s) => s.user?.phoneNumber ?? null);
  const savedAvatar = useOwnAvatar();
  const photoState = useLocalProfile((s) => s.photoState);
  const failedUri = useLocalProfile((s) => s.localAvatarUri);
  const [photo, setPhoto] = React.useState<string | null>(savedAvatar);
  const { confirm, element: confirmElement } = useConfirm();
  const nameField = useAutosaveText({
    saved: pendingName ?? savedName,
    valid: (value) => cleanName(value).length > 0,
    save: (value) => pid && void saveProfile(pid, value, { kind: 'keep' }),
  });
  const name = nameField.value;

  const changePhoto = (uri: string | null) => {
    if (!pid || uri === photo) return;
    if (uri) {
      setPhoto(uri);
      void saveProfile(pid, name, { kind: 'set', uri });
      return;
    }
    confirm({
      title: S.editProfile.removePhotoTitle,
      confirmLabel: S.editProfile.removePhotoConfirm,
      confirmTestID: TestIds.editProfile.removePhotoConfirm,
      onConfirm: () => {
        setPhoto(null);
        void saveProfile(pid, name, { kind: 'remove' });
      },
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: S.editProfile.title }} />
      <FormScreen testID={TestIds.editProfile.screen}>
        <PhotoPicker
          name={name}
          uri={photo}
          onChange={changePhoto}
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
            onChangeText={nameField.onChangeText}
            onBlur={nameField.onBlur}
            onSubmitEditing={nameField.flush}
            accessibilityLabel={S.profileSetup.name}
            accessibilityLabelledBy="edit-name"
            textContentType="name"
            autoCapitalize="words"
            returnKeyType="done"
            maxLength={NAME_MAX}
          />
          <ErrorLine
            testID={TestIds.editProfile.nameError}
            message={
              nameField.reverted !== null
                ? fmt(S.editProfile.nameReverted, { name: nameField.reverted })
                : cleanName(name).length === 0
                  ? S.profileSetup.nameRequired
                  : null
            }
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
      {confirmElement}
    </>
  );
}
