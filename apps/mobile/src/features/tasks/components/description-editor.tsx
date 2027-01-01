import {
  Bold,
  Check,
  ClipboardPaste,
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
import { useLayout } from '@/hooks/use-layout';
import { fmt, formatNumber } from '@/i18n';
import { shortcutHint, useSubmitKeys } from '@/lib/submit-keys';
import { textBoxEdge } from '@/lib/text-box-edge';
import { cn } from '@/lib/utils';

import { MarkdownView } from './markdown-view';
import { CONTROLLED, currentSelection, replaceText, useNotesInput } from './notes-input';
import {
  applyFormat,
  headingLevelOf,
  lineAt,
  type Format,
  type HeadingLevel,
  type Selection,
} from '../domain/markdown';
import { useAutosave } from '../hooks/use-autosave';
import { useFocusRegion } from '../hooks/use-outside-tap';
import { taskStrings as T } from '../strings';

import type { PickedFile } from '../domain/attachments';
import type { PasteFiles, PasteOutcome } from '../hooks/use-received-files';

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
  /**
   * KD-8: files pasted into the notes (a screenshot, a copied image) go to the task's
   * Attachments; resolves to how many were added and the error lines ("{name} is over 10 MB.").
   * Absent where attachments can't be added (a new task that isn't written yet, read-only).
   */
  onPasteFiles?: PasteFiles;
};

/**
 * T9 Description editor, in place: tap the notes to edit; markdown is stored and rendered when
 * editing ends. Saves after a 1 s pause and on blur (§14.5). The formatting bar sits inside the box
 * at its top (F-4d x); a tap outside the box ends editing (F-4d ix b). KD-8 / KD-11: pasted images
 * become attachments, pasted formatted text becomes markdown, headings H1–H4, and the browser's
 * undo covers the bar's changes (notes-input.web.ts).
 */
