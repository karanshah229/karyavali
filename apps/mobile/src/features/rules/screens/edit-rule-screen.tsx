import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileQuestion,
  Minus,
  Plus,
  TriangleAlert,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { BackHandler, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  isRuleActive,
  liveFieldDef,
  PRIORITIES,
  RULE_ACTOR,
  RULE_CREATOR,
  RULE_LIMITS,
  ruleExamples,
  ruleSentence,
  STATUS_CATEGORIES,
  type FieldDef,
  type RuleAction,
  type RuleCondition,
  type RuleDueValue,
  type RuleProjectContext,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { ErrorLine } from '@/components/error-line';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useMembers, useProject, useProjectRole, type ProjectDoc } from '@/data';
import { STATUS_ICON, STATUS_CLASS } from '@/features/board/components/meta-icons';
import { taskHref } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import {
  decimalSeparator,
  fieldDisplay,
  toPlainNumber,
} from '@/features/fields/domain/field-format';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { useNow } from '@/features/tasks/hooks/use-now';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import {
  createRule,
  deleteRule,
  saveRule,
  useRule,
  useRuleRuns,
  useRules,
  type RunView,
} from '../data/rules';
import {
  actionChoices,
  actionKey,
  canSaveDraft,
  conditionChoices,
  conditionKey,
  draftChanged,
  draftErrorList,
  draftFrom,
  draftToInput,
  editDraft,
  errorText,
  needsValue,
  optionChoices,
  partLabel,
  pausedText,
  rowError,
  ruleNames,
  toggleValue,
  watchedFieldChoices,
  whenChoices,
  whenLabel,
  WHEN_KEYS,
  type RuleDraft,
} from '../domain/rule-draft';
import { runLine } from '../domain/run-line';
import { RS } from '../strings';

type Page =
  | { kind: 'root' }
  | { kind: 'when' }
  | { kind: 'when-status' }
  | { kind: 'when-field' }
  | { kind: 'add-condition' }
  | { kind: 'add-action' }
  | { kind: 'condition'; index: number }
  | { kind: 'action'; index: number };

/**
 * J21 Edit rule (ux-spec 12B.9; push, also for new rules): the rule as one live sentence, Name,
 * When, Only if (0–3), Then (1–3, ordered), On, Recent runs and Delete. Value pickers push as
 * pages inside this screen (Back returns). Save is enabled when there is a When and at least one
 * valid Then; broken parts (also of a paused rule) show their error under the row.
 */
export function EditRuleScreen() {
  const params = useLocalSearchParams<{ projectId: string; ruleId: string; example?: string }>();
  const projectId = params.projectId ?? '';
  const ruleId = params.ruleId && params.ruleId !== 'new' ? params.ruleId : null;
  const router = useRouter();
  const { data: project, loading } = useProject(projectId);
  const { role, loading: roleLoading } = useProjectRole(project);
  const isOwner = role === 'owner';
  const ruleState = useRule(isOwner ? projectId : null, ruleId);
  const lost = !loading && !roleLoading && !!project && !isOwner;
  React.useEffect(() => {
    if (lost && router.canGoBack()) router.back();
  }, [lost, router]);

  if (!project || !isOwner) return <View className="flex-1 bg-background" />;
  if (ruleId && ruleState.missing)
    return (
      <View testID={TestIds.editRule.deletedState} className="flex-1 bg-background">
        <Stack.Screen options={{ title: RS.editor.editTitle }} />
        <EmptyState
          icon={FileQuestion}
          title={RS.editor.deletedTitle}
          body={RS.editor.deletedBody}
          action={{ label: RS.editor.goBack, onPress: () => router.back() }}
        />
      </View>
    );
  if (ruleId && !ruleState.data) return <View className="flex-1 bg-background" />;

  const example = params.example
    ? (ruleExamples(project.columns).find((e) => e.key === params.example)?.rule ?? null)
    : null;
  const rule = ruleState.data;
  const initial = rule ? { ...draftFrom(rule), enabled: isRuleActive(rule) } : draftFrom(example);
  return (
    <Editor
      key={ruleId ?? 'new'}
      project={project}
      ruleId={ruleId}
      rule={rule}
      initial={initial}
      fromExample={!!example}
    />
  );
}

