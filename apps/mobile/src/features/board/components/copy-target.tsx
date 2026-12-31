import { ChevronDown, ChevronUp } from 'lucide-react-native';
import * as React from 'react';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { useProjectRole, useProjects, type ProjectDoc } from '@/data';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { useDefaultProject } from '@/features/tasks/stores/default-project';

import { defaultCopyTarget } from '../domain/m3-flows';
import { LS } from '../m3-strings';

/**
 * Where a copy goes before anything is picked: `homeId`, the tasks' own project when tasks can be
 * added there, else the Default project (KD-101); null while that isn't known.
 */
export function useCopyTargetId(
  homeId: string | null,
  projects: readonly ProjectDoc[],
): string | null {
  const start = useDefaultProject();
  if (homeId) return homeId;
  if (start.loading) return null;
  return defaultCopyTarget(
    '',
    projects.filter((p) => p.personal || p.id === start.id),
    start.id,
  );
}

/** The "Project" group of Make a copy (T16): the target, and under it the ones to choose from. */
export function CopyTarget({
  target,
  onPick,
}: {
  target: ProjectDoc | null;
  onPick(projectId: string): void;
}) {
  const projects = useProjects().data;
  const [picking, setPicking] = React.useState(false);
  // The choices continue the Project row's group, under inset hairlines (O1, O2).
  return (
    <ListSection>
      <ListRow
        testID={TestIds.copy.project}
        title={LS.copy.project}
        value={target?.name ?? ''}
        onPress={() => setPicking((v) => !v)}
        expanded={picking}
        accessibilityLabel={`${LS.copy.project}, ${target?.name ?? ''}`}
        trailing={
          <Icon
            as={picking ? ChevronUp : ChevronDown}
            size="md"
            className="text-muted-foreground"
          />
        }
      />
      {picking
        ? projects.map((p) => (
            <CopyProjectOption
              key={p.id}
              project={p}
              selected={p.id === target?.id}
              onPick={() => {
                onPick(p.id);
                setPicking(false);
              }}
            />
          ))
        : null}
    </ListSection>
  );
}

/** One project in the "Project" menu: only where you are Owner or Member (unarchived). */
function CopyProjectOption({
  project,
  selected,
  onPick,
}: {
  project: ProjectDoc;
  selected: boolean;
  onPick(): void;
}) {
  const { permissions } = useProjectRole(project);
  if (project.archived || !permissions.editTasks) return null;
  return (
    <ListRow
      testID={TestIds.copy.projectOption(project.id)}
      title={project.name}
      avatar={
        <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} size={24} />
      }
      selected={selected}
      onPress={onPick}
    />
  );
}
