import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { validateTagName, type Tag } from '@karyavali/shared';

import { EmptyRow } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';

import { nextTagColor, type TagColor } from './meta';
import { TagDot } from './tag-pill';
import { foldText } from '../domain/text';
import { taskStrings as T } from '../strings';

/** KD-60: the tags of several tasks. */
export type SeveralTags = {
  /** On how many of the tasks each tag is; absent: on none. */
  counts: ReadonlyMap<string, number>;
  total: number;
  /** "On 2 of 5 tasks", under a tag that is on some of them. */
  label(count: number): string;
};

export type TagSheetHandle = {
  present(selected: readonly string[]): void;
  /** A tag on some of the tasks starts as mixed: left alone unless it is tapped. */
  presentSeveral(several: SeveralTags): void;
};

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
  onApplySeveral?(change: { add: string[]; remove: string[] }): void;
};

/**
 * T7 Tag picker (sheet): "Search or create tag" field, project tags with a colour dot and a
 * checkbox, "Create "{text}"" when nothing matches. Changes apply on Done (one write).
 */
export function TagSheet({
  ref,
  tags,
  canCreate,
  onCreate,
  onApply,
  onApplySeveral,
}: TagSheetProps) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = React.useState<string[]>([]);
  const [query, setQuery] = React.useState('');
  const initial = React.useRef<string[]>([]);
  const [several, setSeveral] = React.useState<SeveralTags | null>(null);
  const [mixed, setMixed] = React.useState<string[]>([]);

  const open = (ids: readonly string[], of: SeveralTags | null, some: string[]) => {
    initial.current = [...ids];
    setSelected([...ids]);
    setSeveral(of);
    setMixed(some);
    setQuery('');
    sheet.current?.present();
  };
  React.useImperativeHandle(ref, () => ({
    present: (ids) => open(ids, null, []),
    presentSeveral: (of) => {
      const on = [...of.counts].filter(([, n]) => n > 0);
      open(
        on.filter(([, n]) => n >= of.total).map(([id]) => id),
        of,
        on.filter(([, n]) => n < of.total).map(([id]) => id),
      );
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

  const isPartial = (id: string) => {
    const n = several?.counts.get(id) ?? 0;
    return several !== null && n > 0 && n < several.total;
  };
  /** Off → on → off; a tag on some of the tasks: as it is → on all → off all → as it is. */
  const toggle = (id: string) => {
    if (mixed.includes(id)) {
      setMixed((m) => m.filter((x) => x !== id));
      setSelected((s) => [...s, id]);
    } else if (selected.includes(id)) setSelected((s) => s.filter((x) => x !== id));
    else if (isPartial(id)) setMixed((m) => [...m, id]);
    else setSelected((s) => [...s, id]);
  };

  const create = () => {
    const id = onCreate(trimmed, nextTagColor(entries.map(([, t]) => t.color)));
    setSelected((s) => [...s, id]);
    setQuery('');
  };

  const done = () => {
    if (several) {
      const add = selected.filter((id) => (several.counts.get(id) ?? 0) < several.total);
      const remove = [...several.counts]
        .filter(([id, n]) => n > 0 && !selected.includes(id) && !mixed.includes(id))
        .map(([id]) => id);
      sheet.current?.dismiss();
      if (add.length + remove.length > 0) onApplySeveral?.({ add, remove });
      return;
    }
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
      <SheetView testID={TestIds.tagPicker.sheet}>
        {/* A picker: "Done" applies the ticks; the scrim or Back leaves the tags unchanged. */}
        <SheetHeader
          title={T.tags.pickerTitle}
          action={{ label: T.tags.done, onPress: done, testID: TestIds.tagPicker.done }}
        />
        <View className="gap-2 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
          <SearchField
            testID={TestIds.tagPicker.search}
            value={query}
            onChangeText={setQuery}
            placeholder={T.tags.search}
            returnKeyType="done"
            onSubmitEditing={() => (canOfferCreate ? create() : undefined)}
          />
          {/* One filled group (audit F8): the "Create" row, then the tags, under inset hairlines. */}
          {canOfferCreate || visible.length > 0 ? (
            <ListSection>
              {canOfferCreate ? (
                <ListRow
                  testID={TestIds.tagPicker.create}
                  icon={Plus}
                  primary
                  title={fmt(T.tags.create, { text: trimmed })}
                  onPress={create}
                />
              ) : null}
              {visible.map(([id, tag]) => (
                <ListRow
                  key={id}
                  testID={TestIds.tagPicker.row(id)}
                  avatar={<TagDot color={tag.color} />}
                  title={tag.name}
                  subtitle={isPartial(id) ? several?.label(several.counts.get(id) ?? 0) : null}
                  selected={mixed.includes(id) ? 'mixed' : selected.includes(id)}
                  selectionRole="checkbox"
                  onPress={() => toggle(id)}
                  accessibilityLabel={[
                    tag.name,
                    colorName(tag.color),
                    isPartial(id) ? several?.label(several.counts.get(id) ?? 0) : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                />
              ))}
            </ListSection>
          ) : null}
          {entries.length === 0 && !trimmed ? (
            <ListSection>
              <EmptyRow text={canCreate ? T.tags.noTags : T.tags.ownerOnly} />
            </ListSection>
          ) : null}
        </View>
      </SheetView>
    </Sheet>
  );
}
