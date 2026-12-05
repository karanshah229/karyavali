import * as Haptics from 'expo-haptics';
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { AlertTriangle, ChevronDown, CircleCheck, FileDown } from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import {
  deriveProjectKey,
  importSummary,
  LIMITS,
  liveFieldDefs,
  problemText,
  sortColumns,
  validateProjectKey,
  type ColumnMapping,
  type FieldType,
  type ImportPayload,
  type MatchCandidate,
  type Priority,
  type StatusCategory,
  ImportFile,
  ImportFileError,
} from '@karyavali/shared';

import { ListSection } from '@/components/list-row';
import { ActionSheet, ControlledSheet, type SheetAction } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { sanitiseKey } from '@/data/board';
import { useMembers } from '@/data/members';
import { usePublicPeople } from '@/data/people';
import { useAllProjects } from '@/data/queries';
import { projectHref } from '@/features/board/navigation';
import { usePeopleRows } from '@/features/contacts/hooks/use-people';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { keyErrorText } from '@/features/projects/screens/new-project-screen';
import { useIsOnline } from '@/hooks/use-network';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { NavButton, ProgressBar, SwitchRow } from '../components/bits';
import {
  newDocId,
  pickImportFile,
  retryImport,
  startImport,
  useImportJob,
  type ImportJobDoc,
} from '../data/imports';
import {
  buildPayload,
  chooseTarget,
  columnSample,
  columnValues,
  defaultPersonChoices,
  defaultStatusChoices,
  fieldLimitExceeded,
  fileRowCount,
  isCsv,
  mappingDatesAmbiguous,
  MAX_NEW_STATUSES,
  neededSteps,
  newFieldTypes,
  newStatusNames,
  nextStep,
  personValues,
  phoneDayFirst,
  previousStep,
  readRows,
  statusPlan,
  statusValues,
  stepNumber,
  targetMenu,
  initialMappings,
  unknownPriorityValues,
  type MenuTarget,
  type PersonChoice,
  type CsvFile,
  type StatusChoice,
  type TargetInfo,
  type WizardChoices,
  type WizardStep,
} from '../domain/import-wizard';
import { IES } from '../strings';

const S = IES.p13;
const PRIORITY_KEYS = ['urgent', 'high', 'medium', 'low', 'none'] as const;
const FIELD_TYPE_KEYS: FieldType[] = ['text', 'number', 'date', 'select', 'yesno'];
const CATEGORIES: StatusCategory[] = ['open', 'in_progress', 'done'];
const SILENT = new Set([
  'status_type',
  'issue_id',
  'relation_blocks_in',
  'relation_blocks_out',
  'relation_relates',
  'archived',
]);

type Picked = { fileName: string; file: ImportFile };
type Menu =
  | { kind: 'column'; index: number }
  | { kind: 'fieldType'; index: number }
  | { kind: 'status'; key: string }
  | { kind: 'statusType'; key: string }
  | { kind: 'priority'; key: string }
  | { kind: 'existing' }
  | null;