function Editor({
  project,
  ruleId,
  rule,
  initial,
  fromExample,
}: {
  project: ProjectDoc;
  ruleId: string | null;
  rule: ReturnType<typeof useRule>['data'];
  initial: RuleDraft;
  fromExample: boolean;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useColorScheme();
  const [draft, setDraft] = React.useState<RuleDraft>(initial);
  const [page, setPage] = React.useState<Page>({ kind: 'root' });
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const leaving = React.useRef(false);
  const edit = (e: Parameters<typeof editDraft>[1]) => setDraft((d) => editDraft(d, e));

  const members = useMembers(project.personal ? null : project.id).data;
  const memberIds = React.useMemo(
    () => [...new Set([project.ownerId, ...project.memberIds])],
    [project.ownerId, project.memberIds],
  );
  const directory = usePersonDirectory(memberIds);
  const rules = useRules(project.id).data;
  const runs = useRuleRuns(ruleId ? project.id : null, ruleId).data;
  const ctx: RuleProjectContext = React.useMemo(
    () => ({
      columns: project.columns,
      tags: project.tags,
      fieldDefs: project.fieldDefs ?? null,
      memberIds,
    }),
    [project.columns, project.tags, project.fieldDefs, memberIds],
  );
  const names = ruleNames(ctx, (id) => directory.get(id).name);
  const readOnly = project.archived;
  const errors = draft.trigger ? draftErrorList(draft, ctx) : [];
  const canSave = !readOnly && canSaveDraft(draft, ctx);
  const dirty = draftChanged(draft, initial) || (!ruleId && fromExample);
  const sentence = draft.trigger
    ? ruleSentence({ ...draft, trigger: draft.trigger }, names)
    : RS.editor.chooseStart;
  const paused = rule?.state === 'paused' ? pausedText(rule.pausedReason) : null;
  const switchLocked =
    rule?.state === 'paused' && rule.pausedReason?.code !== 'too_often' && errors.length > 0;
  const enabledLocked = readOnly || (switchLocked && !draft.enabled);

  const leave = () => {
    leaving.current = true;
    router.back();
  };
  const cancel = () => {
    if (page.kind !== 'root') return setPage({ kind: 'root' });
    if (dirty && !readOnly) setDiscardOpen(true);
    else leave();
  };
  const save = () => {
    if (!canSave) return;
    const input = { ...draftToInput(draft), sentence };
    if (ruleId) saveRule(project.id, ruleId, input, ctx);
    else createRule(project.id, input, ctx, rules);
    leave();
  };

  React.useEffect(() => {
    navigation.setOptions({ gestureEnabled: !dirty && page.kind === 'root' });
  }, [navigation, dirty, page.kind]);
  React.useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaving.current) return false;
      if (page.kind !== 'root' || (dirty && !readOnly)) {
        cancel();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  });

  // ---------- value pages ----------
  const statusSections = STATUS_CATEGORIES.map((cat) => ({
    title: BS.status[cat],
    items: project.columns
      .filter((c) => c.category === cat)
      .map((c) => ({ key: c.id, label: c.name, value: c.id, category: cat })),
  })).filter((s) => s.items.length > 0);
  const tagItems = Object.entries(project.tags).map(([id, t]) => ({
    key: id,
    label: t.name,
    value: id,
  }));
  const roleOf = (id: string) =>
    id === project.ownerId
      ? RS.roles.owner
      : RS.roles[(members.find((m) => m.personId === id)?.role ?? 'member') as 'member' | 'viewer'];
  const peopleItems = (withCreator: boolean) => [
    { key: RULE_ACTOR, label: RS.actions.actor, value: RULE_ACTOR },
    ...(withCreator ? [{ key: RULE_CREATOR, label: RS.actions.creator, value: RULE_CREATOR }] : []),
    ...memberIds
      .map((id) => ({ key: id, label: directory.get(id).name, value: id, detail: roleOf(id) }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
  ];
  const priorityItems = (withNone: boolean) => [
    ...[...PRIORITIES]
      .reverse()
      .map((p) => ({ key: p, label: BS.priority[p], value: p as string })),
    ...(withNone ? [{ key: 'none', label: BS.priority.none, value: 'none' }] : []),
  ];

  const pageTitle =
    page.kind === 'when' || page.kind === 'when-status' || page.kind === 'when-field'
      ? RS.editor.when
      : page.kind === 'add-condition' || page.kind === 'condition'
        ? RS.editor.onlyIf
        : page.kind === 'add-action' || page.kind === 'action'
          ? RS.editor.then
          : ruleId
            ? RS.editor.editTitle
            : RS.editor.newTitle;

  const headerOptions = {
    title: pageTitle,
    headerBackVisible: false,
    headerLeft: () => (
      <Pressable
        testID={TestIds.editRule.cancel}
        onPress={cancel}
        role="button"
        accessibilityLabel={page.kind === 'root' ? RS.editor.cancel : RS.editor.back}
        className="min-h-12 justify-center px-2"
      >
        <Text className="text-primary">
          {page.kind === 'root' ? RS.editor.cancel : RS.editor.back}
        </Text>
      </Pressable>
    ),
    headerRight:
      page.kind === 'root' && !readOnly
        ? () => (
            <Pressable
              testID={TestIds.editRule.save}
              onPress={save}
              disabled={!canSave}
              role="button"
              accessibilityLabel={RS.editor.save}
              accessibilityState={{ disabled: !canSave }}
              className={cn('min-h-12 justify-center px-2', !canSave && 'opacity-40')}
            >
              <Text className="font-semibold text-primary">{RS.editor.save}</Text>
            </Pressable>
          )
        : () => null,
  };

  const back = () => setPage({ kind: 'root' });

  let body: React.ReactNode;
  if (page.kind === 'when') {
    body = (
      <PickList
        items={whenChoices().map((c) => ({ ...c, testID: TestIds.editRule.when(c.key) }))}
        selected={draft.trigger ? [WHEN_KEYS[draft.trigger.type]] : []}
        onPick={(c) => {
          if (c.value === 'moved_to') return setPage({ kind: 'when-status' });
          if (c.value === 'field_changed') return setPage({ kind: 'when-field' });
          edit({ type: 'trigger', trigger: { type: c.value } });
          back();
        }}
      />
    );
  } else if (page.kind === 'when-status') {
    body = (
      <PickList
        sections={statusSections}
        selected={
          draft.trigger?.type === 'moved_to' && draft.trigger.columnId
            ? [draft.trigger.columnId]
            : []
        }
        onPick={(c) => {
          edit({ type: 'trigger', trigger: { type: 'moved_to', columnId: c.value } });
          back();
        }}
      />
    );
  } else if (page.kind === 'when-field') {
    body = (
      <PickList
        items={watchedFieldChoices(project.fieldDefs).map((c) => ({
          ...c,
          testID: TestIds.editRule.value(c.key),
        }))}
        selected={
          draft.trigger?.type === 'field_changed' && draft.trigger.field
            ? [String(draft.trigger.field).replace(':', '-')]
            : []
        }
        onPick={(c) => {
          edit({
            type: 'trigger',
            trigger: { type: 'field_changed', field: c.value as 'priority' },
          });
          back();
        }}
      />
    );
  } else if (page.kind === 'add-condition') {
    body = (
      <PickList
        items={conditionChoices(project.fieldDefs).map((c) => ({
          ...c,
          testID: TestIds.editRule.conditionType(c.key),
        }))}
        selected={[]}
        onPick={(c) => {
          const index = draft.conditions.length;
          edit({ type: 'addCondition', condition: c.value });
          setPage(needsValue(c.value) ? { kind: 'condition', index } : { kind: 'root' });
        }}
      />
    );
  } else if (page.kind === 'add-action') {
    body = (
      <PickList
        items={actionChoices(draft.trigger, ctx).map((c) => ({
          ...c,
          testID: TestIds.editRule.actionType(c.key),
        }))}
        selected={[]}
        onPick={(c) => {
          const index = draft.actions.length;
          edit({ type: 'addAction', action: c.value });
          setPage(needsValue(c.value) ? { kind: 'action', index } : { kind: 'root' });
        }}
      />
    );
  } else if (page.kind === 'condition') {
    const c = draft.conditions[page.index];
    body = c ? (
      <ConditionValuePage
        condition={c}
        def={c.fieldId ? liveFieldDef(project.fieldDefs, c.fieldId) : null}
        statusSections={statusSections}
        tagItems={tagItems}
        peopleItems={peopleItems(false)}
        priorityItems={priorityItems(true)}
        onChange={(condition) => edit({ type: 'setCondition', index: page.index, condition })}
        onDone={back}
      />
    ) : null;
  } else if (page.kind === 'action') {
    const a = draft.actions[page.index];
    body = a ? (
      <ActionValuePage
        action={a}
        def={a.fieldId ? liveFieldDef(project.fieldDefs, a.fieldId) : null}
        statusSections={statusSections}
        tagItems={tagItems}
        peopleItems={peopleItems(true)}
        priorityItems={priorityItems(false)}
        onChange={(action) => edit({ type: 'setAction', index: page.index, action })}
        onDone={back}
      />
    ) : null;
  }

  if (page.kind !== 'root')
    return (
      <View testID={TestIds.editRule.screen} className="flex-1 bg-background">
        <Stack.Screen options={headerOptions} />
        {body}
      </View>
    );

  const triggerError = rowError(errors, 'trigger');
  return (
    <View testID={TestIds.editRule.screen} className="flex-1 bg-background">
      <Stack.Screen options={headerOptions} />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 64 }}
      >
        {paused ? (
          <View
            testID={TestIds.editRule.pausedBanner}
            className="flex-row items-start gap-2 rounded-xl bg-muted p-3"
          >
            <Icon as={TriangleAlert} size={18} className="text-destructive" />
            <Text className="flex-1">
              {fmt(RS.editor.pausedBanner, { reason: paused.replace(/^Paused: /, '') })}
            </Text>
          </View>
        ) : null}

        <View
          testID={TestIds.editRule.summary}
          className="rounded-xl bg-muted p-4"
          accessible
          accessibilityRole="text"
          accessibilityLabel={fmt(RS.editor.summaryLabel, { sentence })}
        >
          <Text className={draft.trigger ? 'font-medium' : 'text-muted-foreground'}>
            {sentence}
          </Text>
        </View>

        <View className="gap-1.5">
          <Text variant="subhead" className="px-1 font-semibold">
            {RS.editor.name}
          </Text>
          <TextInput
            testID={TestIds.editRule.nameInput}
            value={draft.name}
            onChangeText={(name) => edit({ type: 'name', name })}
            editable={!readOnly}
            maxLength={RULE_LIMITS.name}
            placeholder={draft.trigger ? sentence.slice(0, RULE_LIMITS.name) : RS.editor.name}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={RS.editor.name}
            className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
          />
        </View>

        <Section title={RS.editor.when}>
          <Row
            testID={TestIds.editRule.whenRow}
            label={whenLabel(draft.trigger, names) ?? RS.editor.choose}
            muted={!draft.trigger}
            error={errorText(triggerError, draft, names)}
            errorTestID={TestIds.editRule.error('when')}
            onPress={readOnly ? undefined : () => setPage({ kind: 'when' })}
          />
        </Section>

        <Section title={RS.editor.onlyIf} footnote={RS.editor.conditionsFootnote}>
          {draft.conditions.map((c, i) => (
            <Row
              key={`${conditionKey(c)}-${i}`}
              testID={TestIds.editRule.condition(i)}
              label={partLabel({ kind: 'condition', value: c }, names)}
              error={errorText(rowError(errors, 'condition', i), draft, names)}
              errorTestID={TestIds.editRule.error(`condition-${i}`)}
              onPress={
                readOnly || !needsValue(c)
                  ? undefined
                  : () => setPage({ kind: 'condition', index: i })
              }
              trailing={
                readOnly ? null : (
                  <IconButton
                    testID={TestIds.editRule.conditionRemove(i)}
                    icon={X}
                    label={RS.editor.removeCondition}
                    onPress={() => edit({ type: 'removeCondition', index: i })}
                  />
                )
              }
              actions={
                readOnly ? undefined : [{ name: 'remove', label: RS.editor.removeCondition }]
              }
              onAction={() => edit({ type: 'removeCondition', index: i })}
            />
          ))}
          {!readOnly && draft.conditions.length < RULE_LIMITS.maxConditions ? (
            <AddRow
              testID={TestIds.editRule.addCondition}
              label={RS.editor.addCondition}
              onPress={() => setPage({ kind: 'add-condition' })}
            />
          ) : null}
        </Section>

        <Section title={RS.editor.then} footnote={RS.editor.actionsFootnote}>
          {draft.actions.map((a, i) => (
            <Row
              key={`${actionKey(a)}-${i}`}
              testID={TestIds.editRule.action(i)}
              label={`${i + 1}. ${partLabel({ kind: 'action', value: a }, names)}`}
              error={errorText(rowError(errors, 'action', i), draft, names)}
              errorTestID={TestIds.editRule.error(i)}
              onPress={
                readOnly || !needsValue(a) ? undefined : () => setPage({ kind: 'action', index: i })
              }
              trailing={
                readOnly ? null : (
                  <View className="flex-row">
                    {draft.actions.length > 1 ? (
                      <>
                        <IconButton
                          icon={ChevronUp}
                          label={RS.list.moveUp}
                          disabled={i === 0}
                          onPress={() => edit({ type: 'moveAction', index: i, by: -1 })}
                        />
                        <IconButton
                          icon={ChevronDown}
                          label={RS.list.moveDown}
                          disabled={i === draft.actions.length - 1}
                          onPress={() => edit({ type: 'moveAction', index: i, by: 1 })}
                        />
                      </>
                    ) : null}
                    <IconButton
                      testID={TestIds.editRule.actionRemove(i)}
                      icon={X}
                      label={RS.editor.removeAction}
                      onPress={() => edit({ type: 'removeAction', index: i })}
                    />
                  </View>
                )
              }
              actions={
                readOnly
                  ? undefined
                  : [
                      { name: 'remove', label: RS.editor.removeAction },
                      { name: 'moveUp', label: RS.list.moveUp },
                      { name: 'moveDown', label: RS.list.moveDown },
                    ]
              }
              onAction={(name) => {
                if (name === 'remove') edit({ type: 'removeAction', index: i });
                if (name === 'moveUp') edit({ type: 'moveAction', index: i, by: -1 });
                if (name === 'moveDown') edit({ type: 'moveAction', index: i, by: 1 });
              }}
            />
          ))}
          {!readOnly && draft.actions.length < RULE_LIMITS.maxActions ? (
            <AddRow
              testID={TestIds.editRule.addAction}
              label={RS.editor.addAction}
              onPress={() => setPage({ kind: 'add-action' })}
            />
          ) : null}
        </Section>

        {/* The whole 48 dp row is the one switch, labelled once (J21; the 28 dp switch read "On, on"). */}
        <Pressable
          testID={TestIds.editRule.enabled}
          disabled={enabledLocked}
          onPress={() => edit({ type: 'enabled', enabled: !draft.enabled })}
          role="switch"
          accessibilityLabel={RS.editor.on}
          accessibilityState={{ checked: draft.enabled, disabled: enabledLocked }}
          className="min-h-12 flex-row items-center gap-3 rounded-xl bg-card px-4 active:bg-accent"
        >
          <Text className="flex-1">{RS.editor.on}</Text>
          <Switch
            checked={draft.enabled}
            disabled={enabledLocked}
            onCheckedChange={(enabled) => edit({ type: 'enabled', enabled })}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>

        {ruleId ? (
          <Section title={RS.editor.recentRuns}>
            {runs.length === 0 ? (
              <Text
                testID={TestIds.editRule.runsEmpty}
                variant="muted"
                className="rounded-xl bg-card px-4 py-3"
              >
                {RS.editor.noRuns}
              </Text>
            ) : (
              runs.map((run) => (
                <RunRow
                  key={run.id}
                  run={run}
                  project={project}
                  personName={(id) => directory.get(id).name}
                  onOpen={() => router.push(taskHref(project.id, run.taskId))}
                />
              ))
            )}
          </Section>
        ) : null}

        {ruleId && !readOnly ? (
          <Pressable
            testID={TestIds.editRule.delete}
            onPress={() => setDeleteOpen(true)}
            role="button"
            accessibilityLabel={RS.editor.deleteRule}
            className="min-h-12 items-center justify-center rounded-xl bg-card active:bg-accent"
          >
            <Text className="text-destructive">{RS.editor.deleteRule}</Text>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollView>

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={RS.editor.discardTitle}
        confirmLabel={RS.editor.discard}
        cancelLabel={RS.editor.keepEditing}
        destructive
        confirmTestID={TestIds.editRule.discardConfirm}
        onConfirm={leave}
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={fmt(RS.deleteRule.title, { rule: rule?.name ?? draft.name })}
        description={RS.deleteRule.body}
        confirmLabel={RS.deleteRule.confirm}
        destructive
        confirmTestID={TestIds.editRule.deleteConfirm}
        onConfirm={() => {
          if (ruleId) deleteRule(project.id, ruleId);
          leave();
        }}
      />
    </View>
  );
}

// ---------- value pages ----------

type Item<T> = {
  key: string;
  label: string;
  value: T;
  detail?: string;
  testID?: string;
  category?: (typeof STATUS_CATEGORIES)[number];
};
type ItemSection<T> = { title: string; items: Item<T>[] };

function ConditionValuePage({
  condition: c,
  def,
  statusSections,
  tagItems,
  peopleItems,
  priorityItems,
  onChange,
  onDone,
}: {
  condition: RuleCondition;
  def: FieldDef<unknown> | null;
  statusSections: ItemSection<string>[];
  tagItems: Item<string>[];
  peopleItems: Item<string>[];
  priorityItems: Item<string>[];
  onChange(c: RuleCondition): void;
  onDone(): void;
}) {
  const list = Array.isArray(c.value) ? (c.value as unknown[]) : [];
  switch (c.kind) {
    case 'priority':
      return (
        <PickList
          multi
          items={priorityItems}
          selected={list.map(String)}
          onPick={(i) => onChange({ ...c, value: toggleValue(list, i.value) })}
          onDone={onDone}
        />
      );
    case 'status':
      return (
        <PickList
          multi
          sections={statusSections}
          selected={list.map(String)}
          onPick={(i) => onChange({ ...c, value: toggleValue(list, i.value) })}
          onDone={onDone}
        />
      );
    case 'has_tag':
    case 'no_tag':
      return (
        <PickList
          items={tagItems}
          selected={typeof c.value === 'string' ? [c.value] : []}
          onPick={(i) => {
            onChange({ ...c, value: i.value });
            onDone();
          }}
        />
      );
    case 'assignee':
      return (
        <PickList
          items={peopleItems}
          selected={typeof c.value === 'string' ? [c.value] : []}
          onPick={(i) => {
            onChange({ ...c, value: i.value });
            onDone();
          }}
        />
      );
    case 'field': {
      if (def?.type === 'select')
        return (
          <PickList
            multi
            items={optionChoices(def, true).map((o) => ({ ...o, key: o.key }))}
            selected={list.map((v) => (v === null ? 'empty' : String(v)))}
            onPick={(i) => onChange({ ...c, op: 'is_any', value: toggleValue(list, i.value) })}
            onDone={onDone}
          />
        );
      if (def?.type === 'yesno')
        return (
          <PickList
            items={[
              { key: 'yes', label: RS.conditions.yes, value: 'yes' },
              { key: 'no', label: RS.conditions.no, value: 'no' },
            ]}
            selected={c.op ? [c.op] : []}
            onPick={(i) => {
              onChange({ ...c, op: i.value as 'yes', value: null });
              onDone();
            }}
          />
        );
      if (def?.type === 'number')
        return <NumberConditionPage condition={c} onChange={onChange} onDone={onDone} />;
      return (
        <PickList
          items={[
            { key: 'empty', label: RS.conditions.empty, value: 'empty' },
            { key: 'has-value', label: RS.conditions.has_value, value: 'has_value' },
          ]}
          selected={c.op ? [c.op === 'has_value' ? 'has-value' : c.op] : []}
          onPick={(i) => {
            onChange({ ...c, op: i.value as 'empty', value: null });
            onDone();
          }}
        />
      );
    }
    default:
      return null;
  }
}

function NumberConditionPage({
  condition: c,
  onChange,
  onDone,
}: {
  condition: RuleCondition;
  onChange(c: RuleCondition): void;
  onDone(): void;
}) {
  const { colors } = useColorScheme();
  const sep = React.useMemo(() => decimalSeparator(), []);
  const [text, setText] = React.useState(typeof c.value === 'number' ? String(c.value) : '');
  const numeric = c.op === 'gt' || c.op === 'lt' || c.op === 'eq';
  const ops = [
    { key: 'gt', label: RS.conditions.gt },
    { key: 'lt', label: RS.conditions.lt },
    { key: 'eq', label: RS.conditions.eq },
    { key: 'empty', label: RS.conditions.empty },
    { key: 'has-value', label: RS.conditions.has_value },
  ];
  const setNumber = (t: string) => {
    setText(t);
    const plain = toPlainNumber(t, sep);
    const n = plain === '' ? NaN : Number(plain);
    onChange({ ...c, value: Number.isFinite(n) ? n : null });
  };
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12 }}
    >
      <View className="overflow-hidden rounded-xl">
        {ops.map((o, i) => {
          const op = o.key === 'has-value' ? 'has_value' : o.key;
          const checked = c.op === op;
          return (
            <ItemRow
              key={o.key}
              testID={TestIds.editRule.value(o.key)}
              label={o.label}
              checked={checked}
              radio
              first={i === 0}
              onPress={() =>
                onChange({
                  ...c,
                  op: op as RuleCondition['op'],
                  value:
                    op === 'gt' || op === 'lt' || op === 'eq'
                      ? typeof c.value === 'number'
                        ? c.value
                        : null
                      : null,
                })
              }
            />
          );
        })}
      </View>
      {numeric ? (
        <TextInput
          testID={TestIds.editRule.valueInput}
          value={text}
          onChangeText={setNumber}
          keyboardType="decimal-pad"
          placeholder={RS.editor.number}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={RS.editor.number}
          className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
        />
      ) : null}
      <DoneButton onPress={onDone} />
    </ScrollView>
  );
}

