import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ruleReferences,
  canChangeColumnCategory,
  canDeleteColumn,
  defaultMoveTarget,
  LIMITS,
  sortColumns,
  validateStatusName,
  type Column,
} from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, SheetTextInput } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { addColumn, deleteColumn, updateColumn, type ProjectDoc } from '@/data';
import { useRules } from '@/features/rules/data/rules';
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, plural, S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { categoryFor, placeOf, switchLock } from '../domain/status-form';
import { PS } from '../strings';

export type StatusEditorState =
  { mode: 'add'; afterId?: string | null } | { mode: 'edit'; column: Column } | null;

type EditStatusSheetProps = {
  project: ProjectDoc;
  state: StatusEditorState;
  onClose(): void;
  /** "Delete status" from the sheet. */
  onDelete(column: Column): void;
};

/**
 * J7 Add / Edit status (sheet, D5): Name (max 24), Position (first or after a status) and one
 * switch "Counts as done". Add status has one Add button. Edit status has no Save (D14): the name
 * autosaves (pause, blur, closing the sheet), Position and the switch save on tap; an emptied
 * name goes back with a message. Delete for existing ones. The type is derived.
 */
export function EditStatusSheet({ project, state, onClose, onDelete }: EditStatusSheetProps) {
  return (
    <ControlledSheet
      open={state !== null}
      onClose={onClose}
      accessibilityLabel={state?.mode === 'edit' ? PS.editStatus.titleEdit : PS.editStatus.titleNew}
      testID={TestIds.editStatus.sheet}
    >
      {state ? (
        <EditStatusForm
          key={state.mode === 'edit' ? state.column.id : `add-${state.afterId ?? ''}`}
          project={project}
          state={state}
          onClose={onClose}
          onDelete={onDelete}
        />
      ) : null}
    </ControlledSheet>
  );
}

