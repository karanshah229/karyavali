import { ChevronDown, ChevronUp, Lock, Plus, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FIELD_LIMITS,
  FIELD_TYPES,
  fieldUsage,
  ruleReferences,
  type FieldDef,
  type FieldType,
} from '@karyavali/shared';

import { ErrorLine } from '@/components/error-line';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { SheetTextInput } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import type { RuleView } from '@/features/rules/data/rules';
import { AUTOSAVE_MS } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useSubmitKeys } from '@/lib/submit-keys';
import { cn } from '@/lib/utils';

import { addField, newFieldId, saveField } from '../data/fields';
import {
  draftDirty,
  draftErrors,
  draftValid,
  editChanges,
  fieldIcon,
  initialDraft,
  type FieldDraft,
} from '../domain/field-format';
import { FS } from '../strings';

const PORTAL = 'edit-field-sheet';

export type EditFieldTarget = { fieldId: string | null } | null;

type Props = {
  target: EditFieldTarget;
  project: ProjectDoc;
  tasks: readonly Pick<TaskDoc, 'fields'>[];
  rules: readonly RuleView[];
  readOnly?: boolean;
  onClose(): void;
  /** "Delete field" in the footer: the J18 delete alert. */
  onDelete(fieldId: string): void;
  /** A new field was added (J18 highlights its row). */
  onAdded?(fieldId: string): void;
};

/**
 * J19 New / Edit field (ux-spec 12B.4): Name, Type (radio list for a new field; locked afterwards),
 * Options for Select (inline rows, Return adds the next, Move up / Move down). New field: Cancel and
 * one Add; Cancel with changes asks "Discard changes?". Edit field has no Save (D14): changes save
 * after a pause and when the sheet closes (Done); an emptied name goes back with a message, and
 * deleting a saved option always asks first (D15).
 */
export function EditFieldSheet(props: Props) {
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const dirtyRef = React.useRef(false);
  const { target, onClose } = props;
  const requestClose = () => {
    if (dirtyRef.current && !props.readOnly) setConfirmDiscard(true);
    else onClose();
  };
  return (
    <ControlledSheet
      open={target !== null}
      onClose={requestClose}
      accessibilityLabel={target?.fieldId ? FS.edit.editTitle : FS.edit.newTitle}
      testID={TestIds.editField.sheet}
      snapPoints={['85%']}
      portalHost={PORTAL}
    >
      {target ? (
        <Editor
          key={target.fieldId ?? 'new'}
          {...props}
          fieldId={target.fieldId}
          onDirty={(d) => {
            dirtyRef.current = d;
          }}
          onCancel={requestClose}
        />
      ) : null}
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={FS.edit.discardTitle}
        confirmLabel={FS.edit.discard}
        cancelLabel={FS.edit.keepEditing}
        destructive
        confirmTestID={TestIds.editField.discardConfirm}
        portalHost={PORTAL}
        onConfirm={() => {
          dirtyRef.current = false;
          onClose();
        }}
      />
    </ControlledSheet>
  );
}

