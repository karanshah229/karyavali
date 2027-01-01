import { Check, X } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';

import { BarButton } from './tool-button';
import { MAX_TEXT, tidyText } from '../domain/mark-text';
import { ME } from '../strings';

const IDS = TestIds.markText;

/** What a Text mark says (KD-87 slice 3). The box is at the top, so the keyboard never covers it. */
export function MarkTextEditor({
  text,
  top,
  onDone,
  onClose,
}: {
  text: string;
  top: number;
  /** '' takes the text off the photo. */
  onDone(text: string): void;
  onClose(): void;
}) {
  const [value, setValue] = React.useState(text);
  const done = () => onDone(tidyText(value));
  return (
    <View testID={IDS.screen} className="flex-1 bg-card">
      <View className="flex-row items-center gap-1 px-2 pb-1" style={{ paddingTop: top + 4 }}>
        <BarButton icon={X} label={ME.close} onPress={onClose} testID={IDS.close} />
        <Text variant="headline" role="heading" className="flex-1" numberOfLines={1}>
          {ME.toolNames.text}
        </Text>
        <Button testID={IDS.done} onPress={done}>
          <Icon as={Check} size="md" className="text-primary-foreground" />
          <Text>{ME.done}</Text>
        </Button>
      </View>
      <View className="gap-1 px-4 pt-2">
        <Input
          testID={IDS.input}
          value={value}
          onChangeText={setValue}
          autoFocus
          multiline
          maxLength={MAX_TEXT}
          className="max-h-48 min-h-24"
          textAlignVertical="top"
          accessibilityLabel={ME.marks.textLabel}
          placeholder={ME.marks.textHint}
        />
        <Text variant="footnote" className="text-muted-foreground">
          {fmt(ME.marks.textCount, { n: value.length, m: MAX_TEXT })}
        </Text>
      </View>
    </View>
  );
}