function EditStatusForm({
  project,
  state,
  onClose,
  onDelete,
}: {
  project: ProjectDoc;
  state: Exclude<StatusEditorState, null>;
  onClose(): void;
  onDelete(column: Column): void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  // The live column (the sheet's copy goes stale once an edit saves).
  const editing =
    state.mode === 'edit'
      ? (project.columns.find((c) => c.id === state.column.id) ?? state.column)
      : null;
  const sorted = sortColumns(project.columns);
  const startPlace = editing
    ? placeOf(project.columns, editing.id)
    : state.mode === 'add' && state.afterId !== undefined
      ? state.afterId
      : (sorted[sorted.length - 1]?.id ?? null);
  const [addName, setAddName] = React.useState('');
  const [addPlace, setAddPlace] = React.useState<string | null>(startPlace);
  const [addDone, setAddDone] = React.useState(false);
  const place = editing ? startPlace : addPlace;
  const countsAsDone = editing ? editing.category === 'done' : addDone;
  const categoryOf = (done: boolean, at: string | null) =>
    categoryFor(done, {
      first: at === null,
      current: editing && editing.category !== 'done' ? editing.category : null,
    });
  const lock = switchLock(project.columns, editing, startPlace === null);
  const deletable = editing ? canDeleteColumn(project.columns, editing.id) === null : false;
  const others = sorted.filter((c) => c.id !== editing?.id);

  // Edit: the name autosaves (D14).
  const nameField = useAutosaveText({
    saved: editing?.name ?? '',
    valid: (value) => validateStatusName(value) === null,
    save: (value) => editing && updateColumn(project, editing.id, { name: value }),
  });
  const name = editing ? nameField.value : addName;
  const nameOk = validateStatusName(name) === null;

  /** Edit: Position and the switch save on tap when the type change is allowed. */
  const saveNow = (done: boolean, at: string | null) => {
    if (!editing) return;
    const category = categoryOf(done, at);
    if (canChangeColumnCategory(project.columns, editing.id, category) !== null) return;
    const changes = {
      ...(category !== editing.category ? { category } : {}),
      ...(at !== startPlace ? { afterColumnId: at } : {}),
    };
    if (Object.keys(changes).length > 0) updateColumn(project, editing.id, changes);
  };
  const pickPlace = (at: string | null) => (editing ? saveNow(countsAsDone, at) : setAddPlace(at));
  const setDone = (done: boolean) => (editing ? saveNow(done, place) : setAddDone(done));

  const add = () => {
    if (editing || !nameOk) return;
    const category = categoryOf(addDone, addPlace);
    if (addPlace === null) addColumn(project, { name: addName, category, first: true });
    else addColumn(project, { name: addName, category }, addPlace);
    onClose();
  };

  return (
    <View style={{ paddingBottom: editing ? insets.bottom + 12 : 0 }}>
      {/* Edit saves as you go ("Done" closes); Add closes with × and adds from the footer. */}
      {editing ? (
        <SheetHeader
          title={PS.editStatus.titleEdit}
          action={{
            label: S.common.done,
            onPress: () => {
              nameField.flush();
              onClose();
            },
            testID: TestIds.editStatus.done,
          }}
        />
      ) : (
        <SheetHeader
          title={PS.editStatus.titleNew}
          onClose={onClose}
          closeLabel={PS.editStatus.cancel}
          closeTestID={TestIds.editStatus.cancel}
        />
      )}
      <View className="gap-4 px-4">
        <View className="gap-1.5">
          <Text variant="subhead" nativeID="status-name-label">
            {PS.editStatus.name}
          </Text>
          <SheetTextInput
            testID={TestIds.editStatus.nameInput}
            value={name}
            onChangeText={editing ? nameField.onChangeText : setAddName}
            onBlur={editing ? nameField.onBlur : undefined}
            autoFocus={!editing}
            maxLength={LIMITS.statusName}
            accessibilityLabel={PS.editStatus.name}
            returnKeyType="done"
            onSubmitEditing={editing ? nameField.flush : add}
            placeholderTextColor={colors.mutedForeground}
            className="min-h-12 rounded-control border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
          />
          {editing && nameField.reverted !== null ? (
            <Text
              testID={TestIds.editStatus.nameReverted}
              variant="footnote"
              className="text-destructive"
              accessibilityLiveRegion="polite"
            >
              {fmt(PS.editStatus.nameReverted, { name: nameField.reverted })}
            </Text>
          ) : null}
        </View>
        <View className="gap-1.5">
          <Text variant="subhead">{PS.editStatus.position}</Text>
          <View role="radiogroup" className="flex-row flex-wrap gap-2">
            {[null, ...others.map((c) => c.id)].map((id) => {
              const label =
                id === null
                  ? PS.editStatus.first
                  : fmt(PS.editStatus.after, {
                      status: others.find((c) => c.id === id)?.name ?? '',
                    });
              return (
                <Chip
                  key={id ?? 'first'}
                  testID={TestIds.editStatus.position(id ?? 'first')}
                  label={label}
                  selected={place === id}
                  onPress={() => pickPlace(id)}
                />
              );
            })}
          </View>
        </View>
        <View className="gap-1.5">
          <Pressable
            testID={TestIds.editStatus.countsAsDone}
            disabled={lock !== null}
            onPress={() => setDone(!countsAsDone)}
            role="switch"
            accessibilityLabel={PS.editStatus.countsAsDone}
            accessibilityHint={PS.editStatus.countsAsDoneHelp}
            accessibilityState={{ checked: countsAsDone, disabled: lock !== null }}
            className="min-h-12 flex-row items-center gap-3 rounded-group bg-card px-4 py-2"
          >
            <Text className="flex-1">{PS.editStatus.countsAsDone}</Text>
            <Switch
              checked={countsAsDone}
              onCheckedChange={setDone}
              disabled={lock !== null}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            />
          </Pressable>
          <Text
            testID={TestIds.editStatus.countsAsDoneHelp}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {lock === 'only_done'
              ? PS.editStatus.onlyDone
              : lock === 'only_start'
                ? PS.editStatus.onlyStart
                : PS.editStatus.countsAsDoneHelp}
          </Text>
        </View>
        {editing ? (
          <View className="gap-1">
            <Button
              variant="ghost"
              testID={TestIds.editStatus.delete}
              disabled={!deletable}
              onPress={() => {
                onClose();
                runAfterSheetsClose(() => onDelete(editing));
              }}
            >
              <Text className="text-destructive">{PS.editStatus.delete}</Text>
            </Button>
            {!deletable ? (
              <Text variant="footnote" className="text-center text-muted-foreground">
                {PS.editStatus.cantDelete}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      {editing ? null : (
        <SheetFooter>
          <Button testID={TestIds.editStatus.add} disabled={!nameOk} onPress={add}>
            <Text>{PS.editStatus.add}</Text>
          </Button>
        </SheetFooter>
      )}
    </View>
  );
}

type DeleteStatusDialogProps = {
  project: ProjectDoc;
  column: Column | null;
  /** Live tasks currently in that status (for the count). */
  taskCount: number;
  onClose(): void;
};

/**
 * J6 Delete status: "Delete Review?" / "4 tasks are in Review. Move them to:" + status picker
 * (defaults to the previous status) / "Delete and move". The client writes only the project patch;
 * a Function moves the tasks.
 */
export function DeleteStatusDialog({
  project,
  column,
  taskCount,
  onClose,
}: DeleteStatusDialogProps) {
  const [targetId, setTargetId] = React.useState<string | null>(null);
  const fallback = column ? defaultMoveTarget(project, column.id) : null;
  const chosen = targetId ?? fallback;
  const others = project.columns.filter((c) => c.id !== column?.id);
  // M4: rules that use the status pause (12B.18 J6).
  const pid = useAuthStore((s) => s.pid);
  const rules = useRules(column && project.ownerId === pid ? project.id : null).data;
  const ruleCount = column
    ? rules.filter((r) => ruleReferences(r).columnIds.includes(column.id)).length
    : 0;
  const rulesLine =
    column && ruleCount
      ? plural(
          ruleCount,
          { one: PS.statuses.ruleUses, other: PS.statuses.rulesUse },
          { status: column.name },
        )
      : null;
  const body = column
    ? taskCount === 0
      ? PS.statuses.deleteBodyNone
      : plural(
          taskCount,
          { one: PS.statuses.deleteBodyOne, other: PS.statuses.deleteBody },
          { status: column.name },
        )
    : '';
  return (
    <ConfirmDialog
      open={column !== null}
      onClose={() => {
        setTargetId(null);
        onClose();
      }}
      title={column ? fmt(PS.statuses.deleteTitle, { status: column.name }) : ''}
      description={rulesLine ? `${rulesLine} ${body}` : body}
      confirmLabel={PS.statuses.deleteConfirm}
      destructive
      confirmTestID={TestIds.statuses.deleteConfirm}
      onConfirm={() => {
        if (column && chosen) deleteColumn(project, column.id, chosen);
        setTargetId(null);
      }}
    >
      {/* Inside a dialog (`--popover`), the choices keep a hairline edge: a fill would not show. */}
      <View role="radiogroup" className="overflow-hidden rounded-group border border-border">
        {others.map((c) => {
          const checked = c.id === chosen;
          return (
            <Pressable
              key={c.id}
              testID={TestIds.statuses.deleteTarget(c.id)}
              onPress={() => setTargetId(c.id)}
              role="radio"
              accessibilityLabel={c.name}
              accessibilityState={{ checked }}
              className="min-h-12 flex-row items-center gap-3 px-4 active:bg-accent"
            >
              <Text className="flex-1">{c.name}</Text>
              {checked ? <Icon as={Check} size="md" className="text-primary" /> : null}
            </Pressable>
          );
        })}
      </View>
    </ConfirmDialog>
  );
}
