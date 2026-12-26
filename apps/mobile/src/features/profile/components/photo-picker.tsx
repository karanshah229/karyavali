import { Camera, Images, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  OptionMenu,
  type MenuHandle,
  type MenuOption,
} from '@/features/tasks/components/option-menu';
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
 * Remove photo (when set), the same sheet as "Add attachment" on a task (KD-88). Square crop via
 * the system picker.
 */
export function PhotoPicker({ name, uri, onChange, avatarTestID, buttonTestID }: PhotoPickerProps) {
  const menu = React.useRef<MenuHandle>(null);
  const label = uri ? S.profileSetup.changePhoto : S.profileSetup.addPhoto;

  const openMenu = () => {
    // The name field may have the keyboard up (O5 focuses it): it would cover the sheet.
    Keyboard.dismiss();
    menu.current?.present();
  };

  // OptionMenu calls this once its sheet has closed, so Android can show the picker or the alert.
  const choose = async (key: string) => {
    if (key === 'remove') {
      onChange(null);
      return;
    }
    const picked = await pickPhoto(key === 'camera' ? 'camera' : 'library').catch(() => null);
    if (picked) onChange(picked);
  };

  const options: MenuOption[] = [
    {
      key: 'camera',
      label: S.profileSetup.takePhoto,
      icon: Camera,
      testID: TestIds.photoMenu.takePhoto,
    },
    {
      key: 'library',
      label: S.profileSetup.choosePhoto,
      icon: Images,
      testID: TestIds.photoMenu.choosePhoto,
    },
  ];
  if (uri) {
    options.push({
      key: 'remove',
      label: S.profileSetup.removePhoto,
      icon: Trash2,
      destructive: true,
      testID: TestIds.photoMenu.removePhoto,
    });
  }

  return (
    <View className="items-center gap-1">
      <Pressable
        testID={avatarTestID}
        onPress={openMenu}
        accessibilityRole="button"
        accessibilityLabel={`${S.profileSetup.photoLabel}. ${label}`}
        className="rounded-full"
      >
        <PersonAvatar name={name} uri={uri} size="xl" />
      </Pressable>
      <Button variant="link" testID={buttonTestID} onPress={openMenu}>
        <Text>{label}</Text>
      </Button>
      <OptionMenu
        ref={menu}
        title={label}
        testID={TestIds.photoMenu.sheet}
        sections={[{ options }]}
        onSelect={(key) => void choose(key)}
      />
    </View>
  );
}