function ActionValuePage({
  action: a,
  def,
  statusSections,
  tagItems,
  peopleItems,
  priorityItems,
  onChange,
  onDone,
}: {
  action: RuleAction;
  def: FieldDef<unknown> | null;
  statusSections: ItemSection<string>[];
  tagItems: Item<string>[];
  peopleItems: Item<string>[];
  priorityItems: Item<string>[];
  onChange(a: RuleAction): void;
  onDone(): void;
}) {
  const pickOne = (value: unknown) => {
    onChange({ ...a, value });
    onDone();
  };
  switch (a.kind) {
    case 'move':
      return (
        <PickList
          sections={statusSections}
          selected={typeof a.value === 'string' ? [a.value] : []}
          onPick={(i) => pickOne(i.value)}
        />
      );
    case 'priority':
      return (
        <PickList
          items={[...priorityItems, { key: 'none', label: BS.priority.none, value: 'none' }]}
          selected={a.value === undefined ? [] : [a.value === null ? 'none' : String(a.value)]}
          onPick={(i) => pickOne(i.value === 'none' ? null : i.value)}
        />
      );
    case 'add_tag':
    case 'remove_tag':
      return (
        <PickList
          items={tagItems}
          selected={typeof a.value === 'string' ? [a.value] : []}
          onPick={(i) => pickOne(i.value)}
        />
      );
    case 'assign':
      return (
        <PickList
          items={peopleItems}
          selected={typeof a.value === 'string' ? [a.value] : []}
          onPick={(i) => pickOne(i.value)}
        />
      );
    case 'due':
      return <DueValuePage action={a} onChange={onChange} onDone={onDone} />;
    case 'field':
      if (def?.type === 'select')
        return (
          <PickList
            items={[
              ...optionChoices(def, false),
              { key: 'clear', label: RS.actions.clear, value: null },
            ]}
            selected={a.value === undefined ? [] : [a.value === null ? 'clear' : String(a.value)]}
            onPick={(i) => pickOne(i.value)}
          />
        );
      if (def?.type === 'yesno')
        return (
          <PickList
            items={[
              { key: 'yes', label: RS.conditions.yes, value: true },
              { key: 'no', label: RS.conditions.no, value: false },
              { key: 'clear', label: RS.actions.clear, value: null },
            ]}
            selected={
              a.value === undefined ? [] : [a.value === null ? 'clear' : a.value ? 'yes' : 'no']
            }
            onPick={(i) => pickOne(i.value)}
          />
        );
      return <TypedValuePage action={a} def={def} onChange={onChange} onDone={onDone} />;
    default:
      return null;
  }
}

