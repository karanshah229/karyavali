import { File as FileIcon } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, ScrollView, View } from 'react-native';

import {
  EXPORT_LIMITS,
  exportFileName,
  type ExportFormat,
  type TaskSource,
} from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { usePublicPeople } from '@/data/people';
import { useAllProjects } from '@/data/queries';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, plural } from '@/i18n';
import { section } from '@/i18n/section';
import { useInProgress } from '@/lib/in-progress';
import { useAuthStore } from '@/stores/auth';

import { SwitchRow } from './bits';
import {
  callExportData,
  clearExportCache,
  downloadExport,
  ExportError,
  rewriteText,
  saveExportToDevice,
  shareExport,
  type ExportFile,
} from '../data/export';
import {
  formatSize,
  localDateKey,
  profileToLocalNames,
  rewriteCsvNames,
  rewriteJsonNames,
  type ExportErrorKind,
} from '../domain/export';
import { IES } from '../strings';

const S = section(() => IES.p12);
const EMPTY: string[] = [];

type Phase =
  | { kind: 'form' }
  | { kind: 'preparing'; slow: boolean }
  | { kind: 'ready'; file: ExportFile; fileName: string; size: number }
  | { kind: 'error'; error: ExportErrorKind };

/** The ticked tasks to export (KD-64). */
export type ExportTasks = {
  tasks: readonly TaskSource[];
  /** Everyone the file can name. */
  personIds: readonly string[];
  /** Which ticked tasks are left out, and why. */
  notes: readonly string[];
};

export type ExportContentProps = {
  scope: 'project' | 'all' | 'tasks';
  /** Scope `tasks`. */
  selected?: ExportTasks;
  /** Preselected project (scope `project`). */
  projectId?: string | null;
  /** From J5: the project can't be changed (no ▾). */
  fixedProject?: boolean;
  /** The file is ready. */
  onReady?: () => void;
  /** Header "Cancel" (sheet) — omit when the screen header has its own back button. */
  onCancel?: () => void;
};

/**
 * P12 Export content (ux-spec 12B.13), shared by the J5 sheet, the selection bar and the P11 push. Never closes
 * itself; the file stays in the cache until this unmounts.
 */
