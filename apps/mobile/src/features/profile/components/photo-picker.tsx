import * as React from 'react';
import { Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

import { pickPhoto } from '../data/avatar';

type PhotoPickerProps = {
  name: string;
  /** Current photo (local file or URL). */
  uri: string | null;
  onChange(uri: string | null): void;
  avatarTestID: string;
  buttonTestID: string;
};

/**
 * 96 pt avatar with "Add photo" / "Change photo" (O5, P2). Menu: Take photo, Choose photo,
 * Remove photo (when set). Square crop via the system picker.
 */
export function PhotoPicker({ name, uri, onChange, avatarTestID, buttonTestID }: PhotoPickerProps) {
  const [open, setOpen] = React.useState(false);
  const label = uri ? S.profileSetup.changePhoto : S.profileSetup.addPhoto;

  const choose = async (source: 'camera' | 'library') => {
    setOpen(false);
    const picked = await pickPhoto(source).catch(() => null);
    if (picked) onChange(picked);
  };

  return (
    <View className="items-center gap-1">
      <Pressable
        testID={avatarTestID}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${S.profileSetup.photoLabel}. ${label}`}
        className="rounded-full"
      >
        <PersonAvatar name={name} uri={uri} size="xl" />
      </Pressable>
      <Button variant="link" testID={buttonTestID} onPress={() => setOpen(true)}>
        <Text>{label}</Text>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent testID={TestIds.photoMenu.sheet}>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          <View className="gap-2">
            <Button
              variant="secondary"
              testID={TestIds.photoMenu.takePhoto}
              onPress={() => void choose('camera')}
            >
              <Text>{S.profileSetup.takePhoto}</Text>
            </Button>
            <Button
              variant="secondary"
              testID={TestIds.photoMenu.choosePhoto}
              onPress={() => void choose('library')}
            >
              <Text>{S.profileSetup.choosePhoto}</Text>
            </Button>
            {uri ? (
              <Button
                variant="ghost"
                testID={TestIds.photoMenu.removePhoto}
                onPress={() => {
                  setOpen(false);
                  onChange(null);
                }}
              >
                <Text className="text-destructive">{S.profileSetup.removePhoto}</Text>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              testID={TestIds.photoMenu.cancel}
              onPress={() => setOpen(false)}
            >
              <Text>{S.common.cancel}</Text>
            </Button>
          </View>
        </DialogContent>
      </Dialog>
    </View>
  );
}