function DueValuePage({
  action: a,
  onChange,
  onDone,
}: {
  action: RuleAction;
  onChange(a: RuleAction): void;
  onDone(): void;
}) {
  const v = (a.value ?? null) as RuleDueValue | null;
  const days = v?.mode === 'in_days' ? v.days : 2;
  const set = (value: RuleDueValue, close = true) => {
    onChange({ ...a, value });
    if (close) onDone();
  };
  const step = (by: number) =>
    set({ mode: 'in_days', days: Math.max(1, Math.min(RULE_LIMITS.maxDueDays, days + by)) }, false);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View className="overflow-hidden rounded-xl">
        <ItemRow
          first
          radio
          label={RS.actions.today}
          checked={v?.mode === 'today'}
          testID={TestIds.editRule.value('today')}
          onPress={() => set({ mode: 'today' })}
        />
        <ItemRow
          radio
          label={RS.actions.tomorrow}
          checked={v?.mode === 'tomorrow'}
          testID={TestIds.editRule.value('tomorrow')}
          onPress={() => set({ mode: 'tomorrow' })}
        />
        <ItemRow
          radio
          label={fmt(RS.actions.inDays, { n: days })}
          checked={v?.mode === 'in_days'}
          testID={TestIds.editRule.value('in-days')}
          onPress={() => set({ mode: 'in_days', days }, false)}
          trailing={
            <View testID={TestIds.editRule.dueDays} className="flex-row items-center">
              <IconButton
                icon={Minus}
                label={RS.editor.fewer}
                disabled={days <= 1}
                onPress={() => step(-1)}
              />
              <Text className="min-w-8 text-center">{days}</Text>
              <IconButton
                icon={Plus}
                label={RS.editor.more}
                disabled={days >= RULE_LIMITS.maxDueDays}
                onPress={() => step(1)}
              />
            </View>
          }
        />
        <ItemRow
          radio
          label={RS.actions.remove}
          checked={v?.mode === 'remove'}
          testID={TestIds.editRule.value('remove')}
          onPress={() => set({ mode: 'remove' })}
        />
      </View>
      <DoneButton onPress={onDone} />
    </ScrollView>
  );
}

