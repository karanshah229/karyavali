import * as Haptics from 'expo-haptics';
import { ChevronRight } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { FIELD_LIMITS, type FieldDef } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { RowHairline } from '@/features/tasks/components/property-row';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { useFieldPickers } from './use-field-pickers';
import { setFieldValue } from '../data/fields';
import {
  decimalSeparator,
  fieldDisplay,
  fieldIcon,
  fieldRowLabel,
  liveFields,
  numberForEditing,
  readFieldInput,
} from '../domain/field-format';
import { FS } from '../strings';

const COUNTER_AFTER = 450;

type Props = {
  project: Pick<ProjectDoc, 'id' | 'fieldDefs'>;
  task: TaskDoc;
  /** Owners and Members on a live task (12B.1); everyone else reads. */
  editable: boolean;
  /** The last rows of the Properties group (no hairline under the last one). */
  last?: boolean;
  /** Table → T3: focus this Text / Number field's inline editor (12B.6). */
  focusFieldId?: string | null;
};

/**
 * Field rows in T3's Properties group, after Assignees (ux-spec 12B.5): type icon · name · value.
 * Text and Number edit in place; Date opens T5's field variant; Select a menu or T23; Yes or no
 * is a switch (the whole row toggles it). Read-only rows show the value only ("None" when empty,
 * "Yes" / "No" as words). Linked tasks never get here (no fields, A43).
 */
export function TaskFieldRows({ project, task, editable, last, focusFieldId }: Props) {
  const fields = liveFields(project.fieldDefs);
  const pickers = useFieldPickers(project);
  if (fields.length === 0 || task.kind === 'mirror') return null;
  return (
    <>
      {fields.map(({ id, def }, i) => (
        <FieldRow
          key={id}
          fieldId={id}
          def={def}
          task={task}
          project={project}
          editable={editable}
          last={!!last && i === fields.length - 1}
          autoFocus={focusFieldId === id}
          onPick={() => pickers.open(task, id)}
        />
      ))}
      {pickers.element}
    </>
  );
}

