import { Search, X } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { cn } from '@/lib/utils';

import { SFB } from './strings';

/**
 * Where the field sits. `screen`: on the screen background, as in the toolbar (`--card` fill).
 * `sheet`: on a sheet, which is itself `--card`, so the fill flips to `--background`. Either way
 * the fill differs from what is around it (design-tokens.md §2.1, O5).
 */
export type SearchFieldSurface = 'screen' | 'sheet';

export type SearchFieldProps = {
  value: string;
  onChangeText(text: string): void;
  /** Placeholder, e.g. "Search in this project". */
  placeholder: string;
  /** Screen-reader label. Defaults to the placeholder. */
  accessibilityLabel?: string;
  testID?: string;
  /** testID of the clear button. Defaults to `{testID}-clear`. */
  clearTestID?: string;
  surface?: SearchFieldSurface;
  /** Free-text boxes keep autocorrect; names, numbers and IDs turn it off. */
  plainText?: boolean;
  autoFocus?: boolean;
  returnKeyType?: 'search' | 'done';
  onSubmitEditing?: () => void;
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
  className?: string;
};

/**
 * The one search box (KD-10.3; design-tokens.md §2.1, decision O5): 48 high, radius 12
 * (`rounded-control`), a fill that differs from its surface, the decorative `--border` hairline, a
 * 20 search icon that grows with the text, and a clear button once there is text. Used by the
 * search / filter / sort bar and by every picker that searches. On web the 2 pt `--ring` focus
 * outline is drawn around the whole field (web.css, `data-search-field`), not the inner input.
 * Form text fields (names, notes, numbers) are not search fields: they keep `Input` and `--input`.
 */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  testID,
  clearTestID,
  surface = 'screen',
  plainText = false,
  autoFocus,
  returnKeyType = 'search',
  onSubmitEditing,
  inputRef,
  className,
}: SearchFieldProps) {
  const { colors } = useColorScheme();
  return (
    <View
      {...webData}
      className={cn(
        'min-h-12 flex-row items-center gap-2 rounded-control border border-border pl-3',
        surface === 'sheet' ? 'bg-background' : 'bg-card',
        !value && 'pr-3',
        className,
      )}
    >
      <Icon as={Search} size="md" scaleWithText className="text-muted-foreground" />
      <TextInput
        ref={inputRef}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        // Explicit: the placeholder: class is not applied on Android. --muted-foreground passes
        // 4.5:1 on --card and on --background in both themes (contrast-pairs.ts).
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        autoFocus={autoFocus}
        returnKeyType={returnKeyType}
        {...(plainText ? { autoCorrect: false, autoCapitalize: 'none' as const } : {})}
        className="min-h-12 min-w-0 flex-1 py-2 text-foreground ios:text-body-ios android:text-body-android"
      />
      {value ? (
        <Pressable
          testID={clearTestID ?? (testID ? `${testID}-clear` : undefined)}
          onPress={() => onChangeText('')}
          role="button"
          accessibilityLabel={SFB.clearSearch}
          className="size-12 items-center justify-center"
        >
          <Icon as={X} size="md" className="text-muted-foreground" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** react-native-web turns `dataSet` into `data-*` attributes; native ignores it. */
const webData = { dataSet: { searchField: 'true' } } as object;