function TypedValuePage({
  action: a,
  def,
  onChange,
  onDone,
}: {
  action: RuleAction;
  def: FieldDef<unknown> | null;
  onChange(a: RuleAction): void;
  onDone(): void;
}) {
  const { colors } = useColorScheme();
  const sep = React.useMemo(() => decimalSeparator(), []);
  const [text, setText] = React.useState(
    a.value === null || a.value === undefined ? '' : String(a.value),
  );
  const isNumber = def?.type === 'number';
  const update = (t: string) => {
    setText(t);
    if (isNumber) {
      const plain = toPlainNumber(t, sep);
      const n = plain === '' ? NaN : Number(plain);
      onChange({ ...a, value: Number.isFinite(n) ? n : t ? t : undefined });
    } else onChange({ ...a, value: t.trim() ? t.trim() : undefined });
  };
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12 }}
    >
      <TextInput
        testID={TestIds.editRule.valueInput}
        value={text}
        onChangeText={update}
        autoFocus
        keyboardType={isNumber ? 'decimal-pad' : 'default'}
        placeholder={def?.type === 'date' ? RS.editor.datePlaceholder : RS.editor.value}
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={def?.name ?? RS.editor.value}
        className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground ios:text-body-ios android:text-body-android"
      />
      {def && a.value !== undefined && a.value !== null ? (
        <Text variant="muted">{fieldDisplay(def, a.value) ?? ''}</Text>
      ) : null}
      <View className="overflow-hidden rounded-xl">
        <ItemRow
          first
          radio
          label={RS.actions.clear}
          checked={a.value === null}
          testID={TestIds.editRule.value('clear')}
          onPress={() => {
            setText('');
            onChange({ ...a, value: null });
            onDone();
          }}
        />
      </View>
      <DoneButton onPress={onDone} />
    </ScrollView>
  );
}