/** P13 Import (ux-spec 12B.14): file → where → columns → values → people → review → importing. */
export function ImportScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ importId?: string }>();
  const pid = useAuthStore((s) => s.pid);
  const online = useIsOnline();
  const { data: projects } = useAllProjects();

  const [step, setStep] = React.useState<WizardStep>(params.importId ? 'importing' : 'file');
  const [importId, setImportId] = React.useState<string | null>(params.importId ?? null);
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [reading, setReading] = React.useState<string | null>(null);
  const [fileError, setFileError] = React.useState<{
    error: ImportFileError;
    count?: number;
  } | null>(null);
  const [jiraOpen, setJiraOpen] = React.useState(false);
  const [targetKind, setTargetKind] = React.useState<'new' | 'existing'>('new');
  const [newName, setNewName] = React.useState('');
  const [newKey, setNewKey] = React.useState<string | null>(null);
  const [existingId, setExistingId] = React.useState<string | null>(null);
  const [jsonIndex, setJsonIndex] = React.useState(0);
  const [mappings, setMappings] = React.useState<ColumnMapping[]>([]);
  const [announce, setAnnounce] = React.useState<string | null>(null);
  const [dayFirst, setDayFirst] = React.useState(() => phoneDayFirst());
  const [statusOverrides, setStatusOverrides] = React.useState<Record<string, StatusChoice>>({});
  const [priorityOverrides, setPriorityOverrides] = React.useState<Record<string, Priority | null>>(
    {},
  );
  const [peopleOverrides, setPeopleOverrides] = React.useState<Record<string, PersonChoice>>({});
  const [personPickerKey, setPersonPickerKey] = React.useState<string | null>(null);
  const [addPeople, setAddPeople] = React.useState(false);
  const [menu, setMenu] = React.useState<Menu>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const [startError, setStartError] = React.useState(false);

  const file = picked?.file ?? null;
  const json = file && !isCsv(file) ? file : null;
  const csv = file && isCsv(file) ? file : null;
  const ownedProjects = React.useMemo(
    () => projects.filter((p) => p.ownerId === pid && !p.archived),
    [projects, pid],
  );
  const keysInUse = React.useMemo(() => projects.map((p) => p.key), [projects]);
  const existing = ownedProjects.find((p) => p.id === existingId) ?? null;

  const targetInfo: TargetInfo = React.useMemo(
    () =>
      targetKind === 'existing' && existing
        ? {
            kind: 'existing',
            projectId: existing.id,
            name: existing.name,
            personal: existing.personal,
            columns: existing.columns,
            tags: existing.tags,
            fieldDefs: existing.fieldDefs,
          }
        : { kind: 'new', name: newName.trim() },
    [targetKind, existing, newName],
  );

  const read = React.useMemo(
    () => (file ? readRows(file, { mappings, dayFirst, jsonIndex }) : null),
    [file, mappings, dayFirst, jsonIndex],
  );
  const rows = React.useMemo(() => read?.rows ?? [], [read]);
  const steps = React.useMemo(
    () => neededSteps({ file, mappings, target: targetInfo.kind, rows }),
    [file, mappings, targetInfo.kind, rows],
  );

  // ---- values and people (defaults + the person's overrides)
  const sValues = React.useMemo(() => statusValues(rows), [rows]);
  const statusDefaults = React.useMemo(
    () => defaultStatusChoices(sValues, targetInfo),
    [sValues, targetInfo],
  );
  const statuses = React.useMemo(() => {
    const out: Record<string, StatusChoice> = { ...statusDefaults };
    for (const [k, v] of Object.entries(statusOverrides)) if (k in out) out[k] = v;
    return out;
  }, [statusDefaults, statusOverrides]);
  const pValues = React.useMemo(() => unknownPriorityValues(rows), [rows]);
  const priorities = React.useMemo(() => {
    const out: Record<string, Priority | null> = {};
    for (const v of pValues)
      out[v.key] = v.key in priorityOverrides ? (priorityOverrides[v.key] ?? null) : null;
    return out;
  }, [pValues, priorityOverrides]);

  const members = useMembers(targetInfo.kind === 'existing' ? targetInfo.projectId : null);
  const contactRows = usePeopleRows();
  const memberIds = React.useMemo(() => members.data.map((m) => m.personId), [members.data]);
  const contactIds = React.useMemo(
    () => [...new Set(contactRows.map((r) => r.match?.personId).filter((x): x is string => !!x))],
    [contactRows],
  );
  const candidateIds = React.useMemo(
    () => [...new Set([...(pid ? [pid] : []), ...memberIds, ...contactIds])],
    [pid, memberIds, contactIds],
  );
  const directory = usePersonDirectory(candidateIds);
  const publicPeople = usePublicPeople(candidateIds);
  const candidates: MatchCandidate[] = React.useMemo(
    () =>
      candidateIds.map((id) => ({
        personId: id,
        names: [
          directory.get(id).name,
          publicPeople[id]?.displayName ?? '',
          ...contactRows.filter((r) => r.match?.personId === id).map((r) => r.localName ?? ''),
        ].filter(Boolean),
      })),
    [candidateIds, directory, publicPeople, contactRows],
  );
  const peopleVals = React.useMemo(() => personValues(rows, !!json), [rows, json]);
  const people = React.useMemo(() => {
    const defaults = defaultPersonChoices(peopleVals, candidates, !!json);
    return { ...defaults, ...peopleOverrides };
  }, [peopleVals, candidates, json, peopleOverrides]);

  const effectiveKey = newKey ?? deriveProjectKey(newName);
  const keyCode = validateProjectKey(effectiveKey, keysInUse);
  const targetName = targetInfo.kind === 'existing' ? targetInfo.name : newName.trim();

  const choices = (projectId: string): WizardChoices => ({
    fileName: picked?.fileName ?? 'file',
    sourceKind: file?.kind ?? 'csv',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    target:
      targetInfo.kind === 'existing'
        ? { kind: 'existing', projectId: targetInfo.projectId }
        : {
            kind: 'new',
            projectId,
            name: newName.trim(),
            key: effectiveKey,
            color: null,
            icon: null,
          },
    targetInfo,
    addPeopleAsMembers: addPeople,
    mappings,
    dayFirst,
    jsonFields: json ? (json.data.projects[jsonIndex]?.fields ?? []) : undefined,
    statuses,
    priorities,
    people,
  });

  const preview: ImportPayload | null = React.useMemo(
    () => (step === 'review' && read ? buildPayload(rows, read, choices('preview')) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `choices` reads the state listed here.
    [
      step,
      read,
      rows,
      statuses,
      priorities,
      people,
      targetInfo,
      addPeople,
      mappings,
      newName,
      effectiveKey,
      jsonIndex,
    ],
  );

  // ---- navigation
  const dirty = !!picked && step !== 'importing';
  React.useEffect(() => {
    navigation.setOptions({ gestureEnabled: !dirty });
  }, [navigation, dirty]);

  const close = () => router.back();
  const cancel = () => (dirty ? setDiscardOpen(true) : close());
  const back = React.useCallback(() => {
    const prev = previousStep(step, steps);
    if (prev) setStep(prev);
  }, [step, steps]);

  useFocusEffect(
    React.useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step === 'importing' || step === 'file') {
          if (step === 'file' && picked) {
            setDiscardOpen(true);
            return true;
          }
          return false;
        }
        back();
        return true;
      });
      return () => sub.remove();
    }, [step, picked, back]),
  );

  const choose = async () => {
    setFileError(null);
    const res = await pickImportFile((name) => setReading(name));
    setReading(null);
    if (res.kind === 'canceled') return;
    if (res.kind === 'error') {
      setFileError({ error: res.error, count: res.count });
      return;
    }
    const f = res.file;
    setPicked({ fileName: res.fileName, file: f });
    setStatusOverrides({});
    setPriorityOverrides({});
    setPeopleOverrides({});
    setJsonIndex(0);
    setTargetKind('new');
    setNewKey(null);
    setNewName(defaultProjectName(res.fileName, f));
    setMappings(isCsv(f) ? initialMappings(f, { kind: 'new', name: '' }) : []);
    setStep('where');
  };

  const goNext = () => {
    if (step === 'where' && csv) setMappings(initialMappings(csv, targetInfo));
    setStep(nextStep(step, steps));
  };

  const start = async () => {
    if (!read || !online || starting) return;
    setStarting(true);
    setStartError(false);
    try {
      const id = newDocId(`people/${pid ?? 'x'}/imports`);
      const projectId =
        targetInfo.kind === 'existing' ? targetInfo.projectId : newDocId('projects');
      const payload = buildPayload(rows, read, choices(projectId));
      await startImport(id, payload, targetName);
      setImportId(id);
      setStep('importing');
    } catch {
      setStartError(true);
    } finally {
      setStarting(false);
    }
  };

  // ---- render
  const num = stepNumber(step, steps);
  const leftNav =
    step === 'importing' ? (
      <NavButton testID={TestIds.import.close} label={S.close} onPress={close} />
    ) : step === 'file' ? (
      <NavButton testID={TestIds.import.cancel} label={S.cancel} onPress={cancel} />
    ) : (
      <NavButton label={S.back} onPress={back} />
    );
  const rightNav =
    step !== 'file' && step !== 'importing' ? (
      <NavButton testID={TestIds.import.cancel} label={S.cancel} onPress={cancel} />
    ) : null;

  return (
    <View testID={TestIds.import.sheet} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: S.title,
          headerBackVisible: false,
          headerLeft: () => leftNav,
          headerRight: rightNav ? () => rightNav : undefined,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}
      >
        {num ? (
          <View
            accessible
            role="heading"
            accessibilityLabel={`${fmt(S.step, num)}, ${S.stepNames[step]}`}
          >
            <Text testID={TestIds.import.step} variant="footnote" className="text-muted-foreground">
              {fmt(S.step, num)}
            </Text>
            <Text variant="title3">{S.stepNames[step]}</Text>
          </View>
        ) : null}

        {step === 'file' ? (
          <FileStep
            reading={reading}
            error={fileError}
            jiraOpen={jiraOpen}
            onToggleJira={() => setJiraOpen((o) => !o)}
            onChoose={() => void choose()}
          />
        ) : null}

        {step === 'where' && file ? (
          <View className="gap-4">
            <Text testID={TestIds.import.detected} className="font-semibold">
              {detectedLine(file)}
            </Text>
            {json && json.data.projects.length > 1 ? (
              <ListSection footer={S.chooseOneProject}>
                {json.data.projects.map((p, i) => (
                  <ChoiceRow
                    key={p.id || i}
                    testID={TestIds.import.jsonProject(i)}
                    label={p.name}
                    detail={fmt(S.tasksCount, { n: p.tasks.length })}
                    selected={jsonIndex === i}
                    onPress={() => {
                      setJsonIndex(i);
                      if (targetKind === 'new') setNewName(p.name.slice(0, LIMITS.projectName));
                    }}
                  />
                ))}
              </ListSection>
            ) : null}
            <ListSection>
              <ChoiceRow
                testID={TestIds.import.targetNew}
                label={S.newProject}
                selected={targetKind === 'new'}
                onPress={() => setTargetKind('new')}
              />
              <ChoiceRow
                testID={TestIds.import.targetExisting}
                label={S.existingProject}
                selected={targetKind === 'existing'}
                onPress={() => {
                  setTargetKind('existing');
                  if (!existingId && ownedProjects[0]) setExistingId(ownedProjects[0].id);
                }}
              />
            </ListSection>
            {targetKind === 'new' ? (
              <View className="gap-3">
                <View className="gap-1.5">
                  <Text variant="subhead" className="font-semibold">
                    {S.name}
                  </Text>
                  <Input
                    testID={TestIds.import.newNameInput}
                    value={newName}
                    onChangeText={setNewName}
                    maxLength={LIMITS.projectName}
                    accessibilityLabel={S.name}
                  />
                </View>
                <View className="gap-1.5">
                  <Text variant="subhead" className="font-semibold">
                    {S.key}
                  </Text>
                  <Input
                    testID={TestIds.import.newKeyInput}
                    value={effectiveKey}
                    onChangeText={(t) => setNewKey(sanitiseKey(t))}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={LIMITS.projectKeyMax}
                    accessibilityLabel={S.key}
                  />
                  {effectiveKey && keyCode ? (
                    <Text
                      testID={TestIds.import.keyError}
                      variant="footnote"
                      className="text-destructive"
                    >
                      {keyErrorText(keyCode, effectiveKey)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <Pressable
                testID={TestIds.import.existingProject}
                onPress={() => setMenu({ kind: 'existing' })}
                role="button"
                accessibilityLabel={`${S.existingProject}, ${existing?.name ?? ''}`}
                className="min-h-12 flex-row items-center justify-between rounded-xl bg-card px-4 py-3"
              >
                <Text>{existing?.name ?? '—'}</Text>
                <Icon as={ChevronDown} size={18} className="text-muted-foreground" />
              </Pressable>
            )}
            <Text variant="footnote" className="text-muted-foreground">
              {S.whereFootnote}
            </Text>
            <Button
              testID={TestIds.import.next}
              disabled={targetKind === 'new' ? !newName.trim() || keyCode !== null : !existing}
              onPress={goNext}
            >
              <Text className="text-primary-foreground">{S.next}</Text>
            </Button>
          </View>
        ) : null}

        {step === 'columns' && csv ? (
          <View className="gap-4">
            <Text>{S.columnsIntro}</Text>
            {announce ? (
              <Text
                variant="footnote"
                className="text-muted-foreground"
                accessibilityLiveRegion="polite"
              >
                {announce}
              </Text>
            ) : null}
            <View className="overflow-hidden rounded-xl">
              {mappings
                .filter((m) => !SILENT.has(m.target))
                .map((m) => {
                  const sample = columnSample(csv, m.index);
                  const label = targetLabel(m, targetInfo);
                  return (
                    <Pressable
                      key={m.index}
                      testID={TestIds.import.column(m.index)}
                      onPress={() => setMenu({ kind: 'column', index: m.index })}
                      role="button"
                      accessibilityLabel={[
                        m.header,
                        sample ? fmt(S.sample, { value: sample }) : null,
                        label,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      className="min-h-12 flex-row items-center gap-3 border-b border-border bg-card px-4 py-3 active:bg-accent"
                    >
                      <View className="flex-1 gap-0.5">
                        <Text className="font-semibold">{m.header}</Text>
                        {sample ? (
                          <Text variant="muted" numberOfLines={1} className="shrink">
                            {fmt(S.sample, { value: sample })}
                          </Text>
                        ) : null}
                      </View>
                      <View
                        testID={TestIds.import.columnTarget(m.index)}
                        className="flex-row items-center gap-1"
                      >
                        <Text
                          className={m.target === 'skip' ? 'text-muted-foreground' : 'text-primary'}
                        >
                          {label}
                        </Text>
                        <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
                      </View>
                    </Pressable>
                  );
                })}
            </View>
            {fieldLimitExceeded(mappings, targetInfo) ? (
              <Text className="text-destructive">{S.fieldLimit}</Text>
            ) : null}
            {mappingDatesAmbiguous(csv, mappings) ? (
              <View className="gap-2">
                <Text variant="section" role="heading" className="px-4">
                  {S.dates}
                </Text>
                <Text>{S.datesQuestion}</Text>
                <SegmentedControl
                  accessibilityLabel={S.datesQuestion}
                  value={dayFirst ? 'day' : 'month'}
                  onChange={(v) => setDayFirst(v === 'day')}
                  options={[
                    {
                      value: 'day',
                      label: S.dayFirst,
                      testID: TestIds.import.dateOrder('day-first'),
                    },
                    {
                      value: 'month',
                      label: S.monthFirst,
                      testID: TestIds.import.dateOrder('month-first'),
                    },
                  ]}
                />
              </View>
            ) : null}
            <Text variant="footnote" className="text-muted-foreground">
              {S.columnsFootnote}
            </Text>
            {!mappings.some((m) => m.target === 'title') ? (
              <Text testID={TestIds.import.titleRequired} className="text-destructive">
                {S.titleRequired}
              </Text>
            ) : null}
            <Button
              testID={TestIds.import.next}
              disabled={
                !mappings.some((m) => m.target === 'title') ||
                fieldLimitExceeded(mappings, targetInfo)
              }
              onPress={goNext}
            >
              <Text className="text-primary-foreground">{S.next}</Text>
            </Button>
          </View>
        ) : null}

        {step === 'values' ? (
          <View className="gap-4">
            {sValues.length > 0 ? (
              <ListSection header={S.statuses}>
                {sValues.map((v, i) => (
                  <ValueRow
                    key={v.key}
                    testID={TestIds.import.status(i)}
                    targetTestID={TestIds.import.statusTarget(i)}
                    label={fmt(S.valueCount, { value: v.value, n: v.count })}
                    target={statusLabel(statuses[v.key], targetInfo)}
                    onPress={() => setMenu({ kind: 'status', key: v.key })}
                  />
                ))}
              </ListSection>
            ) : null}
            <Text variant="footnote" className="text-muted-foreground">
              {[
                S.statusFootnote,
                ...statusPlan(statuses, targetInfo).added.map((a) =>
                  fmt(S.added, { status: a.name }),
                ),
              ].join(' ')}
            </Text>
            {pValues.length > 0 ? (
              <ListSection header={S.priorities}>
                {pValues.map((v, i) => (
                  <ValueRow
                    key={v.key}
                    testID={TestIds.import.priority(i)}
                    label={fmt(S.valueCount, { value: v.value, n: v.count })}
                    target={S.priorityLevels[priorities[v.key] ?? 'none']}
                    onPress={() => setMenu({ kind: 'priority', key: v.key })}
                  />
                ))}
              </ListSection>
            ) : null}
            <NewOptions
              csv={csv}
              mappings={mappings}
              json={json}
              jsonIndex={jsonIndex}
              targetInfo={targetInfo}
            />
            <Button testID={TestIds.import.next} onPress={goNext}>
              <Text className="text-primary-foreground">{S.next}</Text>
            </Button>
          </View>
        ) : null}

        {step === 'people' ? (
          <View className="gap-4">
            <Text>{S.peopleIntro}</Text>
            <View className="overflow-hidden rounded-xl">
              {peopleVals.map((v, i) => {
                const c = people[v.key];
                const matched = c?.personId ? directory.get(c.personId).name : null;
                const reason = c?.personId
                  ? c.reason === 'account'
                    ? S.byAccount
                    : c.reason === 'name'
                      ? S.byName
                      : null
                  : c?.ambiguous
                    ? fmt(S.ambiguous, { n: c.ambiguous, name: v.name })
                    : null;
                return (
                  <Pressable
                    key={v.key}
                    testID={TestIds.import.person(i)}
                    onPress={() => setPersonPickerKey(v.key)}
                    role="button"
                    accessibilityLabel={[
                      v.name,
                      fmt(S.tasksCount, { n: v.count }),
                      matched ?? S.unassigned,
                      reason,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    className="min-h-12 gap-1 border-b border-border bg-card px-4 py-3 active:bg-accent"
                  >
                    <View className="flex-row items-center justify-between gap-3">
                      <Text className="flex-1 font-semibold">{v.name}</Text>
                      <Text variant="muted">{fmt(S.tasksCount, { n: v.count })}</Text>
                    </View>
                    <Text className={matched ? undefined : 'text-muted-foreground'}>
                      {matched ?? S.unassigned}
                    </Text>
                    {reason ? <Text variant="muted">{reason}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            {targetInfo.kind === 'existing' && targetInfo.personal ? null : (
              <View className="overflow-hidden rounded-xl">
                <SwitchRow
                  testID={TestIds.import.addPeople}
                  label={fmt(S.addPeople, { project: targetName })}
                  value={addPeople}
                  onChange={setAddPeople}
                />
              </View>
            )}
            <Text variant="footnote" className="text-muted-foreground">
              {S.peopleFootnote}
            </Text>
            <Button testID={TestIds.import.next} onPress={goNext}>
              <Text className="text-primary-foreground">{S.next}</Text>
            </Button>
          </View>
        ) : null}

        {step === 'review' && preview ? (
          <ReviewStep
            payload={preview}
            targetInfo={targetInfo}
            targetName={targetName}
            online={online}
            starting={starting}
            startError={startError}
            onStart={() => void start()}
          />
        ) : null}

        {step === 'importing' ? (
          <ImportingStep
            importId={importId}
            onClose={close}
            onOpen={(projectId) => {
              router.back();
              setTimeout(() => router.navigate(projectHref(projectId)), 50);
            }}
          />
        ) : null}
      </ScrollView>

      <ActionSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        title={menuTitle(menu, mappings)}
        sections={menuSections({
          menu,
          csv,
          mappings,
          targetInfo,
          dayFirst,
          statuses,
          ownedProjects,
          existingId,
          onTarget: (index, choice) => {
            const res = chooseTarget(mappings, index, choice);
            setMappings(res.mappings);
            if (res.moved) {
              const text = fmt(S.moved, {
                target: S.targets[res.moved.target as keyof typeof S.targets] ?? res.moved.target,
                from: res.moved.from,
                to: res.moved.to,
              });
              setAnnounce(text);
              AccessibilityInfo.announceForAccessibility(text);
            }
          },
          onFieldType: (index) => setMenu({ kind: 'fieldType', index }),
          onStatus: (key, choice) => setStatusOverrides((o) => ({ ...o, [key]: choice })),
          onStatusType: (key) => setMenu({ kind: 'statusType', key }),
          onPriority: (key, p) => setPriorityOverrides((o) => ({ ...o, [key]: p })),
          onExisting: (id) => setExistingId(id),
          sValues,
        })}
      />

      <PersonPicker
        open={personPickerKey !== null}
        onClose={() => setPersonPickerKey(null)}
        memberIds={memberIds}
        contactIds={contactIds}
        nameOf={(id) => directory.get(id).name}
        selected={personPickerKey ? (people[personPickerKey]?.personId ?? null) : null}
        onPick={(personId) => {
          if (!personPickerKey) return;
          setPeopleOverrides((o) => ({
            ...o,
            [personPickerKey]: { personId, reason: personId ? 'picked' : null },
          }));
          setPersonPickerKey(null);
        }}
      />

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={S.discardTitle}
        confirmLabel={S.discard}
        cancelLabel={S.keepGoing}
        destructive
        confirmTestID={TestIds.import.discardConfirm}
        onConfirm={close}
      />
    </View>
  );
}

// ---------------------------------------------------------------- helpers

function defaultProjectName(fileName: string, f: ImportFile): string {
  if (!isCsv(f)) return (f.data.projects[0]?.name ?? fileName).slice(0, LIMITS.projectName);
  const col = f.headers.findIndex((h) => h.trim().toLowerCase() === 'project name');
  const fromCol = col >= 0 ? columnSample(f, col) : null;
  return (fromCol ?? fileName.replace(/\.[^.]+$/, '')).trim().slice(0, LIMITS.projectName);
}

function detectedLine(f: ImportFile): string {
  if (!isCsv(f)) {
    const ps = f.data.projects;
    if (ps.length === 1)
      return fmt(S.detected.json, { project: ps[0]?.name ?? '', n: ps[0]?.tasks.length ?? 0 });
    return fmt(S.detected.jsonMany, { n: ps.length });
  }
  return fmt(S.detected[f.kind], { n: fileRowCount(f) });
}

function targetLabel(m: ColumnMapping, t: TargetInfo): string {
  if (m.target === 'field') {
    const def =
      t.kind === 'existing' ? liveFieldDefs(t.fieldDefs).find(([id]) => id === m.fieldId) : null;
    return def?.[1].name ?? S.targets.skip;
  }
  if (m.target === 'new_field' && m.newField)
    return `${m.newField.name} · ${S.fieldTypes[m.newField.type]}`;
  return S.targets[m.target as keyof typeof S.targets] ?? S.targets.skip;
}

function statusLabel(c: StatusChoice | undefined, t: TargetInfo): string {
  if (!c) return '—';
  if ('columnId' in c) {
    const col = t.kind === 'existing' ? t.columns.find((x) => x.id === c.columnId) : null;
    return col?.name ?? '—';
  }
  return fmt(S.newStatusTyped, { type: S.statusTypes[c.category] });
}

function menuTitle(menu: Menu, mappings: readonly ColumnMapping[]): string | undefined {
  if (!menu) return undefined;
  if (menu.kind === 'column' || menu.kind === 'fieldType')
    return mappings.find((m) => m.index === menu.index)?.header;
  if (menu.kind === 'status' || menu.kind === 'statusType') return S.statuses;
  if (menu.kind === 'priority') return S.priorities;
  return S.existingProject;
}

function menuSections(a: {
  menu: Menu;
  csv: CsvFile | null;
  mappings: readonly ColumnMapping[];
  targetInfo: TargetInfo;
  dayFirst: boolean;
  statuses: Record<string, StatusChoice>;
  ownedProjects: readonly { id: string; name: string }[];
  existingId: string | null;
  sValues: readonly { key: string; value: string }[];
  onTarget(index: number, choice: MenuTarget | { kind: 'new_field'; type: FieldType }): void;
  onFieldType(index: number): void;
  onStatus(key: string, choice: StatusChoice): void;
  onStatusType(key: string): void;
  onPriority(key: string, p: Priority | null): void;
  onExisting(id: string): void;
}): { title?: string; actions: SheetAction[] }[] {
  const { menu } = a;
  if (!menu) return [];
  if (menu.kind === 'column' && a.csv) {
    const current = a.mappings.find((m) => m.index === menu.index);
    if (!current) return [];
    return [
      {
        actions: targetMenu(a.csv, current, a.targetInfo).map((t) => {
          const key = 'fieldId' in t ? `field-${t.fieldId}` : t.kind;
          const label =
            t.kind === 'field' && 'name' in t
              ? t.name
              : (S.targets[t.kind as keyof typeof S.targets] ?? t.kind);
          const checked =
            t.kind === 'field' && 'fieldId' in t
              ? current.target === 'field' && current.fieldId === t.fieldId
              : current.target === t.kind;
          return {
            key,
            label,
            checked,
            testID: TestIds.import.targetOption(key),
            onPress: () =>
              t.kind === 'new_field' ? a.onFieldType(menu.index) : a.onTarget(menu.index, t),
          };
        }),
      },
    ];
  }
  if (menu.kind === 'fieldType' && a.csv) {
    const types = newFieldTypes(a.csv, menu.index, a.dayFirst);
    return [
      {
        actions: FIELD_TYPE_KEYS.map((type) => ({
          key: type,
          label: S.fieldTypes[type],
          disabled: !types[type].ok,
          detail: types[type].reason ? S.typeReasons[types[type].reason] : undefined,
          testID: TestIds.import.newFieldType(type),
          onPress: () => a.onTarget(menu.index, { kind: 'new_field', type }),
        })),
      },
    ];
  }
  if (menu.kind === 'status') {
    const current = a.statuses[menu.key];
    const isNew = !!current && 'name' in current;
    const atCap = newStatusNames(a.statuses).length >= MAX_NEW_STATUSES && !isNew;
    const sections: { title?: string; actions: SheetAction[] }[] = [];
    if (a.targetInfo.kind === 'existing') {
      const cols = sortColumns([...a.targetInfo.columns]);
      for (const cat of CATEGORIES) {
        const list = cols.filter((c) => c.category === cat);
        if (list.length)
          sections.push({
            title: S.statusTypes[cat],
            actions: list.map((c) => ({
              key: c.id,
              label: c.name,
              checked: !!current && 'columnId' in current && current.columnId === c.id,
              onPress: () => a.onStatus(menu.key, { columnId: c.id }),
            })),
          });
      }
    }
    sections.push({
      actions: [
        {
          key: 'new',
          label: S.newStatus,
          detail:
            isNew && current && 'category' in current ? S.statusTypes[current.category] : undefined,
          disabled: atCap,
          checked: isNew,
          onPress: () => a.onStatusType(menu.key),
        },
      ],
    });
    return sections;
  }
  if (menu.kind === 'statusType') {
    const value = a.sValues.find((v) => v.key === menu.key)?.value ?? menu.key;
    return [
      {
        actions: CATEGORIES.map((cat) => ({
          key: cat,
          label: S.statusTypes[cat],
          onPress: () => a.onStatus(menu.key, { name: value.trim().slice(0, 24), category: cat }),
        })),
      },
    ];
  }
  if (menu.kind === 'priority')
    return [
      {
        actions: PRIORITY_KEYS.map((p) => ({
          key: p,
          label: S.priorityLevels[p],
          onPress: () => a.onPriority(menu.key, p === 'none' ? null : p),
        })),
      },
    ];
  return [
    {
      actions: a.ownedProjects.map((p) => ({
        key: p.id,
        label: p.name,
        checked: p.id === a.existingId,
        testID: TestIds.import.existingOption(p.id),
        onPress: () => a.onExisting(p.id),
      })),
    },
  ];
}

// ---------------------------------------------------------------- pieces

function ChoiceRow({
  label,
  detail,
  selected,
  onPress,
  testID,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress(): void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="radio"
      accessibilityState={{ checked: selected, selected }}
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      className="min-h-12 flex-row items-center gap-3 border-b border-border bg-card px-4 py-3 active:bg-accent"
    >
      <View
        className={cn(
          'h-5 w-5 items-center justify-center rounded-full border-2',
          selected ? 'border-primary' : 'border-muted-foreground',
        )}
      >
        {selected ? <View className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
      </View>
      <View className="flex-1">
        <Text>{label}</Text>
        {detail ? <Text variant="muted">{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

function ValueRow({
  label,
  target,
  onPress,
  testID,
  targetTestID,
}: {
  label: string;
  target: string;
  onPress(): void;
  testID?: string;
  targetTestID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={`${label}, ${target}`}
      className="min-h-12 flex-row items-center gap-3 border-b border-border bg-card px-4 py-3 active:bg-accent"
    >
      <Text className="flex-1">{label}</Text>
      <View testID={targetTestID} className="flex-row items-center gap-1">
        <Text className="text-primary">{target}</Text>
        <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
      </View>
    </Pressable>
  );
}

function FileStep({
  reading,
  error,
  jiraOpen,
  onToggleJira,
  onChoose,
}: {
  reading: string | null;
  error: { error: ImportFileError; count?: number } | null;
  jiraOpen: boolean;
  onToggleJira(): void;
  onChoose(): void;
}) {
  return (
    <View className="gap-4">
      <View className="items-center gap-3 py-4">
        <View className="h-16 w-16 items-center justify-center rounded-2xl bg-muted">
          <Icon as={FileDown} size={32} className="text-primary" />
        </View>
        <Text variant="title3" className="text-center">
          {S.startTitle}
        </Text>
        <Text variant="muted" className="text-center">
          {S.startBody}
        </Text>
      </View>
      <Button testID={TestIds.import.chooseFile} disabled={!!reading} onPress={onChoose}>
        <Text className="text-primary-foreground">{S.chooseFile}</Text>
      </Button>
      {reading ? (
        <Text
          testID={TestIds.import.reading}
          variant="muted"
          className="text-center"
          accessibilityLiveRegion="polite"
        >
          {fmt(S.reading, { file: reading })}
        </Text>
      ) : null}
      {error ? (
        <Text
          testID={TestIds.import.fileError}
          className="text-destructive"
          accessibilityLiveRegion="polite"
        >
          {fileErrorText(error.error, error.count)}
        </Text>
      ) : null}
      <Pressable
        testID={TestIds.import.jiraHelp}
        onPress={onToggleJira}
        role="button"
        accessibilityState={{ expanded: jiraOpen }}
        accessibilityLabel={S.jiraHelp}
        className="min-h-12 flex-row items-center justify-between rounded-xl bg-card px-4 py-3"
      >
        <Text className="text-primary">{S.jiraHelp}</Text>
        <Icon as={ChevronDown} size={18} className="text-muted-foreground" />
      </Pressable>
      {jiraOpen ? (
        <View className="gap-1 px-2">
          {S.jiraSteps.map((line) => (
            <Text key={line} variant="muted">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function fileErrorText(error: ImportFileError, count?: number): string {
  return fmt(S.fileErrors[error], { n: (count ?? 0).toLocaleString('en-IN') });
}

function NewOptions({
  csv,
  mappings,
  json,
  jsonIndex,
  targetInfo,
}: {
  csv: CsvFile | null;
  mappings: readonly ColumnMapping[];
  json: Extract<ImportFile, { kind: 'karyavali_json' }> | null;
  jsonIndex: number;
  targetInfo: TargetInfo;
}) {
  const lists: { name: string; options: string[] }[] = [];
  if (csv)
    for (const m of mappings)
      if (m.target === 'new_field' && m.newField?.type === 'select') {
        const seen = new Map<string, string>();
        for (const v of columnValues(csv, m.index))
          if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
        lists.push({ name: m.newField.name, options: [...seen.values()].slice(0, 20) });
      }
  if (json) {
    const live = targetInfo.kind === 'existing' ? liveFieldDefs(targetInfo.fieldDefs) : [];
    for (const f of json.data.projects[jsonIndex]?.fields ?? [])
      if (
        f.type === 'select' &&
        !live.some(([, d]) => d.type === 'select' && d.name.toLowerCase() === f.name.toLowerCase())
      )
        lists.push({ name: f.name, options: f.options.map((o) => o.name) });
  }
  if (!lists.length) return null;
  return (
    <ListSection header={S.options}>
      {lists.map((l) => (
        <View key={l.name} className="gap-0.5 border-b border-border bg-card px-4 py-3">
          <Text className="font-semibold">{l.name}</Text>
          <Text variant="muted">{l.options.join(', ')}</Text>
        </View>
      ))}
    </ListSection>
  );
}

function ReviewStep({
  payload,
  targetInfo,
  targetName,
  online,
  starting,
  startError,
  onStart,
}: {
  payload: ImportPayload;
  targetInfo: TargetInfo;
  targetName: string;
  online: boolean;
  starting: boolean;
  startError: boolean;
  onStart(): void;
}) {
  const sum = importSummary(payload);
  const lines = [
    sum.newStatuses ? fmt(S.newStatuses, { n: sum.newStatuses }) : null,
    sum.newTags ? fmt(S.newTags, { n: sum.newTags }) : null,
    sum.newFields ? fmt(S.newFields, { n: sum.newFields }) : null,
    sum.relations ? fmt(S.relations, { n: sum.relations }) : null,
    sum.peopleAssigned ? fmt(S.peopleAssigned, { n: sum.peopleAssigned }) : null,
  ].filter((x): x is string => !!x);
  const statusName = (ref: string) => {
    const s = payload.statuses.find((x) => x.ref === ref);
    if (!s) return '';
    if (s.name) return s.name;
    return targetInfo.kind === 'existing'
      ? (targetInfo.columns.find((c) => c.id === s.columnId)?.name ?? '')
      : '';
  };
  const shown = payload.problems.slice(0, 100);
  const total = payload.tasks.length;
  return (
    <View className="gap-4">
      <View testID={TestIds.import.summary} accessible className="gap-1 rounded-xl bg-card p-4">
        <Text variant="headline">{fmt(S.summaryTasks, { n: sum.tasks, m: sum.subtasks })}</Text>
        <Text>
          {targetInfo.kind === 'existing'
            ? fmt(S.intoProject, { project: targetName })
            : fmt(S.intoNew, { name: targetName })}
        </Text>
        {lines.map((l) => (
          <Text key={l} variant="muted">
            {l}
          </Text>
        ))}
      </View>
      <ListSection header={S.firstTasks}>
        {payload.tasks.slice(0, 5).map((t, i) => (
          <View
            key={t.row}
            testID={TestIds.import.previewRow(i)}
            className="gap-0.5 border-b border-border bg-card px-4 py-3"
          >
            <Text numberOfLines={2} className="shrink">
              {t.title}
            </Text>
            <Text variant="muted">
              {[
                statusName(t.statusRef),
                t.priority ? S.priorityLevels[t.priority] : null,
                t.dueDate,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        ))}
      </ListSection>
      {shown.length ? (
        <View testID={TestIds.import.problems} className="gap-2" role="list">
          <Text variant="section" role="heading" className="px-4">
            {fmt(S.problems, { n: payload.problems.length })}
          </Text>
          {shown.map((p, i) => (
            <View key={i} testID={TestIds.import.problem(i)} className="flex-row gap-2 px-2">
              <Icon as={AlertTriangle} size={16} className="mt-0.5 text-destructive" />
              <Text className="flex-1">{problemText(p)}</Text>
            </View>
          ))}
          {payload.problems.length > shown.length ? (
            <Text variant="muted" className="px-2">
              {fmt(S.andMore, { n: payload.problems.length - shown.length })}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Text variant="footnote" className="text-muted-foreground">
        {S.reviewFootnote}
      </Text>
      {startError ? <Text className="text-destructive">{S.startFailed}</Text> : null}
      <Button
        testID={TestIds.import.start}
        disabled={!online || starting || total === 0}
        onPress={onStart}
      >
        <Text className="text-primary-foreground">{fmt(S.importN, { n: total })}</Text>
      </Button>
      {!online ? (
        <Text
          testID={TestIds.import.offline}
          variant="footnote"
          className="text-center text-muted-foreground"
        >
          {S.offline}
        </Text>
      ) : null}
    </View>
  );
}

function ImportingStep({
  importId,
  onClose,
  onOpen,
}: {
  importId: string | null;
  onClose(): void;
  onOpen(projectId: string): void;
}) {
  const { data: job } = useImportJob(importId);
  const announced = React.useRef(-1);
  const pct = job && job.total ? Math.floor((job.written / job.total) * 100) : 0;
  React.useEffect(() => {
    if (!job) return;
    const bucket = job.state === 'done' ? 100 : Math.floor(pct / 25) * 25;
    if (bucket > announced.current && bucket > 0) {
      announced.current = bucket;
      if (job.state === 'done') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        AccessibilityInfo.announceForAccessibility(fmt(S.doneTitle, { n: job.written }));
      } else AccessibilityInfo.announceForAccessibility(fmt(S.percent, { n: bucket }));
    }
  }, [job, pct]);
  if (!job) return <ProgressBar testID={TestIds.import.progress} value={0} />;
  return <ImportingBody job={job} pct={pct} onClose={onClose} onOpen={onOpen} />;
}

function ImportingBody({
  job,
  pct,
  onClose,
  onOpen,
}: {
  job: ImportJobDoc;
  pct: number;
  onClose(): void;
  onOpen(projectId: string): void;
}) {
  if (job.state === 'done')
    return (
      <View testID={TestIds.import.done} className="items-center gap-3 py-6">
        <View className="h-16 w-16 items-center justify-center rounded-2xl bg-muted">
          <Icon as={CircleCheck} size={32} className="text-primary" />
        </View>
        <Text variant="title3" role="heading">
          {fmt(S.doneTitle, { n: job.written })}
        </Text>
        <Text variant="muted">{fmt(S.doneBody, { project: job.projectName })}</Text>
        {job.skipped ? <Text variant="muted">{fmt(S.skippedRows, { n: job.skipped })}</Text> : null}
        <Button
          testID={TestIds.import.openProject}
          className="w-full"
          onPress={() => onOpen(job.projectId)}
        >
          <Text className="text-primary-foreground">{S.openProject}</Text>
        </Button>
        <Button variant="ghost" className="w-full" onPress={onClose}>
          <Text>{S.done}</Text>
        </Button>
      </View>
    );
  if (job.state === 'stopped')
    return (
      <View testID={TestIds.import.stopped} className="items-center gap-3 py-6">
        <Icon as={AlertTriangle} size={32} className="text-destructive" />
        <Text variant="title3" role="heading">
          {S.stoppedTitle}
        </Text>
        <Text variant="muted">{fmt(S.stoppedBody, { n: job.written, m: job.total })}</Text>
        <Button
          testID={TestIds.import.retry}
          className="w-full"
          onPress={() => retryImport(job.id)}
        >
          <Text className="text-primary-foreground">{S.retry}</Text>
        </Button>
        <Button variant="ghost" className="w-full" onPress={onClose}>
          <Text>{S.done}</Text>
        </Button>
      </View>
    );
  return (
    <View className="gap-3 py-6">
      <ProgressBar testID={TestIds.import.progress} value={pct / 100} />
      <Text>{fmt(S.importing, { n: job.written, m: job.total })}</Text>
      <Text variant="muted">{S.canClose}</Text>
    </View>
  );
}

function PersonPicker({
  open,
  onClose,
  memberIds,
  contactIds,
  nameOf,
  selected,
  onPick,
}: {
  open: boolean;
  onClose(): void;
  memberIds: readonly string[];
  contactIds: readonly string[];
  nameOf(id: string): string;
  selected: string | null;
  onPick(personId: string | null): void;
}) {
  const others = contactIds.filter((id) => !memberIds.includes(id));
  const byName = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b));
  const row = (id: string | null, label: string) => (
    <Pressable
      key={id ?? 'none'}
      onPress={() => onPick(id)}
      role="radio"
      accessibilityState={{ checked: selected === id }}
      accessibilityLabel={label}
      className="min-h-12 flex-row items-center px-5 py-3 active:bg-accent"
    >
      <Text className={cn('flex-1', !id && 'text-muted-foreground')}>{label}</Text>
      {selected === id ? <Icon as={CircleCheck} size={20} className="text-primary" /> : null}
    </Pressable>
  );
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={S.choosePerson}
      snapPoints={['70%']}
    >
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Text variant="headline" role="heading" className="px-5 pb-2 pt-1">
          {S.choosePerson}
        </Text>
        {row(null, S.unassigned)}
        {memberIds.length ? (
          <Text variant="section" role="heading" className="px-5 pb-1 pt-3">
            {S.inThisProject}
          </Text>
        ) : null}
        {[...memberIds].sort(byName).map((id) => row(id, nameOf(id)))}
        {others.length ? (
          <Text variant="section" role="heading" className="px-5 pb-1 pt-3">
            {S.onKaryavali}
          </Text>
        ) : null}
        {[...others].sort(byName).map((id) => row(id, nameOf(id)))}
      </ScrollView>
    </ControlledSheet>
  );
}
