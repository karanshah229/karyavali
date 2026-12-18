import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { LIMITS, validateTaskTitle } from '@karyavali/shared';

import { ErrorLine } from '@/components/error-line';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSubmitKeys } from '@/lib/submit-keys';

import { useAutosave } from '../hooks/use-autosave';
import { taskStrings as T } from '../strings';

/**
 * Title, editable in place (ux-spec T3): tap to edit, wraps (one line tall until it does, also on
 * the web: KD-6), Return ends editing. Saves after a 1 s pause and on blur. An empty title on blur
 * restores the previous one with "A task needs a title."
 *
 * New task (D7/D8): `draft` starts in editing with the keyboard up and a placeholder; the save is
 * what creates the task, and an empty title on blur is not an error (leaving discards the draft).
 */
export function TitleEditor({
  value,
  onSave,
  readOnly,
  draft = false,
  placeholder,
}: {
  value: string;
  onSave(title: string): void;
  readOnly?: boolean;
  draft?: boolean;
  placeholder?: string;
}) {
  const { colors } = useColorScheme();
  const [editing, setEditing] = React.useState(draft);
  const [text, setText] = React.useState(value);
  const [error, setError] = React.useState(false);
  // Desktop web (KD-3): Enter and Ctrl/Cmd+Enter end editing (which saves, or creates the new
  // task); Shift+Enter does nothing, a title has no new lines.
  const keys = useSubmitKeys({ newLines: false });
  const autosave = useAutosave(value, (next) => {
    if (validateTaskTitle(next) === null) onSave(next.trim());
  });

  const end = () => {
    if (validateTaskTitle(text) !== null) {
      autosave.cancel();
      setText(value);
      if (!draft) setError(true);
    } else {
      autosave.flush();
    }
    setEditing(false);
  };

  return (
    <View className="flex-1 gap-1">
      {editing ? (
        <TextInput
          testID={TestIds.task.titleInput}
          autoFocus
          multiline
          value={text}
          onChangeText={(next) => {
            // Return ends editing: newlines are never kept in a title.
            const clean = next.replace(/[\r\n]+/g, ' ');
            setText(clean);
            setError(false);
            autosave.change(clean);
          }}
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          {...keys}
          onBlur={end}
          placeholder={placeholder}
          placeholderTextColor={colors.mutedForeground}
          maxLength={LIMITS.taskTitle}
          accessibilityLabel={T.detail.titleLabel}
          className="min-h-12 py-2 font-semibold text-foreground ios:text-title2-ios android:text-title2-android"
        />
      ) : (
        <Pressable
          testID={TestIds.task.title}
          disabled={readOnly}
          onPress={() => {
            setText(value);
            setEditing(true);
          }}
          className="min-h-12 justify-center py-2"
          accessibilityRole="button"
          accessibilityLabel={`${T.detail.titleLabel}: ${value || placeholder || ''}`}
        >
          {value ? (
            <Text variant="title2">{value}</Text>
          ) : (
            <Text variant="title2" className="text-muted-foreground">
              {placeholder ?? ''}
            </Text>
          )}
        </Pressable>
      )}
      {error ? (
        <ErrorLine testID={TestIds.task.titleError} message={T.detail.titleRequired} />
      ) : null}
    </View>
  );
}