// ---------- small pieces ----------

function PickList<T>({
  items,
  sections,
  selected,
  multi,
  onPick,
  onDone,
}: {
  items?: Item<T>[];
  sections?: ItemSection<T>[];
  selected: readonly string[];
  multi?: boolean;
  onPick(item: Item<T>): void;
  onDone?(): void;
}) {
  const groups = sections ?? [{ title: '', items: items ?? [] }];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
      {groups.map((g) => (
        <View key={g.title || 'all'} className="gap-2">
          {g.title ? (
            <Text variant="section" role="heading" className="px-4">
              {g.title}
            </Text>
          ) : null}
          <View className="overflow-hidden rounded-xl">
            {g.items.map((item, i) => (
              <ItemRow
                key={item.key}
                testID={item.testID ?? TestIds.editRule.value(item.key)}
                label={item.label}
                detail={item.detail}
                category={item.category}
                checked={selected.includes(item.key)}
                radio={!multi}
                multi={multi}
                first={i === 0}
                onPress={() => onPick(item)}
              />
            ))}
          </View>
        </View>
      ))}
      {multi && onDone ? <DoneButton onPress={onDone} /> : null}
    </ScrollView>
  );
}

function ItemRow({
  label,
  detail,
  checked,
  radio,
  multi,
  first,
  category,
  trailing,
  onPress,
  testID,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  radio?: boolean;
  multi?: boolean;
  first?: boolean;
  category?: (typeof STATUS_CATEGORIES)[number];
  trailing?: React.ReactNode;
  onPress(): void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role={multi ? 'checkbox' : radio ? 'radio' : 'button'}
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      accessibilityState={{ checked }}
      className={cn(
        'min-h-12 flex-row items-center gap-3 bg-card px-4 py-2 active:bg-accent',
        !first && 'border-t border-border',
      )}
    >
      {category ? (
        <Icon as={STATUS_ICON[category]} size={18} className={STATUS_CLASS[category]} />
      ) : null}
      <View className="flex-1">
        <Text>{label}</Text>
        {detail ? <Text variant="muted">{detail}</Text> : null}
      </View>
      {trailing}
      {checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
    </Pressable>
  );
}

function Section({
  title,
  footnote,
  children,
}: {
  title: string;
  footnote?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-2">
      <Text variant="section" role="heading" className="px-4">
        {title}
      </Text>
      <View className="overflow-hidden rounded-xl">{children}</View>
      {footnote ? (
        <Text variant="footnote" className="px-4 text-muted-foreground">
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}

function Row({
  label,
  muted,
  error,
  errorTestID,
  onPress,
  trailing,
  testID,
  actions,
  onAction,
}: {
  label: string;
  muted?: boolean;
  error: string | null;
  errorTestID?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  testID?: string;
  actions?: { name: string; label: string }[];
  onAction?(name: string): void;
}) {
  return (
    <View className="border-b border-border bg-card">
      <View className="min-h-12 flex-row items-center">
        <Pressable
          testID={testID}
          onPress={onPress}
          disabled={!onPress}
          role="button"
          accessibilityLabel={label}
          accessibilityActions={actions}
          onAccessibilityAction={(e) => onAction?.(e.nativeEvent.actionName)}
          className="min-h-12 flex-1 flex-row items-center gap-2 px-4 py-2 active:bg-accent"
        >
          <Text className={cn('flex-1', muted && 'text-muted-foreground')}>{label}</Text>
          {onPress && Platform.OS === 'ios' ? (
            <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
          ) : null}
        </Pressable>
        {trailing}
      </View>
      {error ? <ErrorLine testID={errorTestID} message={error} className="px-4 pb-2" /> : null}
    </View>
  );
}

function AddRow({ label, onPress, testID }: { label: string; onPress(): void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label.replace('+ ', '')}
      className="min-h-12 flex-row items-center gap-2 bg-card px-4 active:bg-accent"
    >
      <Icon as={Plus} size={18} className="text-primary" />
      <Text className="text-primary">{label.replace('+ ', '')}</Text>
    </Pressable>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: typeof X;
  label: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn('size-12 items-center justify-center', disabled && 'opacity-30')}
    >
      <Icon as={icon} size={18} className="text-muted-foreground" />
    </Pressable>
  );
}

function DoneButton({ onPress }: { onPress(): void }) {
  return (
    <Pressable
      testID={TestIds.editRule.valueDone}
      onPress={onPress}
      role="button"
      accessibilityLabel={RS.editor.done}
      className="min-h-12 items-center justify-center rounded-xl bg-primary active:opacity-80"
    >
      <Text className="font-semibold text-primary-foreground">{RS.editor.done}</Text>
    </Pressable>
  );
}

function RunRow({
  run,
  project,
  personName,
  onOpen,
}: {
  run: RunView;
  project: ProjectDoc;
  personName(id: string): string;
  onOpen(): void;
}) {
  const nowMs = useNow();
  const line = runLine(run, {
    personName,
    fieldName: (id) => liveFieldDef(project.fieldDefs, id)?.name ?? null,
  });
  const when = run.atMs ? relativeTime(run.atMs, nowMs) : '';
  return (
    <Pressable
      testID={TestIds.editRule.run(run.id)}
      onPress={onOpen}
      role="button"
      accessibilityLabel={[run.shortId, run.title, line, when].filter(Boolean).join(', ')}
      className="min-h-12 gap-0.5 border-b border-border bg-card px-4 py-2 active:bg-accent"
    >
      <Text numberOfLines={1}>
        {run.shortId ? <Text className="text-muted-foreground">{`${run.shortId} `}</Text> : null}
        {run.title}
      </Text>
      <Text variant="muted">{line}</Text>
      {when ? (
        <Text variant="caption" className="text-muted-foreground">
          {when}
        </Text>
      ) : null}
    </Pressable>
  );
}

function relativeTime(ms: number, nowMs: number): string {
  const min = Math.max(0, Math.round((nowMs - ms) / 60_000));
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
