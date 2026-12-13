import {
  Bold,
  Check,
  Heading,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, TextInput, useWindowDimensions, View } from 'react-native';

import { LIMITS } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, formatNumber } from '@/i18n';
import { cn } from '@/lib/utils';

import { MarkdownView } from './markdown-view';
import { applyFormat, type Format, type Selection } from '../domain/markdown';
import { useAutosave } from '../hooks/use-autosave';
import { useFocusRegion } from '../hooks/use-outside-tap';
import { taskStrings as T } from '../strings';

const MAX = LIMITS.taskDescription;
const COUNTER_FROM = 9000;
/** F-4d x: the notes box shows at most 6 lines, then scrolls (body line height per platform). */
const NOTES_MAX_LINES = 6;
const LINE_HEIGHT = Platform.OS === 'ios' ? 22 : 24;

export type DescriptionEditorHandle = { format(f: Format): void; done(): void };

type Props = {
  ref?: React.Ref<DescriptionEditorHandle>;
  value: string;
  onSave(value: string): void;
  readOnly?: boolean;
  onEditingChange?(editing: boolean): void;
};

/**
 * T9 Description editor, in place: tap the notes to edit; light markdown is stored and rendered
 * when editing ends. Saves after a 1 s pause and on blur (§14.5). The formatting bar sits inside
 * the box at its top (F-4d x); a tap outside the box ends editing (F-4d ix b).
 */
export function DescriptionEditor({ ref, value, onSave, readOnly, onEditingChange }: Props) {
  const { colors } = useColorScheme();
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const box = React.useRef<React.ComponentRef<typeof View>>(null);
  const { fontScale } = useWindowDimensions();
  const maxBoxHeight = NOTES_MAX_LINES * LINE_HEIGHT * Math.max(1, fontScale) + 24;
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(value);
  const [selection, setSelection] = React.useState<Selection>({
    start: value.length,
    end: value.length,
  });
  const autosave = useAutosave(value, onSave);

  const setEditingState = (next: boolean) => {
    setEditing(next);
    onEditingChange?.(next);
  };

  const change = (next: string) => {
    setText(next);
    autosave.change(next);
  };

  const formatWith = (f: Format) => {
    const r = applyFormat(text, selection, f);
    if (r.text.length > MAX) return;
    change(r.text);
    setSelection(r.selection);
    input.current?.focus();
  };

  React.useImperativeHandle(ref, () => ({
    format: formatWith,
    done: () => input.current?.blur(),
  }));

  // F-4d ix(b): a tap anywhere outside the box (or closing the keyboard) ends editing.
  useFocusRegion(editing, box, () => input.current?.blur());

  if (!editing) {
    const empty = !value.trim();
    return (
      <Pressable
        testID={TestIds.task.description}
        disabled={readOnly}
        onPress={() => {
          setText(value);
          setSelection({ start: value.length, end: value.length });
          setEditingState(true);
        }}
        className="min-h-12 justify-center rounded-lg bg-card px-4 py-3 active:bg-accent"
        accessibilityRole="button"
        accessibilityLabel={empty ? T.detail.notesPlaceholder : T.detail.notesLabel}
        accessibilityHint={readOnly ? undefined : T.detail.notesPlaceholder}
      >
        {empty ? (
          <Text className="text-muted-foreground">{T.detail.notesPlaceholder}</Text>
        ) : (
          <MarkdownView source={value} />
        )}
      </Pressable>
    );
  }

  return (
    <View className="gap-1">
      {/*
        F-4d x: one box: the formatting bar sits inside it at the top; the text shows at most
        6 lines, then scrolls inside the box (the screen's scroll view keeps working).
      */}
      <View
        ref={box}
        collapsable={false}
        className="overflow-hidden rounded-lg border border-input bg-card"
      >
        <FormatToolbar onFormat={(f) => formatWith(f)} onDone={() => input.current?.blur()} />
        <TextInput
          ref={input}
          testID={TestIds.task.descriptionInput}
          autoFocus
          multiline
          scrollEnabled
          value={text}
          selection={selection}
          onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
          onChangeText={change}
          onBlur={() => {
            autosave.flush();
            setEditingState(false);
          }}
          maxLength={MAX}
          placeholder={T.detail.notesPlaceholder}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={T.detail.notesLabel}
          textAlignVertical="top"
          style={{ maxHeight: maxBoxHeight }}
          className="min-h-24 px-4 py-3 text-foreground ios:text-body-ios android:text-body-android"
        />
      </View>
      {text.length >= COUNTER_FROM ? (
        <Text
          testID={TestIds.task.descriptionCounter}
          variant="footnote"
          className={cn(
            'text-right text-muted-foreground',
            text.length >= MAX && 'text-destructive',
          )}
          accessibilityLiveRegion="polite"
        >
          {fmt(T.editor.counter, { n: formatNumber(text.length), max: formatNumber(MAX) })}
        </Text>
      ) : null}
    </View>
  );
}

const TOOLS: { format: Format; icon: LucideIcon; label: string; testID: string }[] = [
  {
    format: 'bold',
    icon: Bold,
    get label() {
      return T.editor.bold;
    },
    testID: TestIds.editor.bold,
  },
  {
    format: 'italic',
    icon: Italic,
    get label() {
      return T.editor.italic;
    },
    testID: TestIds.editor.italic,
  },
  {
    format: 'bulleted',
    icon: List,
    get label() {
      return T.editor.bulleted;
    },
    testID: TestIds.editor.bulleted,
  },
  {
    format: 'numbered',
    icon: ListOrdered,
    get label() {
      return T.editor.numbered;
    },
    testID: TestIds.editor.numbered,
  },
  {
    format: 'heading',
    icon: Heading,
    get label() {
      return T.editor.heading;
    },
    testID: TestIds.editor.heading,
  },
];

/** Formatting bar of T9, at the top of the notes box: Bold, Italic, Bulleted list, Numbered list, Heading, Done. */
export function FormatToolbar({ onFormat, onDone }: { onFormat(f: Format): void; onDone(): void }) {
  return (
    <View
      testID={TestIds.editor.toolbar}
      className="flex-row flex-wrap items-center border-b border-border px-1"
      accessibilityRole="toolbar"
    >
      {TOOLS.map((tool) => (
        <Pressable
          key={tool.format}
          testID={tool.testID}
          onPress={() => onFormat(tool.format)}
          className="h-12 w-12 items-center justify-center rounded-md active:bg-accent"
          accessibilityRole="button"
          accessibilityLabel={tool.label}
        >
          <Icon as={tool.icon} size={20} />
        </Pressable>
      ))}
      <View className="flex-1" />
      <Pressable
        testID={TestIds.editor.done}
        onPress={onDone}
        className="h-12 flex-row items-center gap-1 rounded-md px-3 active:bg-accent"
        accessibilityRole="button"
        accessibilityLabel={T.editor.done}
      >
        <Icon as={Check} size={18} className="text-primary" />
        <Text className="font-semibold text-primary">{T.editor.done}</Text>
      </Pressable>
    </View>
  );
}
