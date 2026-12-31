import { FolderInput } from 'lucide-react-native';
import * as React from 'react';

import { personalProjectId } from '@karyavali/shared';

import { ListRow } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
import { TestIds } from '@/constants/test-ids';
import { useAllProjects } from '@/data';
import { saveDefaultProject, usePrefs } from '@/features/notifications/data/prefs';
import { useProjectChoices } from '@/features/tasks/hooks/use-project-choices';
import { useDefaultProject } from '@/features/tasks/stores/default-project';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

/**
 * KD-101, P1 "Default project": where a new task outside a project starts. The row names the project
 * tasks go to now, so Personal while the chosen one can't take any; the menu is New task's own.
 */
export function useDefaultProjectSetting() {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const personalId = personalProjectId(pid);
  const { prefs, loading: prefsLoading } = usePrefs();
  const projects = useAllProjects().data;
  const { id, loading } = useDefaultProject();
  const [open, setOpen] = React.useState(false);
  const currentId = loading ? '' : (id ?? personalId);
  const choices = useProjectChoices(currentId, open);

  const choose = (projectId: string) => {
    // Personal is saved as "nothing chosen". Picking it also forgets a project that can't take
    // tasks now, which would come back with them.
    const next = projectId === personalId ? null : projectId;
    if (prefsLoading || next !== (prefs.defaultProject ?? null)) saveDefaultProject(next);
  };

  return {
    row: (
      <ListRow
        key="default-project"
        testID={TestIds.profile.defaultProjectRow}
        icon={FolderInput}
        title={S.profile.defaultProject}
        value={projects.find((p) => p.id === currentId)?.name ?? null}
        onPress={() => setOpen(true)}
      />
    ),
    elements: (
      <>
        {choices.probes}
        <ActionSheet
          open={open}
          onClose={() => setOpen(false)}
          title={S.profile.defaultProject}
          message={[S.profile.defaultProjectHelp, choices.note].filter(Boolean).join(' ')}
          testID={TestIds.profile.defaultProjectSheet}
          actions={choices.projects.map((p) => ({
            key: p.id,
            label: p.name,
            checked: p.id === currentId,
            testID: TestIds.profile.defaultProjectOption(p.id),
            onPress: () => choose(p.id),
          }))}
        />
      </>
    ),
  };
}