export function ExportContent({
  scope,
  selected,
  projectId,
  fixedProject,
  onReady,
  onCancel,
}: ExportContentProps) {
  const pid = useAuthStore((s) => s.pid);
  const online = useIsOnline();
  const { data: projects } = useAllProjects();
  const [selectedId, setSelectedId] = React.useState<string | null>(projectId ?? null);
  const [format, setFormat] = React.useState<ExportFormat>('csv');
  const [includeArchived, setIncludeArchived] = React.useState(true);
  const [includeActivity, setIncludeActivity] = React.useState(true);
  const [phase, setPhase] = React.useState<Phase>({ kind: 'form' });
  useInProgress(phase.kind === 'preparing');
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const last = React.useRef<{ exportId: string; atMs: number } | null>(null);
  const run = React.useRef(0);

  const project = projects.find((p) => p.id === selectedId) ?? null;
  // Rules are never in a file of selected tasks.
  const isOwner = scope === 'all' || (!!project && project.ownerId === pid);

  // Names as they appear on this phone (L2), for every person the file can name.
  const personIds = React.useMemo(() => {
    const list = selected
      ? selected.personIds
      : scope === 'all'
        ? projects.flatMap((p) => p.memberIds)
        : (project?.memberIds ?? EMPTY);
    return [...new Set(list)];
  }, [scope, selected, projects, project]);
  const publicPeople = usePublicPeople(personIds);
  const directory = usePersonDirectory(personIds);

  React.useEffect(() => () => clearExportCache(), []);

  const canExport = online && (selected ? selected.tasks.length > 0 : scope === 'all' || !!project);

  const start = async () => {
    if (!canExport) return;
    const myRun = ++run.current;
    setSaved(false);
    setPhase({ kind: 'preparing', slow: false });
    AccessibilityInfo.announceForAccessibility(S.preparing);
    const slowTimer = setTimeout(() => {
      if (run.current === myRun)
        setPhase((p) => (p.kind === 'preparing' ? { ...p, slow: true } : p));
    }, 10_000);
    const reuse =
      last.current && Date.now() - last.current.atMs < EXPORT_LIMITS.urlMinutes * 60_000
        ? last.current.exportId
        : null;
    try {
      const result = await callExportData({
        scope,
        projectId: scope === 'project' ? (project?.id ?? null) : null,
        ...(selected ? { tasks: [...selected.tasks] } : {}),
        format,
        includeArchived,
        includeActivity: format === 'json' && includeActivity,
        retryExportId: reuse,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (run.current !== myRun) return;
      last.current = { exportId: result.exportId, atMs: Date.now() };
      const file = await downloadExport(result);
      const nameOf = (id: string) => (publicPeople[id] ? directory.get(id).name : null);
      if (result.fileName.endsWith('.csv')) {
        const map = profileToLocalNames(
          personIds.map((id) => ({
            profileName: publicPeople[id]?.displayName ?? null,
            localName: directory.get(id).name,
          })),
        );
        await rewriteText(file, (t) => rewriteCsvNames(t, map));
      } else if (result.fileName.endsWith('.json')) {
        await rewriteText(file, (t) => rewriteJsonNames(t, nameOf));
      }
      if (run.current !== myRun) return;
      const size = file.size ?? result.size;
      setPhase({ kind: 'ready', file, fileName: result.fileName, size });
      onReady?.();
      const s = formatSize(size);
      AccessibilityInfo.announceForAccessibility(
        fmt(S.fileReady, {
          file: result.fileName,
          size: s.mb !== null ? fmt(S.mb, { n: s.mb }) : fmt(S.kilobytes, { n: s.kb }),
        }),
      );
    } catch (error) {
      if (run.current !== myRun) return;
      const kind = error instanceof ExportError ? error.kind : 'failed';
      if (kind === 'expired') last.current = null;
      setPhase({ kind: 'error', error: kind });
    } finally {
      clearTimeout(slowTimer);
    }
  };

  const projectLabel =
    scope === 'all'
      ? `${S.everything} · ${fmt(S.projects, { n: projects.length })}`
      : project
        ? project.archived
          ? `${project.name} · ${S.archived}`
          : project.name
        : S.chooseProject;

  const previewName =
    phase.kind === 'ready'
      ? phase.fileName
      : exportFileName(
          scope === 'project' ? 'project' : 'all',
          format,
          localDateKey(),
          project?.key,
        );

  return (
    <View testID={TestIds.export.sheet} className={onCancel ? undefined : 'flex-1'}>
      {onCancel ? (
        <SheetHeader
          title={S.title}
          onClose={onCancel}
          closeLabel={S.cancel}
          closeTestID={TestIds.export.cancel}
        />
      ) : null}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        {phase.kind === 'form' || phase.kind === 'error' ? (
          <>
            <ListSection>
              <ListRow
                testID={TestIds.export.project}
                title={selected ? S.tasks : S.project}
                value={
                  selected
                    ? plural(selected.tasks.length, { one: S.oneTask, other: S.nTasks })
                    : projectLabel
                }
                onPress={
                  scope === 'project' && !fixedProject ? () => setPickerOpen(true) : undefined
                }
                navigates={scope === 'project' && !fixedProject}
              />
            </ListSection>
            {selected && selected.notes.length > 0 ? (
              <Text
                testID={TestIds.export.note}
                variant="footnote"
                className="px-gutter text-foreground"
              >
                {selected.notes.join('\n')}
              </Text>
            ) : null}
            <View className="gap-2">
              <Text variant="section" role="heading" className="px-gutter">
                {S.format}
              </Text>
              <SegmentedControl
                accessibilityLabel={S.format}
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'csv', label: S.csv, testID: TestIds.export.format('csv') },
                  { value: 'json', label: S.json, testID: TestIds.export.format('json') },
                ]}
              />
              <Text variant="footnote" className="px-gutter text-muted-foreground">
                {format === 'csv' ? S.csvHelp : S.jsonHelp}
              </Text>
            </View>
            <ListSection
              footer={isOwner && format === 'json' ? `${S.footnote} ${S.rules}` : S.footnote}
            >
              {selected ? null : (
                <SwitchRow
                  testID={TestIds.export.includeArchived}
                  label={S.includeArchived}
                  value={includeArchived}
                  onChange={setIncludeArchived}
                />
              )}
              {format === 'json' ? (
                <SwitchRow
                  testID={TestIds.export.includeActivity}
                  label={S.includeActivity}
                  value={includeActivity}
                  onChange={setIncludeActivity}
                />
              ) : null}
            </ListSection>
            {phase.kind === 'error' ? (
              <View className="gap-2" accessibilityLiveRegion="polite">
                <Text
                  testID={
                    phase.error === 'daily_limit' ? TestIds.export.limit : TestIds.export.error
                  }
                  className="text-destructive"
                >
                  {phase.error === 'daily_limit'
                    ? S.limit
                    : phase.error === 'no_access'
                      ? S.noAccess
                      : S.failed}
                </Text>
              </View>
            ) : null}
            {phase.kind === 'error' && phase.error !== 'daily_limit' ? (
              <Button
                testID={TestIds.export.retry}
                disabled={!canExport}
                onPress={() => void start()}
              >
                <Text className="text-primary-foreground">{S.retry}</Text>
              </Button>
            ) : (
              <Button
                testID={TestIds.export.start}
                disabled={!canExport || (phase.kind === 'error' && phase.error === 'daily_limit')}
                onPress={() => void start()}
                className={!canExport ? 'opacity-50' : undefined}
                accessibilityState={{ disabled: !canExport }}
              >
                <Text className="text-primary-foreground">{S.export}</Text>
              </Button>
            )}
            {!online ? (
              <Text
                testID={TestIds.export.offline}
                variant="footnote"
                className="text-center text-muted-foreground"
              >
                {S.offline}
              </Text>
            ) : null}
          </>
        ) : null}

        {phase.kind === 'preparing' ? (
          <View
            testID={TestIds.export.preparing}
            className="items-center gap-3 py-8"
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator />
            <Text>{S.preparing}</Text>
            {phase.slow ? <Text variant="muted">{S.big}</Text> : null}
          </View>
        ) : null}

        {phase.kind === 'ready' ? (
          <View className="gap-3">
            <View
              testID={TestIds.export.file}
              accessible
              accessibilityLabel={fmt(S.fileReady, {
                file: phase.fileName,
                size: formatSize(phase.size).text,
              })}
              className="flex-row items-center gap-3 rounded-group bg-card p-4"
            >
              <Icon as={FileIcon} size="lg" className="text-primary" />
              <View className="flex-1 gap-0.5">
                <Text className="font-semibold">{previewName}</Text>
                <Text variant="muted">{formatSize(phase.size).text}</Text>
              </View>
            </View>
            <Button
              testID={TestIds.export.share}
              onPress={() => void shareExport(phase.file, phase.fileName)}
            >
              <Text className="text-primary-foreground">{S.share}</Text>
            </Button>
            {Platform.OS === 'android' ? (
              <Button
                variant="outline"
                testID={TestIds.export.saveToDevice}
                onPress={() =>
                  void saveExportToDevice(phase.file, phase.fileName).then((ok) => {
                    if (ok) {
                      setSaved(true);
                      AccessibilityInfo.announceForAccessibility(S.saved);
                    }
                  })
                }
              >
                <Text>{saved ? S.saved : S.saveToDevice}</Text>
              </Button>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <ActionSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={S.project}
        actions={projects.map((p) => ({
          key: p.id,
          label: p.name,
          detail: p.archived ? S.archived : undefined,
          checked: p.id === selectedId,
          testID: TestIds.export.projectOption(p.id),
          onPress: () => setSelectedId(p.id),
        }))}
      />
    </View>
  );
}
