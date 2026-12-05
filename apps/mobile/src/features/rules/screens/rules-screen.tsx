import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Clock, Plus, TriangleAlert, Zap } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { isRuleActive, RULE_LIMITS, ruleExamples, ruleSentence } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { ActionSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useProject, useProjectRole } from '@/data';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { deleteRule, moveRuleTo, toggleRule, useRules, type RuleView } from '../data/rules';
import { pausedText, ruleNames } from '../domain/rule-draft';
import { editRuleHref } from '../navigation';
import { RS } from '../strings';

/**
 * J20 Rules (ux-spec 12B.8; decisions-log M4 #1): the Owner's list in run order with a switch per
 * rule, paused and waiting lines, long-press menu (Edit, Move up, Move down, Turn on/off,
 * Delete). Members see the same list read-only (sentences only). Empty state with examples that
 * open J21 prefilled. Archived project: read-only with a footnote.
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

  const header = (
    <Stack.Screen
      options={{
        title: RS.list.title,
        headerRight: canAdd
          ? () => (
              <Pressable
                testID={TestIds.rules.add}
                onPress={() => open('new')}
                role="button"
                accessibilityLabel={RS.list.add}
                {...hiddenWhileEmpty(!rulesState.loading && rules.length === 0)}
                className="min-h-12 min-w-12 items-center justify-center"
              >
                <Icon as={Plus} size={24} className="text-primary" />
              </Pressable>
            )
          : undefined,
      }}
    />
  );

  if (rulesState.loading)
    return (
      <View testID={TestIds.rules.screen} className="flex-1 gap-3 bg-background p-4">
        {header}
        <View testID={TestIds.rules.skeleton} className="gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </View>
      </View>
    );

  if (rules.length === 0) {
    const examples = editable ? ruleExamples(project.columns) : [];
    return (
      <ScrollView
        testID={TestIds.rules.screen}
        className="flex-1 bg-background"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        {header}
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
          <View className="gap-2 px-4">
            <Text variant="section" role="heading" className="px-4">
              {RS.list.examples}
            </Text>
            <View className="overflow-hidden rounded-xl">
              {examples.map((ex, i) => {
                const sentence = ruleSentence(
                  {
                    trigger: ex.rule.trigger,
                    conditions: [...(ex.rule.conditions ?? [])],
                    actions: [...ex.rule.actions],
                  },
                  names,
                );
                return (
                  <Pressable
                    key={ex.key}
                    testID={TestIds.rules.example(ex.key)}
                    onPress={() => open('new', ex.key)}
                    role="button"
                    accessibilityLabel={sentence}
                    className={cn(
                      'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent',
                      i > 0 && 'border-t border-border',
                    )}
                  >
                    <Icon as={Zap} size={18} className="text-primary" />
                    <Text className="flex-1">{sentence}</Text>
                    {Platform.OS === 'ios' ? (
                      <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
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
    );
  }

  return (
    <View testID={TestIds.rules.screen} className="flex-1 bg-background">
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
        <Text variant="footnote" className="px-4 text-muted-foreground">
          {fmt(RS.list.intro, { project: project.name })}
        </Text>
        {!isOwner ? (
          <Text
            testID={TestIds.rules.readOnlyNote}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {RS.list.readOnly}
          </Text>
        ) : null}
        <View className="overflow-hidden rounded-xl">
          {rules.map((rule, i) => {
            const sentence = ruleSentence(rule, names);
            const paused = rule.state === 'paused' ? pausedText(rule.pausedReason) : null;
            const on = isRuleActive(rule);
            const state = on ? RS.list.on : RS.list.off;
            return (
              <Pressable
                key={rule.id}
                testID={TestIds.rules.row(rule.id)}
                onPress={editable ? () => open(rule.id) : undefined}
                onLongPress={editable ? () => setMenuFor(rule) : undefined}
                disabled={!editable}
                role={editable ? 'button' : undefined}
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
                className={cn(
                  'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3',
                  editable && 'active:bg-accent',
                  i > 0 && 'border-t border-border',
                )}
              >
                <View className="flex-1 gap-0.5">
                  <Text className="font-semibold">{rule.name}</Text>
                  <Text variant="muted">{sentence}</Text>
                  {paused ? (
                    <View
                      testID={TestIds.rules.paused(rule.id)}
                      className="flex-row items-center gap-1.5"
                    >
                      <Icon as={TriangleAlert} size={14} className="text-destructive" />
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
                      <Icon as={Clock} size={14} className="text-muted-foreground" />
                      <Text variant="footnote" className="text-muted-foreground">
                        {RS.list.waiting}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {editable ? (
                  <Switch
                    testID={TestIds.rules.toggle(rule.id)}
                    checked={on}
                    onCheckedChange={(v) => setEnabled(rule, v)}
                    accessibilityLabel={fmt(RS.list.switchLabel, { name: rule.name, state })}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
        {canAdd ? (
          <Pressable
            testID={TestIds.rules.addRow}
            onPress={() => open('new')}
            role="button"
            accessibilityLabel={RS.list.add}
            className="min-h-12 flex-row items-center gap-2 rounded-xl bg-card px-4 active:bg-accent"
          >
            <Icon as={Plus} size={20} className="text-primary" />
            <Text className="text-primary">{RS.list.addRow.replace('+ ', '')}</Text>
          </Pressable>
        ) : null}
        <Text variant="footnote" className="px-4 text-muted-foreground">
          {RS.list.footnote}
        </Text>
        {project.archived ? (
          <Text
            testID={TestIds.rules.archivedNote}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {RS.list.archived}
          </Text>
        ) : null}
      </ScrollView>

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