function Editor({
  project,
  fieldId,
  tasks,
  rules,
  readOnly,
  onClose,
  onDelete,
  onAdded,
  onDirty,
  onCancel,
}: Props & { fieldId: string | null; onDirty(d: boolean): void; onCancel(): void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const def: FieldDef<unknown> | null = fieldId ? (project.fieldDefs?.[fieldId] ?? null) : null;
  const [draft, setDraft] = React.useState<FieldDraft>(() => initialDraft(def));
  const [touched, setTouched] = React.useState(false);
  const [pendingDelete, setPendingDelete] = React.useState<string | null>(null);
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const dirty = draftDirty(draft, def);
  // Only a new field can be discarded: an edit saves by itself (D14).
  React.useEffect(() => onDirty(fieldId ? false : dirty), [dirty, fieldId, onDirty]);

  const errors = draftErrors(draft, project.fieldDefs, fieldId ?? undefined);
  const valid = draftValid(draft, project.fieldDefs, fieldId ?? undefined);
  const canAdd = !readOnly && valid && !fieldId;
  const [nameReverted, setNameReverted] = React.useState<string | null>(null);

  const add = () => {
    setTouched(true);
    if (!canAdd || !draft.type) return;
    const id = addField(project, {
      name: draft.name,
      type: draft.type,
      ...(draft.type === 'select' ? { options: draft.options } : {}),
    });
    onAdded?.(id);
    onDirty(false);
    onClose();
  };

  // Edit (D14): the valid parts of the draft save after a pause and when the sheet closes.
  const latest = React.useRef({ draft, def, project });
  React.useLayoutEffect(() => {
    latest.current = { draft, def, project };
  });
  const commit = React.useCallback(() => {
    const { draft: d, def: saved, project: p } = latest.current;
    if (!fieldId || readOnly || !saved) return;
    const changes = editChanges(d, saved, p.fieldDefs, fieldId);
    if (changes) saveField(p, fieldId, changes);
  }, [fieldId, readOnly]);
  React.useEffect(() => {
    if (!fieldId || readOnly) return;
    const t = setTimeout(commit, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [draft, fieldId, readOnly, commit]);
  React.useEffect(() => commit, [commit]);
  const onNameBlur = () => {
    setTouched(true);
    if (fieldId && def && draft.name.trim() === '') {
      // An emptied name never saves: put the saved one back and say so.
      setDraft((d) => ({ ...d, name: def.name }));
      setNameReverted(def.name);
      return;
    }
    if (fieldId) commit();
  };
  const done = () => {
    commit();
    onClose();
  };
  // Desktop web (KD-3): Enter or Ctrl/Cmd+Enter in the name is Done for a saved field, Add for a new one.
  const nameKeys = useSubmitKeys({ onSubmit: fieldId ? done : add });

  const setOption = (id: string, name: string) =>
    setDraft((d) => ({ ...d, options: d.options.map((o) => (o.id === id ? { ...o, name } : o)) }));
  const addOption = (afterId?: string) => {
    if (draft.options.length >= FIELD_LIMITS.maxOptions) return;
    const id = newFieldId();
    setDraft((d) => {
      const at = afterId ? d.options.findIndex((o) => o.id === afterId) + 1 : d.options.length;
      const options = [...d.options];
      options.splice(at, 0, { id, name: '' });
      return { ...d, options };
    });
    setFocusId(id);
  };
  const moveOption = (id: string, by: -1 | 1) =>
    setDraft((d) => {
      const i = d.options.findIndex((o) => o.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= d.options.length) return d;
      const options = [...d.options];
      [options[i], options[j]] = [
        options[j] as (typeof options)[number],
        options[i] as (typeof options)[number],
      ];
      return { ...d, options };
    });
  const removeOption = (id: string) =>
    setDraft((d) => ({ ...d, options: d.options.filter((o) => o.id !== id) }));
  // D15: deleting a saved option always asks; a blank row just added goes at once.
  const requestRemove = (id: string) => {
    const saved = def?.options.some((o) => o.id === id);
    if (saved && fieldId) setPendingDelete(id);
    else removeOption(id);
  };

  const pendingOption = pendingDelete ? def?.options.find((o) => o.id === pendingDelete) : null;
  const pendingUsage = fieldId && pendingDelete ? fieldUsage(tasks, fieldId, pendingDelete) : 0;
  const optionRules = pendingDelete
    ? rules.filter((r) =>
        (ruleReferences(r).optionIds[fieldId ?? ''] ?? []).includes(pendingDelete),
      ).length
    : 0;

  const inputClass =
    'min-h-12 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android';

  return (
    <View className="flex-1" style={{ paddingBottom: insets.bottom + 8 }}>
      <View className="min-h-12 flex-row items-center px-2">
        {fieldId ? (
          <View className="min-w-16" />
        ) : (
          <Pressable
            testID={TestIds.editField.cancel}
            onPress={onCancel}
            role="button"
            accessibilityLabel={FS.edit.cancel}
            className="min-h-12 min-w-16 justify-center px-2"
          >
            <Text className="text-primary">{FS.edit.cancel}</Text>
          </Pressable>
        )}
        <Text variant="headline" role="heading" className="flex-1 text-center">
          {fieldId ? FS.edit.editTitle : FS.edit.newTitle}
        </Text>
        {fieldId ? (
          <Pressable
            testID={TestIds.editField.done}
            onPress={done}
            role="button"
            accessibilityLabel={FS.edit.done}
            className="min-h-12 min-w-16 items-end justify-center px-2"
          >
            <Text className="font-semibold text-primary">{FS.edit.done}</Text>
          </Pressable>
        ) : readOnly ? (
          <View className="min-w-16" />
        ) : (
          <Pressable
            testID={TestIds.editField.save}
            onPress={add}
            disabled={!canAdd}
            role="button"
            accessibilityLabel={FS.edit.add}
            accessibilityState={{ disabled: !canAdd }}
            className={cn(
              'min-h-12 min-w-16 items-end justify-center px-2',
              !canAdd && 'opacity-40',
            )}
          >
            <Text className="font-semibold text-primary">{FS.edit.add}</Text>
          </Pressable>
        )}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 16 }}
      >
        <View className="gap-1.5">
          <Text variant="subhead" className="font-semibold">
            {FS.edit.name}
          </Text>
          <SheetTextInput
            testID={TestIds.editField.nameInput}
            value={draft.name}
            onChangeText={(name) => {
              setNameReverted(null);
              setDraft((d) => ({ ...d, name }));
            }}
            onBlur={onNameBlur}
            autoFocus={!fieldId}
            editable={!readOnly}
            maxLength={FIELD_LIMITS.fieldName}
            placeholder={FS.edit.namePlaceholder}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={FS.edit.name}
            {...nameKeys}
            className={inputClass}
          />
          <ErrorLine
            testID={TestIds.editField.nameError}
            message={
              nameReverted !== null
                ? fmt(FS.edit.nameReverted, { name: nameReverted })
                : touched || draft.name.length > 0
                  ? errors.name
                  : null
            }
          />
        </View>

        {fieldId && def ? (
          <View className="gap-1.5">
            <View
              testID={TestIds.editField.typeLocked}
              className="min-h-12 flex-row items-center gap-3 rounded-lg bg-card px-3"
              accessible
              accessibilityLabel={`${FS.edit.type}, ${FS.types[def.type]}`}
            >
              <Text className="flex-1">{FS.edit.type}</Text>
              <Icon as={fieldIcon(def.type)} size={18} className="text-muted-foreground" />
              <Text variant="muted">{FS.types[def.type]}</Text>
              <Icon as={Lock} size={14} className="text-muted-foreground" />
            </View>
            <Text variant="footnote" className="px-1 text-muted-foreground">
              {FS.edit.typeLocked}
            </Text>
          </View>
        ) : (
          <View className="gap-1.5">
            <Text variant="section" role="heading">
              {FS.edit.typeSection}
            </Text>
            <View role="radiogroup" className="overflow-hidden rounded-lg bg-card">
              {FIELD_TYPES.map((type: FieldType, i) => {
                const checked = draft.type === type;
                return (
                  <Pressable
                    key={type}
                    testID={TestIds.editField.type(type)}
                    onPress={() =>
                      setDraft((d) => ({
                        ...d,
                        type,
                        options:
                          type === 'select' && d.options.length === 0
                            ? [{ id: newFieldId(), name: '' }]
                            : d.options,
                      }))
                    }
                    role="radio"
                    accessibilityLabel={FS.types[type]}
                    accessibilityHint={FS.typeHelp[type]}
                    accessibilityState={{ checked }}
                    className={cn(
                      'min-h-14 flex-row items-center gap-3 px-3 py-2 active:bg-accent',
                      i > 0 && 'border-t border-border',
                    )}
                  >
                    <Icon as={fieldIcon(type)} size={20} className="text-muted-foreground" />
                    <View className="flex-1">
                      <Text>{FS.types[type]}</Text>
                      <Text variant="muted">{FS.typeHelp[type]}</Text>
                    </View>
                    <View
                      className={cn(
                        'size-5 items-center justify-center rounded-full border-2',
                        checked ? 'border-primary' : 'border-muted-foreground',
                      )}
                    >
                      {checked ? <View className="size-2.5 rounded-full bg-primary" /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {draft.type === 'select' ? (
          <View className="gap-1.5">
            <Text variant="section" role="heading">
              {FS.edit.options}
            </Text>
            <View className="overflow-hidden rounded-lg bg-card">
              {draft.options.map((o, i) => (
                <View
                  key={o.id}
                  testID={TestIds.editField.option(o.id)}
                  className={cn(
                    'min-h-12 flex-row items-center gap-1 pl-3',
                    i > 0 && 'border-t border-border',
                  )}
                  accessibilityActions={
                    readOnly
                      ? undefined
                      : [
                          { name: 'moveUp', label: FS.list.moveUp },
                          { name: 'moveDown', label: FS.list.moveDown },
                          { name: 'delete', label: FS.edit.deleteOption },
                        ]
                  }
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === 'moveUp') moveOption(o.id, -1);
                    if (e.nativeEvent.actionName === 'moveDown') moveOption(o.id, 1);
                    if (e.nativeEvent.actionName === 'delete') requestRemove(o.id);
                  }}
                >
                  <SheetTextInput
                    testID={TestIds.editField.optionInput(o.id)}
                    value={o.name}
                    onChangeText={(t) => setOption(o.id, t)}
                    autoFocus={focusId === o.id}
                    editable={!readOnly}
                    maxLength={FIELD_LIMITS.optionName}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => addOption(o.id)}
                    accessibilityLabel={fmt(FS.edit.optionLabel, { n: i + 1 })}
                    className="min-h-12 flex-1 text-foreground ios:text-body-ios android:text-body-android"
                  />
                  {!readOnly && draft.options.length > 1 ? (
                    <>
                      <Pressable
                        onPress={() => moveOption(o.id, -1)}
                        disabled={i === 0}
                        role="button"
                        accessibilityLabel={FS.list.moveUp}
                        className={cn(
                          'size-10 items-center justify-center',
                          i === 0 && 'opacity-30',
                        )}
                      >
                        <Icon as={ChevronUp} size={18} className="text-muted-foreground" />
                      </Pressable>
                      <Pressable
                        onPress={() => moveOption(o.id, 1)}
                        disabled={i === draft.options.length - 1}
                        role="button"
                        accessibilityLabel={FS.list.moveDown}
                        className={cn(
                          'size-10 items-center justify-center',
                          i === draft.options.length - 1 && 'opacity-30',
                        )}
                      >
                        <Icon as={ChevronDown} size={18} className="text-muted-foreground" />
                      </Pressable>
                    </>
                  ) : null}
                  {!readOnly ? (
                    <Pressable
                      testID={TestIds.editField.optionDelete(o.id)}
                      onPress={() => requestRemove(o.id)}
                      role="button"
                      accessibilityLabel={FS.edit.deleteOption}
                      className="size-12 items-center justify-center"
                    >
                      <Icon as={Trash2} size={18} className="text-destructive" />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {!readOnly && draft.options.length < FIELD_LIMITS.maxOptions ? (
                <Pressable
                  testID={TestIds.editField.addOption}
                  onPress={() => addOption()}
                  role="button"
                  accessibilityLabel={FS.edit.addOption.replace('+ ', '')}
                  className={cn(
                    'min-h-12 flex-row items-center gap-2 px-3 active:bg-accent',
                    draft.options.length > 0 && 'border-t border-border',
                  )}
                >
                  <Icon as={Plus} size={18} className="text-primary" />
                  <Text className="text-primary">{FS.edit.addOption.replace('+ ', '')}</Text>
                </Pressable>
              ) : null}
            </View>
            <ErrorLine
              testID={TestIds.editField.optionsError}
              message={touched || draft.options.some((o) => o.name) ? errors.options : null}
            />
            <Text variant="footnote" className="px-1 text-muted-foreground">
              {FS.edit.optionsFootnote}
            </Text>
          </View>
        ) : null}

        {fieldId && !readOnly ? (
          <Pressable
            testID={TestIds.editField.delete}
            onPress={() => onDelete(fieldId)}
            role="button"
            accessibilityLabel={FS.edit.deleteField}
            className="min-h-12 items-center justify-center rounded-lg bg-card active:bg-accent"
          >
            <Text className="text-destructive">{FS.edit.deleteField}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={fmt(FS.deleteOption.title, { option: pendingOption?.name ?? '' })}
        description={[
          pendingUsage > 0
            ? fmt(FS.deleteOption.body, { field: def?.name ?? '', n: pendingUsage })
            : null,
          optionRules > 0 ? fmt(FS.deleteField.rules, { n: optionRules }) : null,
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={FS.deleteOption.confirm}
        destructive
        confirmTestID={TestIds.editField.optionDeleteConfirm}
        portalHost={PORTAL}
        onConfirm={() => pendingDelete && removeOption(pendingDelete)}
      />
    </View>
  );
}
