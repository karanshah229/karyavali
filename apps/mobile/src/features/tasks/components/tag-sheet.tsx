import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Plus, Square, SquareCheck } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { validateTagName, type Tag } from '@karyavali/shared';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';

import { nextTagColor, type TagColor } from './meta';
import { TagDot } from './tag-pill';
import { foldText } from '../domain/text';
import { taskStrings as T } from '../strings';

export type TagSheetHandle = { present(selected: readonly string[]): void };

function colorName(color: string | null | undefined): string {
  const names: Record<string, string> = T.tags.colors;
  return names[color ?? ''] ?? T.tags.colors.gray;
}

type TagSheetProps = {
  ref?: React.Ref<TagSheetHandle>;
  tags: Readonly<Record<string, Tag>>;
  /** Only the project owner edits tags (data-model: owner edits project settings). */
  canCreate: boolean;
  /** Creates a tag and returns its id (src/data createTag). */
  onCreate(name: string, color: TagColor): string;
  onApply(tagIds: string[]): void;
};

/**
 * T7 Tag picker (sheet): "Search or create tag" field, project tags with a colour dot and a
 * checkbox, "Create "{text}"" when nothing matches. Changes apply on Done (one write).
 */
export function TagSheet({ ref, tags, canCreate, onCreate, onApply }: TagSheetProps) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const [selected, setSelected] = React.useState<string[]>([]);
  const [query, setQuery] = React.useState('');
  const initial = React.useRef<string[]>([]);

  React.useImperativeHandle(ref, () => ({
    present: (ids) => {
      initial.current = [...ids];
      setSelected([...ids]);
      setQuery('');
      sheet.current?.present();
    },
  }));

  const entries = React.useMemo(
    () =>
      Object.entries(tags).sort(([, a], [, b]) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      ),
    [tags],
  );
  const q = foldText(query.trim());
  const visible = q ? entries.filter(([, t]) => foldText(t.name).includes(q)) : entries;
  const exact = entries.some(([, t]) => foldText(t.name) === q);
  const trimmed = query.trim();
  const canOfferCreate = canCreate && !!trimmed && !exact && validateTagName(trimmed) === null;

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const create = () => {
    const id = onCreate(trimmed, nextTagColor(entries.map(([, t]) => t.color)));
    setSelected((s) => [...s, id]);
    setQuery('');
  };

  const done = () => {
    const before = initial.current;
    const changed =
      before.length !== selected.length || before.some((id) => !selected.includes(id));
    if (changed) onApply(selected);
    sheet.current?.dismiss();
  };

  return (
    <Sheet
      ref={sheet}
      accessibilityLabel={T.tags.pickerTitle}
      snapPoints={['60%', '90%']}
      enableDynamicSizing={false}
    >
      <SheetView>
        <View
          testID={TestIds.tagPicker.sheet}
          className="gap-2 px-4"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          <View className="flex-row items-center justify-between">
            <Text variant="title3">{T.tags.pickerTitle}</Text>
            <Button variant="ghost" testID={TestIds.tagPicker.done} onPress={done}>
              <Text className="text-primary">{T.tags.done}</Text>
            </Button>
          </View>
          <BottomSheetTextInput
            testID={TestIds.tagPicker.search}
            value={query}
            onChangeText={setQuery}
            placeholder={T.tags.search}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={T.tags.search}
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => (canOfferCreate ? create() : undefined)}
            className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
          {canOfferCreate ? (
            <Pressable
              testID={TestIds.tagPicker.create}
              onPress={create}
              className="min-h-12 flex-row items-center gap-3 py-2 active:bg-accent"
              accessibilityRole="button"
              accessibilityLabel={fmt(T.tags.create, { text: trimmed })}
            >
              <Icon as={Plus} size={20} className="text-primary" />
              <Text className="flex-1 text-primary">{fmt(T.tags.create, { text: trimmed })}</Text>
            </Pressable>
          ) : null}
          {entries.length === 0 && !trimmed ? (
            <Text variant="muted" className="py-2">
              {canCreate ? T.tags.noTags : T.tags.ownerOnly}
            </Text>
          ) : null}
          {visible.map(([id, tag]) => {
            const on = selected.includes(id);
            return (
              <Pressable
                key={id}
                testID={TestIds.tagPicker.row(id)}
                onPress={() => toggle(id)}
                className="min-h-12 flex-row items-center gap-3 py-2 active:bg-accent"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${tag.name}, ${colorName(tag.color)}`}
              >
                <TagDot color={tag.color} />
                <Text className="flex-1">{tag.name}</Text>
                <Icon
                  as={on ? SquareCheck : Square}
                  size={22}
                  className={on ? 'text-primary' : 'text-input'}
                />
              </Pressable>
            );
          })}
        </View>
      </SheetView>
    </Sheet>
  );
}