export function DescriptionEditor({
  ref,
  value,
  onSave,
  readOnly,
  onEditingChange,
  onPasteFiles,
}: Props) {
  const { colors } = useColorScheme();
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const box = React.useRef<React.ComponentRef<typeof View>>(null);
  const { fontScale } = useWindowDimensions();
  const { wide } = useLayout();
  const maxBoxHeight = NOTES_MAX_LINES * LINE_HEIGHT * Math.max(1, fontScale) + 24;
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(value);
  /** Browsers: what the box starts with when editing begins (it then keeps its own text). */
  const [initial, setInitial] = React.useState(value);
  const [selection, setSelection] = React.useState<Selection>({
    start: value.length,
    end: value.length,
  });
  const [pasted, setPasted] = React.useState<PasteOutcome | null>(null);
  const autosave = useAutosave(value, onSave);
  /** The photo preview has the focus; the notes go on where they were once it closes (KD-87). */
  const previewing = React.useRef(false);
  const [covered, setCovered] = React.useState(false);

  const setEditingState = (next: boolean) => {
    setEditing(next);
    onEditingChange?.(next);
  };

  const change = (next: string) => {
    setText(next);
    autosave.change(next);
    if (pasted) setPasted(null);
  };

  const done = () => input.current?.blur();

  const pasteFiles = React.useMemo(
    () =>
      onPasteFiles
        ? (files: PickedFile[]) => {
            setPasted(null);
            void onPasteFiles(files, (open) => {
              previewing.current = open;
              setCovered(open);
              if (!open) input.current?.focus();
            })
              .then(setPasted)
              .catch(() => setPasted({ added: 0, errors: [] }));
          }
        : undefined,
    [onPasteFiles],
  );

  const notes = useNotesInput({
    input,
    editing,
    maxHeight: maxBoxHeight,
    wide,
    maxLength: MAX,
    onPasteFiles: pasteFiles,
  });
  // Desktop browsers (KD-3): Ctrl/Cmd+Enter is Done; Enter and Shift+Enter are new lines.
  const keys = useSubmitKeys({ onSubmit: done, enter: 'newline' });

  const formatWith = (f: Format) => {
    const r = applyFormat(text, currentSelection(input, selection), f);
    if (r.text.length > MAX) return;
    // Browsers: through the editing command, so Ctrl+Z / Cmd+Z undoes it like typing.
    if (replaceText(input, text, r.text, r.selection)) return;
    change(r.text);
    setSelection(r.selection);
    input.current?.focus();
  };

  React.useImperativeHandle(ref, () => ({ format: formatWith, done }));

  // F-4d ix(b): a tap anywhere outside the box (or closing the keyboard) ends editing.
  // Not while the photo preview is over it: a press there, such as "Add", is no tap beside the box.
  useFocusRegion(editing && !covered, box, done);

  if (!editing) {
    const empty = !value.trim();
    return (
      <Pressable
        testID={TestIds.task.description}
        disabled={readOnly}
        onPress={() => {
          setText(value);
          setInitial(value);
          setSelection({ start: value.length, end: value.length });
          setPasted(null);
          setEditingState(true);
        }}
        className="min-h-12 justify-center rounded-group bg-card px-gutter py-3 active:bg-accent"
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
        F-4d x: one box: the formatting bar sits inside it at the top; the text grows, then
        scrolls inside the box (the screen's scroll view keeps working).
      */}
      <View
        ref={box}
        collapsable={false}
        {...textBoxEdge}
        className="overflow-hidden rounded-group border border-input bg-card"
      >
        <FormatToolbar
          onFormat={formatWith}
          onDone={done}
          headingLevel={headingLevelOf(lineAt(text, selection.start))}
          onPasteImage={notes.canPasteImage ? () => void notes.pasteImage() : undefined}
        />
        <TextInput
          ref={input}
          {...keys}
          testID={TestIds.task.descriptionInput}
          autoFocus
          multiline
          scrollEnabled
          {...(CONTROLLED ? { value: text, selection } : { defaultValue: initial })}
          onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
          onChangeText={change}
          onBlur={() => {
            autosave.flush();
            if (!previewing.current) setEditingState(false);
          }}
          maxLength={MAX}
          placeholder={T.detail.notesPlaceholder}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={T.detail.notesLabel}
          textAlignVertical="top"
          style={notes.style}
          className="min-h-24 px-4 py-3 text-foreground ios:text-body-ios android:text-body-android"
        />
      </View>
      {pasted && (pasted.added > 0 || pasted.errors.length > 0) ? (
        <View testID={TestIds.editor.pasteNote} accessibilityLiveRegion="polite">
          {pasted.added > 0 ? (
            <Text variant="footnote" className="text-muted-foreground">
              {T.editor.pasted}
            </Text>
          ) : null}
          {pasted.errors.map((line) => (
            <Text key={line} variant="footnote" className="text-destructive">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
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
];

const LEVELS: HeadingLevel[] = [1, 2, 3, 4];

function ToolButton({
  testID,
  label,
  onPress,
  selected,
  expanded,
  children,
}: {
  testID: string;
  label: string;
  onPress(): void;
  selected?: boolean;
  expanded?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      className={cn(
        'h-12 min-w-12 items-center justify-center rounded-control px-1 active:bg-accent',
        (selected || expanded) && 'bg-accent',
      )}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={
        selected !== undefined || expanded !== undefined ? { selected, expanded } : undefined
      }
    >
      {children}
    </Pressable>
  );
}

/**
 * Formatting bar of T9, at the top of the notes box: Bold, Italic, Bulleted list, Numbered list,
 * Heading (opens H1–H4, KD-11), "Paste image" while a phone's clipboard holds one (KD-8), Done.
 */
export function FormatToolbar({
  onFormat,
  onDone,
  headingLevel = 0,
  onPasteImage,
}: {
  onFormat(f: Format): void;
  onDone(): void;
  /** Heading level of the line with the cursor (0: none). */
  headingLevel?: number;
  onPasteImage?(): void;
}) {
  const [levels, setLevels] = React.useState(false);
  return (
    <View
      testID={TestIds.editor.toolbar}
      className="border-b border-border px-1"
      accessibilityRole="toolbar"
    >
      {/* Done keeps the end of the first row; the other tools wrap below it when they run out of
          room (Paste image on a 412 dp phone, any of them at 200 % text). */}
      <View className="flex-row items-start">
        <View className="flex-1 flex-row flex-wrap items-center">
          {TOOLS.map((tool) => (
            <ToolButton
              key={tool.format}
              testID={tool.testID}
              label={tool.label}
              onPress={() => onFormat(tool.format)}
            >
              <Icon as={tool.icon} size="md" />
            </ToolButton>
          ))}
          <ToolButton
            testID={TestIds.editor.heading}
            label={T.editor.heading}
            expanded={levels}
            onPress={() => setLevels((open) => !open)}
          >
            <Icon as={Heading} size="md" />
          </ToolButton>
          {onPasteImage ? (
            <ToolButton
              testID={TestIds.editor.pasteImage}
              label={T.editor.pasteImage}
              onPress={onPasteImage}
            >
              <Icon as={ClipboardPaste} size="md" />
            </ToolButton>
          ) : null}
        </View>
        <Pressable
          testID={TestIds.editor.done}
          onPress={onDone}
          className="h-12 shrink-0 flex-row items-center gap-1 rounded-control px-3 active:bg-accent"
          accessibilityRole="button"
          accessibilityLabel={T.editor.done}
          {...shortcutHint()}
        >
          <Icon as={Check} size="md" className="text-primary" />
          <Text className="font-semibold text-primary">{T.editor.done}</Text>
        </Pressable>
      </View>
      {levels ? (
        <View testID={TestIds.editor.headingLevels} className="flex-row flex-wrap items-center">
          {LEVELS.map((level) => (
            <ToolButton
              key={level}
              testID={`${TestIds.editor.headingLevel}-${level}`}
              label={fmt(T.editor.headingLevel, { n: level })}
              selected={headingLevel === level}
              onPress={() => {
                onFormat(`h${level}`);
                setLevels(false);
              }}
            >
              <Text className="font-semibold">{`H${level}`}</Text>
            </ToolButton>
          ))}
        </View>
      ) : null}
    </View>
  );
}
