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
import { Pressable, TextInput, View } from 'react-native';

import { LIMITS } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { MarkdownView } from './markdown-view';
import { applyFormat, type Format, type Selection } from '../domain/markdown';
import { useAutosave } from '../hooks/use-autosave';
import { taskStrings as T } from '../strings';

const MAX = LIMITS.taskDescription;
const COUNTER_FROM = 9000;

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
 * when editing ends. Saves after a 1 s pause and on blur (§14.5). The formatting bar
 * (FormatToolbar) is placed by the screen above the keyboard and drives this editor via `ref`.
 */
export function DescriptionEditor({ ref, value, onSave, readOnly, onEditingChange }: Props) {
  const { colors } = useColorScheme();
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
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

  React.useImperativeHandle(ref, () => ({
    format: (f) => {
      const r = applyFormat(text, selection, f);
      if (r.text.length > MAX) return;
      change(r.text);
      setSelection(r.selection);
      input.current?.focus();
    },
    done: () => input.current?.blur(),
  }));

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
      <TextInput
        ref={input}
        testID={TestIds.task.descriptionInput}
        autoFocus
        multiline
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
        className="min-h-24 rounded-lg border border-input bg-card px-4 py-3 text-foreground ios:text-body-ios android:text-body-android"
      />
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
          {fmt(T.editor.counter, { n: text.length.toLocaleString(), max: MAX.toLocaleString() })}
        </Text>
      ) : null}
    </View>
  );
}

const TOOLS: { format: Format; icon: LucideIcon; label: string; testID: string }[] = [
  { format: 'bold', icon: Bold, label: T.editor.bold, testID: TestIds.editor.bold },
  { format: 'italic', icon: Italic, label: T.editor.italic, testID: TestIds.editor.italic },
  { format: 'bulleted', icon: List, label: T.editor.bulleted, testID: TestIds.editor.bulleted },
  {
    format: 'numbered',
    icon: ListOrdered,
    label: T.editor.numbered,
    testID: TestIds.editor.numbered,
  },
  { format: 'heading', icon: Heading, label: T.editor.heading, testID: TestIds.editor.heading },
];

/** Keyboard accessory bar of T9: Bold, Italic, Bulleted list, Numbered list, Heading, Done. */
export function FormatToolbar({ onFormat, onDone }: { onFormat(f: Format): void; onDone(): void }) {
  return (
    <View
      testID={TestIds.editor.toolbar}
      className="flex-row items-center border-t border-border bg-card px-2"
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
