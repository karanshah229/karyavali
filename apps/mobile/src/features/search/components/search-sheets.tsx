import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { RadioRow, Section } from '@/features/projects/components/project-list-sheets';

import { SEARCH_SORTS, type SearchScope, type SearchSort } from '../domain/search-index';
import { searchStrings as X } from '../strings';

export const SEARCH_SCOPES: SearchScope[] = ['all', 'notDone', 'done', 'archived'];
export const DEFAULT_SEARCH_SCOPE: SearchScope = 'notDone';

function useSheet(open: boolean) {
  const ref = React.useRef<SheetRef>(null);
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);
  return ref;
}

/**
 * X1 Search Filter (F-6): the former scope chips as a "Show" choice — All · Not done (default) ·
 * Done · Archived. Applies live; footer Reset · Done. Search has no saved filters.
 */
export function SearchFilterSheet({
  open,
  onClose,
  scope,
  onScopeChange,
}: {
  open: boolean;
  onClose(): void;
  scope: SearchScope;
  onScopeChange(scope: SearchScope): void;
}) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={X.filterTitle}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.filters.sheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {X.filterTitle}
        </Text>
        <Section title={X.scopeLabel}>
          <View
            className="overflow-hidden rounded-lg border border-border"
            accessibilityRole="radiogroup"
            accessibilityLabel={X.scopeLabel}
          >
            {SEARCH_SCOPES.map((s) => (
              <RadioRow
                key={s}
                testID={TestIds.searchTab.scope(s)}
                label={X.scopes[s]}
                checked={s === scope}
                onPress={() => onScopeChange(s)}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View
        className="flex-row items-center gap-3 border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button
          variant="ghost"
          testID={TestIds.filters.reset}
          onPress={() => onScopeChange(DEFAULT_SEARCH_SCOPE)}
        >
          <Text>{X.reset}</Text>
        </Button>
        <Button
          className="flex-1"
          testID={TestIds.filters.show}
          onPress={onClose}
          accessibilityLabel={X.doneLabel}
        >
          <Text>{X.done}</Text>
        </Button>
      </View>
    </Sheet>
  );
}

/** X1 Search Sort (F-6): Best match (default) · Recently updated · Due date. Tasks only. */
export function SearchSortSheet({
  open,
  onClose,
  sort,
  onSortChange,
}: {
  open: boolean;
  onClose(): void;
  sort: SearchSort;
  onSortChange(sort: SearchSort): void;
}) {
  const ref = useSheet(open);
  const insets = useSafeAreaInsets();
  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={X.sortTitle}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        testID={TestIds.searchFilterBar.sortSheet}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 16, gap: 20, paddingHorizontal: 16 }}
      >
        <Text variant="headline" role="heading">
          {X.sortTitle}
        </Text>
        <Section title={X.sortBy}>
          <View className="overflow-hidden rounded-lg border border-border">
            {SEARCH_SORTS.map((key) => (
              <RadioRow
                key={key}
                testID={TestIds.searchTabBar.sort(key)}
                label={X.sorts[key]}
                checked={sort === key}
                onPress={() => onSortChange(key)}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
      <View
        className="flex-row items-center border-t border-border bg-card px-4 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        <Button className="flex-1" testID={TestIds.searchFilterBar.sortDone} onPress={onClose}>
          <Text>{X.done}</Text>
        </Button>
      </View>
    </Sheet>
  );
}