function FieldRow({
  fieldId,
  def,
  task,
  project,
  editable,
  last,
  autoFocus,
  onPick,
}: {
  fieldId: string;
  def: FieldDef<unknown>;
  task: TaskDoc;
  project: Props['project'];
  editable: boolean;
  last: boolean;
  autoFocus: boolean;
  onPick(): void;
}) {
  const { colors } = useColorScheme();
  const value = task.fields?.[fieldId];
  const display = fieldDisplay(def, value);
  const inline = def.type === 'text' || def.type === 'number';
  const sep = React.useMemo(() => decimalSeparator(), []);
  const editText = () =>
    typeof value === 'number'
      ? numberForEditing(value, sep)
      : typeof value === 'string'
        ? value
        : '';
  // Table → T3 opens with this field's editor focused (12B.6).
  const [editing, setEditing] = React.useState(autoFocus && editable && inline);
  const [draft, setDraft] = React.useState(() =>
    autoFocus && editable && inline ? editText() : '',
  );
  const [error, setError] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState(false);
  const [truncated, setTruncated] = React.useState(false);

  const startEdit = () => {
    setDraft(editText());
    setError(null);
    setEditing(true);
  };

  const commitEdit = () => {
    setEditing(false);
    const res = readFieldInput(def, draft, sep);
    if (!res.ok) {
      setError(res.error || null);
      return;
    }
    setError(null);
    if (res.value === (value ?? null)) return;
    setFieldValue(project, task, fieldId, res.value);
  };

  const rowClass = 'min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2';
  const icon = (
    <Icon as={fieldIcon(def.type)} size="md" scaleWithText className="text-muted-foreground" />
  );
  // The inset hairline under the row (O2), none on the last row of the Properties group.
  const hairline = last ? null : <RowHairline />;

  // Yes or no: a switch row (editors), or the word (readers).
  if (def.type === 'yesno') {
    const on = value === true;
    if (!editable)
      return (
        <View
          testID={TestIds.taskFields.row(fieldId)}
          className={rowClass}
          accessible
          accessibilityLabel={fmt(FS.task.rowLabel, {
            field: def.name,
            value: on ? FS.task.yes : FS.task.no,
          })}
        >
          {icon}
          <Text className="flex-1">{def.name}</Text>
          <Text>{on ? FS.task.yes : FS.task.no}</Text>
          {hairline}
        </View>
      );
    const toggle = () => {
      void Haptics.selectionAsync().catch(() => undefined);
      setFieldValue(project, task, fieldId, !on);
    };
    return (
      <Pressable
        testID={TestIds.taskFields.row(fieldId)}
        onPress={toggle}
        role="switch"
        accessibilityLabel={def.name}
        accessibilityState={{ checked: on }}
        className={cn(rowClass, 'active:bg-accent')}
      >
        {icon}
        <Text className="flex-1">{def.name}</Text>
        <Switch
          testID={TestIds.taskFields.switch(fieldId)}
          checked={on}
          onCheckedChange={toggle}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        {hairline}
      </Pressable>
    );
  }

  if (editing && inline) {
    return (
      <View testID={TestIds.taskFields.row(fieldId)} className={cn(rowClass, 'flex-wrap')}>
        {icon}
        <Text>{def.name}</Text>
        <View className="min-w-32 flex-1">
          <TextInput
            testID={TestIds.taskFields.input(fieldId)}
            value={draft}
            onChangeText={(t) => setDraft(t.replace(/[\r\n]+/g, ' '))}
            autoFocus
            onBlur={commitEdit}
            onSubmitEditing={commitEdit}
            returnKeyType="done"
            blurOnSubmit
            keyboardType={def.type === 'number' ? 'decimal-pad' : 'default'}
            maxLength={def.type === 'text' ? FIELD_LIMITS.textValue : 24}
            accessibilityLabel={
              def.type === 'number' ? fmt(FS.task.numberLabel, { field: def.name }) : def.name
            }
            placeholder={FS.task.add}
            placeholderTextColor={colors.mutedForeground}
            className="min-h-10 text-right text-foreground ios:text-body-ios android:text-body-android"
          />
          {def.type === 'text' && draft.length > COUNTER_AFTER ? (
            <Text variant="caption" className="text-right text-muted-foreground">
              {`${draft.length}/${FIELD_LIMITS.textValue}`}
            </Text>
          ) : null}
        </View>
        {hairline}
      </View>
    );
  }

  const onPress = !editable ? undefined : inline ? startEdit : onPick;
  return (
    <View>
      <Pressable
        testID={TestIds.taskFields.row(fieldId)}
        onPress={onPress}
        disabled={!onPress}
        role={editable ? 'button' : undefined}
        accessibilityLabel={fieldRowLabel(def.name, def, value)}
        className={cn(rowClass, editable && 'active:bg-accent')}
        android_ripple={editable ? { borderless: false } : undefined}
      >
        {icon}
        <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text>{def.name}</Text>
          {display !== null ? (
            <View className="shrink items-end">
              <Text
                numberOfLines={def.type === 'text' && !expanded ? 3 : undefined}
                onTextLayout={(e) =>
                  def.type === 'text' && !expanded && setTruncated(e.nativeEvent.lines.length >= 3)
                }
                className="text-right"
              >
                {display}
              </Text>
              {def.type === 'text' && truncated && !expanded ? (
                <Text
                  testID={TestIds.taskFields.more(fieldId)}
                  onPress={() => setExpanded(true)}
                  className="text-primary"
                >
                  {FS.task.more}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text className="text-muted-foreground">{editable ? FS.task.add : FS.task.none}</Text>
          )}
        </View>
        {editable && !inline && Platform.OS === 'ios' ? (
          <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
        ) : null}
        {error ? null : hairline}
      </Pressable>
      {error ? (
        <View className="bg-card px-gutter pb-2">
          <Text
            testID={TestIds.taskFields.error(fieldId)}
            variant="footnote"
            accessibilityLiveRegion="polite"
            className="text-destructive"
          >
            {error}
          </Text>
          {hairline}
        </View>
      ) : null}
    </View>
  );
}
