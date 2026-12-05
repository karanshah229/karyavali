import * as React from 'react';
import { View } from 'react-native';

import { fieldOptions, type FieldDef, type FieldFilterCriterion } from '@karyavali/shared';

import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import { FS } from '../strings';

type Choice = { key: string; label: string; criterion: FieldFilterCriterion | null };

/** Single-choice options of a non-Select field (12B.6 J4 "FIELDS"). */
export function fieldFilterChoices(type: FieldDef<unknown>['type']): Choice[] {
  const any: Choice = { key: 'any', label: FS.filters.any, criterion: null };
  switch (type) {
    case 'yesno':
      return [
        any,
        { key: 'yes', label: FS.filters.yes, criterion: { kind: 'yesno', value: true } },
        { key: 'no', label: FS.filters.no, criterion: { kind: 'yesno', value: false } },
      ];
    case 'date':
      return [
        any,
        {
          key: 'before-today',
          label: FS.filters.beforeToday,
          criterion: { kind: 'date', when: 'before_today' },
        },
        { key: 'today', label: FS.filters.today, criterion: { kind: 'date', when: 'today' } },
        {
          key: 'this-week',
          label: FS.filters.thisWeek,
          criterion: { kind: 'date', when: 'this_week' },
        },
        { key: 'later', label: FS.filters.later, criterion: { kind: 'date', when: 'later' } },
        { key: 'empty', label: FS.filters.empty, criterion: { kind: 'date', when: 'empty' } },
      ];
    default:
      return [
        any,
        {
          key: 'has-value',
          label: FS.filters.hasValue,
          criterion: { kind: 'presence', has: true },
        },
        { key: 'empty', label: FS.filters.empty, criterion: { kind: 'presence', has: false } },
      ];
  }
}

/** Which single choice a criterion is (for the checked chip). */
export function choiceKeyOf(
  c: FieldFilterCriterion | null,
  type: FieldDef<unknown>['type'],
): string {
  if (!c) return 'any';
  const hit = fieldFilterChoices(type).find(
    (x) => x.criterion && JSON.stringify(x.criterion) === JSON.stringify(c),
  );
  return hit?.key ?? 'any';
}

/** Toggle one Select option (or "Empty") in an options criterion; null when nothing is left. */
export function toggleOptionCriterion(
  c: FieldFilterCriterion | null,
  optionId: string | null,
): FieldFilterCriterion | null {
  const cur =
    c && c.kind === 'options' ? c : { kind: 'options' as const, optionIds: [], empty: false };
  const optionIds =
    optionId === null
      ? cur.optionIds
      : cur.optionIds.includes(optionId)
        ? cur.optionIds.filter((id) => id !== optionId)
        : [...cur.optionIds, optionId];
  const empty = optionId === null ? !cur.empty : !!cur.empty;
  if (optionIds.length === 0 && !empty) return null;
  return { kind: 'options', optionIds, ...(empty ? { empty: true } : {}) };
}

/**
 * One field's control in J4 "FIELDS" (12B.6): Select = option chips + "Empty" (multi); Yes or no,
 * Date, Number and Text = single choice. The field name is the group label.
 */
export function FieldFilterControl({
  fieldId,
  def,
  value,
  onChange,
}: {
  fieldId: string;
  def: FieldDef<unknown>;
  value: FieldFilterCriterion | null;
  onChange(c: FieldFilterCriterion | null): void;
}) {
  if (def.type === 'select') {
    const selected = value && value.kind === 'options' ? value : null;
    return (
      <View className="gap-2" role="group" accessibilityLabel={def.name}>
        <Text variant="subhead" className="font-semibold">
          {def.name}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {fieldOptions(def).map((o) => (
            <Chip
              key={o.id}
              testID={TestIds.fieldFilters.value(fieldId, o.id)}
              label={o.name}
              selected={!!selected?.optionIds.includes(o.id)}
              onPress={() => onChange(toggleOptionCriterion(value, o.id))}
            />
          ))}
          <Chip
            testID={TestIds.fieldFilters.value(fieldId, 'empty')}
            label={FS.filters.empty}
            selected={!!selected?.empty}
            onPress={() => onChange(toggleOptionCriterion(value, null))}
          />
        </View>
      </View>
    );
  }
  const current = choiceKeyOf(value, def.type);
  return (
    <View className="gap-2" role="radiogroup" accessibilityLabel={def.name}>
      <Text variant="subhead" className="font-semibold">
        {def.name}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {fieldFilterChoices(def.type).map((c) => (
          <Chip
            key={c.key}
            testID={TestIds.fieldFilters.value(fieldId, c.key)}
            label={c.label}
            selected={current === c.key}
            onPress={() => onChange(c.criterion)}
          />
        ))}
      </View>
    </View>
  );
}
