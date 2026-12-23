import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Clock, Plus, TriangleAlert, Zap } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { isRuleActive, RULE_LIMITS, ruleExamples } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Fab, FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useProject, useProjectRole } from '@/data';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';

import { deleteRule, moveRuleTo, toggleRule, useRules, type RuleView } from '../data/rules';
import { pausedText, ruleNames, ruleText } from '../domain/rule-draft';
import { editRuleHref } from '../navigation';
import { RS } from '../strings';

/**
 * J20 Rules (ux-spec 12B.8; decisions-log M4 #1): the Owner's list in run order with a switch per
 * rule, paused and waiting lines, long-press menu (Edit, Move up, Move down, Turn on/off,
 * Delete). Members see the same list read-only (sentences only). Empty state with examples that
 * open J21 prefilled. Archived project: read-only with a footnote. "Add rule" is the floating "+"
 * (KD-30) and the "+" row after the list.
 */
export function RulesScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const { data: project, loading } = useProject(projectId);
  const { role, loading: roleLoading } = useProjectRole(project);
  const isOwner = role === 'owner';
  const canRead = role === 'owner' || role === 'member';
  const rulesState = useRules(canRead ? projectId : null);
  const rules = rulesState.data;
  const memberIds = React.useMemo(() => project?.memberIds ?? [], [project?.memberIds]);
  const directory = usePersonDirectory(memberIds);
  const [menuFor, setMenuFor] = React.useState<RuleView | null>(null);
  const [deleting, setDeleting] = React.useState<RuleView | null>(null);

  // Live rights (12B.1): Viewers (or a role change while open) go back to J5.
  const lost = !loading && !roleLoading && !!project && !canRead;
  React.useEffect(() => {
    if (lost && router.canGoBack()) router.back();
  }, [lost, router]);

  if (!project || !canRead) return <View className="flex-1 bg-background" />;

  const editable = isOwner && !project.archived;
  const canAdd = editable && rules.length < RULE_LIMITS.maxRules;
  const names = ruleNames(
    { columns: project.columns, tags: project.tags, fieldDefs: project.fieldDefs },
    (id) => directory.get(id).name,
  );
  const open = (ruleId: string, example?: string) =>
    router.push(editRuleHref(projectId, ruleId, example));
  const index = menuFor ? rules.findIndex((r) => r.id === menuFor.id) : -1;

  const setEnabled = (rule: RuleView, on: boolean) => {
    void Haptics.selectionAsync().catch(() => undefined);
    // A paused rule (other than "it ran too often") opens J21 at the broken part.
    if (!toggleRule(projectId, rule, on)) open(rule.id);
  };

  const header = <Stack.Screen options={{ title: RS.list.title }} />;
  // "Add rule" is the floating "+" (KD-30). While the empty state's own button shows, screen
  // readers skip it so the action is announced once.
  const fab = canAdd ? (
    <Fab
      {...hiddenWhileEmpty(!rulesState.loading && rules.length === 0)}
      accessibilityLabel={RS.list.add}
      testID={TestIds.rules.add}
      onPress={() => open('new')}
    />
  ) : null;

  if (rulesState.loading)
    return (
      <View testID={TestIds.rules.screen} className="flex-1 bg-background p-gutter">
        {header}
        <View testID={TestIds.rules.skeleton} className="gap-stack">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-control" />
          ))}
        </View>
        {fab}
      </View>
    );

  if (rules.length === 0) {
    const examples = editable ? ruleExamples(project.columns) : [];
    return (
      <View testID={TestIds.rules.screen} className="flex-1 bg-background">
        {header}
        <ScrollView contentContainerStyle={{ paddingBottom: canAdd ? FAB_CLEARANCE : 48 }}>
          <EmptyState
            icon={Zap}
            title={RS.list.emptyTitle}
            titleTestID={TestIds.rules.emptyTitle}
            body={RS.list.emptyBody}
            action={
              editable
                ? {
                    label: RS.list.emptyAction,
                    onPress: () => open('new'),
                    testID: TestIds.rules.emptyAdd,
                  }
                : undefined
            }
          />
          {examples.length ? (
            <ListSection header={RS.list.examples} className="mx-gutter">
              {examples.map((ex) => {
                const sentence = ruleText(
                  {
                    trigger: ex.rule.trigger,
                    conditions: [...(ex.rule.conditions ?? [])],
                    actions: [...ex.rule.actions],
                  },
                  names,
                );
                return (
                  <ListRow
                    key={ex.key}
                    testID={TestIds.rules.example(ex.key)}
                    icon={Zap}
                    title={sentence}
                    navigates
                    onPress={() => open('new', ex.key)}
                  />
                );
              })}
            </ListSection>
          ) : null}
          {project.archived ? (
            <Text
              testID={TestIds.rules.archivedNote}
              variant="footnote"
              className="px-8 pt-4 text-muted-foreground"
            >
              {RS.list.archived}
            </Text>
          ) : null}
        </ScrollView>
        {fab}
      </View>
    );
  }

  return (
    <View testID={TestIds.rules.screen} className="flex-1 bg-background">
      {header}
      <ScrollView
        contentContainerClassName="gap-stack p-gutter"
        contentContainerStyle={{ paddingBottom: canAdd ? FAB_CLEARANCE : 48 }}
      >
        <Text variant="footnote" className="px-gutter text-muted-foreground">
          {fmt(RS.list.intro, { project: project.name })}
        </Text>
        {!isOwner ? (
          <Text
            testID={TestIds.rules.readOnlyNote}
            variant="footnote"
            className="px-gutter text-muted-foreground"
          >
            {RS.list.readOnly}
          </Text>
        ) : null}
        <ListSection footer={RS.list.footnote}>
          {rules.map((rule, i) => {
            const sentence = ruleText(rule, names);
            const paused = rule.state === 'paused' ? pausedText(rule.pausedReason) : null;
            const on = isRuleActive(rule);
            const state = on ? RS.list.on : RS.list.off;
            return (
              <ListRow
                key={rule.id}
                testID={TestIds.rules.row(rule.id)}
                title={rule.name}
                subtitle={sentence}
                detail={
                  <>
                    {paused ? (
                      <View
                        testID={TestIds.rules.paused(rule.id)}
                        className="flex-row items-center gap-1.5"
                      >
                        <Icon as={TriangleAlert} size="sm" className="text-destructive" />
                        <Text variant="footnote" className="shrink text-destructive">
                          {paused}
                        </Text>
                      </View>
                    ) : null}
                    {rule.pending ? (
                      <View
                        testID={TestIds.rules.waiting(rule.id)}
                        className="flex-row items-center gap-1.5"
                      >
                        <Icon as={Clock} size="sm" className="text-muted-foreground" />
                        <Text variant="footnote" className="text-muted-foreground">
                          {RS.list.waiting}
                        </Text>
                      </View>
                    ) : null}
                  </>
                }
                onPress={editable ? () => open(rule.id) : undefined}
                onLongPress={editable ? () => setMenuFor(rule) : undefined}
                accessibilityLabel={[
                  fmt(RS.list.rowLabel, { name: rule.name, sentence, state }),
                  paused ? `${paused}.` : null,
                ]
                  .filter(Boolean)
                  .join(' ')}
                accessibilityActions={
                  editable
                    ? [
                        { name: 'toggle', label: on ? RS.list.turnOff : RS.list.turnOn },
                        { name: 'edit', label: RS.list.edit },
                        { name: 'moveUp', label: RS.list.moveUp },
                        { name: 'moveDown', label: RS.list.moveDown },
                        { name: 'delete', label: RS.list.delete },
                      ]
                    : undefined
                }
                onAccessibilityAction={(e) => {
                  const n = e.nativeEvent.actionName;
                  if (n === 'toggle') setEnabled(rule, !on);
                  if (n === 'edit') open(rule.id);
                  if (n === 'moveUp' && i > 0) moveRuleTo(projectId, rules, rule.id, i - 1);
                  if (n === 'moveDown' && i < rules.length - 1)
                    moveRuleTo(projectId, rules, rule.id, i + 1);
                  if (n === 'delete') setDeleting(rule);
                }}
                // The switch is its own control beside the row (tap the row to edit the rule).
                accessory={
                  editable ? (
                    <View className="pl-3 pr-3.5">
                      <Switch
                        testID={TestIds.rules.toggle(rule.id)}
                        checked={on}
                        onCheckedChange={(v) => setEnabled(rule, v)}
                        accessibilityLabel={fmt(RS.list.switchLabel, { name: rule.name, state })}
                      />
                    </View>
                  ) : null
                }
              />
            );
          })}
          {canAdd ? (
            <ListRow
              testID={TestIds.rules.addRow}
              icon={Plus}
              title={RS.list.addRow.replace('+ ', '')}
              primary
              accessibilityLabel={RS.list.add}
              onPress={() => open('new')}
            />
          ) : null}
        </ListSection>
        {project.archived ? (
          <Text
            testID={TestIds.rules.archivedNote}
            variant="footnote"
            className="px-gutter text-muted-foreground"
          >
            {RS.list.archived}
          </Text>
        ) : null}
      </ScrollView>

      {fab}
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={
          menuFor
            ? [
                {
                  key: 'edit',
                  label: RS.list.edit,
                  testID: TestIds.rules.edit,
                  onPress: () => open(menuFor.id),
                },
                {
                  key: 'up',
                  label: RS.list.moveUp,
                  testID: TestIds.rules.moveUp,
                  disabled: index <= 0,
                  onPress: () => moveRuleTo(projectId, rules, menuFor.id, index - 1),
                },
                {
                  key: 'down',
                  label: RS.list.moveDown,
                  testID: TestIds.rules.moveDown,
                  disabled: index < 0 || index >= rules.length - 1,
                  onPress: () => moveRuleTo(projectId, rules, menuFor.id, index + 1),
                },
                {
                  key: 'turn',
                  label: isRuleActive(menuFor) ? RS.list.turnOff : RS.list.turnOn,
                  testID: TestIds.rules.turn,
                  onPress: () => setEnabled(menuFor, !isRuleActive(menuFor)),
                },
                {
                  key: 'delete',
                  label: RS.list.delete,
                  destructive: true,
                  testID: TestIds.rules.delete,
                  onPress: () => setDeleting(menuFor),
                },
              ]
            : []
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={fmt(RS.deleteRule.title, { rule: deleting?.name ?? '' })}
        description={RS.deleteRule.body}
        confirmLabel={RS.deleteRule.confirm}
        destructive
        confirmTestID={TestIds.rules.deleteConfirm}
        onConfirm={() => deleting && deleteRule(projectId, deleting.id)}
      />
    </View>
  );
}
