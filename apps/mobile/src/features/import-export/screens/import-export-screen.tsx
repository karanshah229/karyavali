import { Stack } from 'expo-router';
import { FileDown, FileUp, FolderDown } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { IMPORT_LIMITS } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { TestIds } from '@/constants/test-ids';
import { projectHref } from '@/features/board/navigation';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';
import { section } from '@/i18n/section';

import { ProgressBar } from '../components/bits';
import { useMyImports, type ImportJobDoc } from '../data/imports';
import { exportHref, importHref } from '../navigation';
import { IES } from '../strings';

const S = section(() => IES.p11);
const DAY_MS = 86_400_000;

/** The P11 status row's job: running, or done / stopped in the last 7 days. */
export function statusJob(jobs: readonly ImportJobDoc[], nowMs: number): ImportJobDoc | null {
  const job = jobs[0];
  if (!job) return null;
  if (job.state === 'queued' || job.state === 'running') return job;
  const at = job.updatedAtMs ?? job.createdAtMs ?? nowMs;
  return nowMs - at <= IMPORT_LIMITS.statusRowDays * DAY_MS ? job : null;
}

/** P11 Import and export (ux-spec 12B.12). No loading state: nothing to fetch first. */
export function ImportExportScreen() {
  const router = useRouter();
  const { data: jobs } = useMyImports();
  const [now] = React.useState(() => Date.now());
  const job = statusJob(jobs, now);
  const running = !!job && (job.state === 'queued' || job.state === 'running');

  return (
    <View testID={TestIds.importExport.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: S.title }} />
      <ScrollView contentContainerClassName="gap-groups p-gutter pb-12">
        <ListSection header={S.import} footer={S.importFootnote}>
          <ListRow
            testID={TestIds.importExport.import}
            icon={FileDown}
            title={S.importRow}
            navigates
            onPress={() => router.push(running && job ? importHref(job.id) : importHref())}
          />
          {job ? <StatusRow job={job} /> : null}
        </ListSection>

        <ListSection header={S.export} footer={S.exportFootnote}>
          <ListRow
            testID={TestIds.importExport.exportProject}
            icon={FileUp}
            title={S.exportProject}
            navigates
            onPress={() => router.push(exportHref('project'))}
          />
          <ListRow
            testID={TestIds.importExport.exportAll}
            icon={FolderDown}
            title={S.exportAll}
            navigates
            onPress={() => router.push(exportHref('all'))}
          />
        </ListSection>
      </ScrollView>
    </View>
  );
}

function StatusRow({ job }: { job: ImportJobDoc }) {
  const router = useRouter();
  const pct = job.total > 0 ? Math.round((job.written / job.total) * 100) : 0;
  let title: string;
  let sub: string | null = null;
  let onPress: () => void;
  if (job.state === 'queued' || job.state === 'running') {
    title = fmt(S.running, { project: job.projectName, n: pct });
    onPress = () => router.push(importHref(job.id));
  } else if (job.state === 'done') {
    title = fmt(S.done, { n: job.written, project: job.projectName });
    if (job.problems.length) sub = fmt(S.problems, { n: job.problems.length });
    onPress = () => router.navigate(projectHref(job.projectId));
  } else {
    title = fmt(S.stopped, { n: job.written, m: job.total });
    onPress = () => router.push(importHref(job.id));
  }
  return (
    <ListRow
      testID={TestIds.importExport.importStatus}
      title={title}
      subtitle={sub}
      onPress={onPress}
      detail={
        job.state === 'queued' || job.state === 'running' ? (
          <View className="pt-1.5">
            <ProgressBar value={job.total ? job.written / job.total : 0} />
          </View>
        ) : null
      }
    />
  );
}
