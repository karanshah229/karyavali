import { useRouter } from 'expo-router';
import {
  Archive,
  ChevronRight,
  Folder,
  LogOut,
  Pin,
  PinOff,
  Settings,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, SectionList, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { TabSubtitle } from '@/components/navigation/tab-subtitle';
import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Fab } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  leaveProject,
  millis,
  pinProject,
  sortProjectsForList,
  unpinProject,
  useAllProjects,
  usePinLookup,
  useSearchCorpus,
  type ProjectDoc,
} from '@/data';
import {
  ARCHIVED_PROJECTS_HREF,
  NEW_PROJECT_HREF,
  projectHref,
  projectSubHref,
} from '@/features/board/navigation';
import { Facepile, membersHref } from '@/features/members';
import { MS } from '@/features/members/strings';
import { fmt, S } from '@/i18n';
import { relativeTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { ProjectIcon } from '../components/project-icon';
import { PS } from '../strings';

/** Right after sign-up the Personal project is being created by a Function: wait this long. */
const PERSONAL_WAIT_MS = 15_000;
const STILL_LOADING_MS = 10_000;

function useElapsed(limits: number[]): number {
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    const start = Date.now();
    const timers = limits.map((ms) => setTimeout(() => setElapsed(Date.now() - start), ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return elapsed;
}

type Section = { key: 'pinned' | 'projects'; title: string; data: ProjectDoc[] };

/**
 * J1 Projects: Pinned (your pin order), then Projects (Personal first, then most recent activity),
 * then "Archived projects" with a count. Rows open the project; long-press opens Pin / Project
 * settings / Archive. The floating "+" opens New project.
 */
export function ProjectsScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const all = useAllProjects();
  const { pins, projects: pinnedIds } = usePinLookup();
  const { tasks } = useSearchCorpus();
  const elapsed = useElapsed([STILL_LOADING_MS, PERSONAL_WAIT_MS]);
  const [now] = React.useState(() => Date.now());
  const [menuFor, setMenuFor] = React.useState<ProjectDoc | null>(null);
  const [archiveFor, setArchiveFor] = React.useState<ProjectDoc | null>(null);
  const [leaveFor, setLeaveFor] = React.useState<ProjectDoc | null>(null);

  const open = React.useMemo(() => sortProjectsForList(all.data), [all.data]);
  const archivedCount = all.data.filter((p) => p.archived).length;
  const openCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (t.archived || t.statusCategory === 'done' || t.parentId) continue;
      counts.set(t.projectId, (counts.get(t.projectId) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);

  const sections: Section[] = React.useMemo(() => {
    const pinnedOrder = pins.filter((p) => p.kind === 'project').map((p) => p.projectId);
    const pinned = pinnedOrder
      .map((id) => open.find((p) => p.id === id))
      .filter((p): p is ProjectDoc => !!p);
    const rest = open.filter((p) => !pinnedIds.has(p.id));
    const list: Section[] = [];
    if (pinned.length > 0) list.push({ key: 'pinned', title: PS.list.pinned, data: pinned });
    if (rest.length > 0) {
      list.push({
        key: 'projects',
        title: pinned.length > 0 ? PS.list.projects : '',
        data: rest,
      });
    }
    return list;
  }, [open, pins, pinnedIds]);

  const waiting = all.loading || (all.data.length === 0 && elapsed < PERSONAL_WAIT_MS);

  const menuActions: SheetAction[] = menuFor
    ? [
        {
          key: 'pin',
          label: pinnedIds.has(menuFor.id) ? PS.list.unpin : PS.list.pin,
          icon: pinnedIds.has(menuFor.id) ? PinOff : Pin,
          testID: TestIds.projectsList.menuPin,
          onPress: () =>
            pinnedIds.has(menuFor.id) ? unpinProject(menuFor.id) : pinProject(menuFor.id, pins),
        },
        {
          key: 'settings',
          label: PS.list.settings,
          icon: Settings,
          testID: TestIds.projectsList.menuSettings,
          onPress: () => router.push(projectSubHref(menuFor.id, 'settings')),
        },
        // M2a (12.15): Members on shared projects, Leave for non-owners.
        ...(!menuFor.personal
          ? [
              {
                key: 'members',
                label: MS.menu.members,
                icon: UsersRound,
                testID: TestIds.memberEntry.projectsMenuMembers,
                onPress: () => router.push(membersHref(menuFor.id)),
              },
            ]
          : []),
        ...(!menuFor.personal && menuFor.ownerId !== pid
          ? [
              {
                key: 'leave',
                label: MS.menu.leave,
                icon: LogOut,
                destructive: true,
                testID: TestIds.memberEntry.projectsMenuLeave,
                onPress: () => setLeaveFor(menuFor),
              },
            ]
          : []),
        ...(menuFor.ownerId === pid
          ? [
              {
                key: 'archive',
                label: PS.list.archive,
                icon: Archive,
                destructive: true,
                testID: TestIds.projectsList.menuArchive,
                onPress: () => setArchiveFor(menuFor),
              },
            ]
          : []),
      ]
    : [];

  const footer = (
    <View className="gap-3 pb-28 pt-2">
      {open.length === 1 && open[0]?.personal ? (
        <Text testID={TestIds.projectsList.hint} variant="muted" className="mx-6">
          {PS.list.hint}
        </Text>
      ) : null}
      {archivedCount > 0 ? (
        <Pressable
          testID={TestIds.projectsList.archivedRow}
          onPress={() => router.push(ARCHIVED_PROJECTS_HREF)}
          role="button"
          accessibilityLabel={`${PS.list.archivedRow}, ${archivedCount}`}
          className="mx-4 min-h-12 flex-row items-center gap-3 rounded-xl bg-card px-4 py-3 active:bg-accent"
        >
          <Icon as={Archive} size={20} className="text-muted-foreground" />
          <Text className="flex-1">{PS.list.archivedRow}</Text>
          <Text variant="muted">{archivedCount}</Text>
          {Platform.OS === 'ios' ? (
            <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View testID={TestIds.projects.screen} className="flex-1 bg-background">
      {waiting ? (
        <View>
          <TabSubtitle />
          <View
            testID={TestIds.projects.skeleton}
            className="mx-4 mt-2 overflow-hidden rounded-xl"
            accessible
            accessibilityLabel={S.projects.loading}
          >
            {[0, 1, 2].map((i) => (
              <View key={i} className="min-h-16 flex-row items-center gap-3 bg-card px-4 py-3">
                <Skeleton className="size-10 rounded-lg" />
                <View className="flex-1 gap-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </View>
              </View>
            ))}
          </View>
          {elapsed >= STILL_LOADING_MS ? (
            <Text
              testID={TestIds.projects.stillLoading}
              variant="muted"
              className="mt-3 text-center"
              accessibilityLiveRegion="polite"
            >
              {S.common.stillLoading}
            </Text>
          ) : null}
        </View>
      ) : open.length === 0 ? (
        <>
          <TabSubtitle />
          <EmptyState
            icon={Folder}
            title={PS.list.emptyTitle}
            body={PS.list.emptyBody}
            titleTestID={TestIds.projects.emptyTitle}
            action={{
              label: PS.list.newProject,
              testID: TestIds.projectsList.emptyNewProject,
              onPress: () => router.push(NEW_PROJECT_HREF),
            }}
          />
          {footer}
        </>
      ) : (
        <SectionList
          testID={TestIds.projects.list}
          sections={sections}
          keyExtractor={(p) => p.id}
          ListHeaderComponent={<TabSubtitle />}
          ListFooterComponent={footer}
          contentInsetAdjustmentBehavior="automatic"
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text
                testID={
                  section.key === 'pinned'
                    ? TestIds.projectsList.pinnedSection
                    : TestIds.projectsList.projectsSection
                }
                variant="section"
                role="heading"
                className="px-8 pb-2 pt-4"
              >
                {section.title}
              </Text>
            ) : (
              <View className="h-2" />
            )
          }
          renderItem={({ item, index, section }) => (
            <ProjectRow
              project={item}
              first={index === 0}
              last={index === section.data.length - 1}
              pinned={pinnedIds.has(item.id)}
              openCount={openCounts.get(item.id) ?? 0}
              now={now}
              onPress={() => router.push(projectHref(item.id))}
              onLongPress={() => setMenuFor(item)}
            />
          )}
        />
      )}
      <Fab
        accessibilityLabel={PS.list.newProject}
        testID={TestIds.projectsList.newProject}
        onPress={() => router.push(NEW_PROJECT_HREF)}
      />
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={menuActions}
      />
      <ConfirmDialog
        open={archiveFor !== null}
        onClose={() => setArchiveFor(null)}
        title={fmt(PS.settings.archiveTitle, { project: archiveFor?.name ?? '' })}
        description={PS.settings.archiveBody}
        confirmLabel={PS.settings.archiveConfirm}
        destructive
        onConfirm={() => archiveFor && archiveProject(archiveFor.id)}
      />
      <ConfirmDialog
        open={leaveFor !== null}
        onClose={() => setLeaveFor(null)}
        title={fmt(MS.leave.title, { project: leaveFor?.name ?? '' })}
        description={MS.leave.body}
        confirmLabel={MS.leave.confirm}
        destructive
        confirmTestID={TestIds.members.leaveConfirm}
        onConfirm={() => leaveFor && leaveProject(leaveFor.id)}
      />
    </View>
  );
}

type ProjectRowProps = {
  project: ProjectDoc;
  first: boolean;
  last: boolean;
  pinned: boolean;
  openCount: number;
  now: number;
  onPress(): void;
  onLongPress(): void;
};

const ProjectRow = React.memo(function ProjectRow({
  project,
  first,
  last,
  pinned,
  openCount,
  now,
  onPress,
  onLongPress,
}: ProjectRowProps) {
  const updated = millis(project.updatedAt);
  const subtitle = updated
    ? fmt(PS.list.subtitle, { n: openCount, time: relativeTime(updated, now) })
    : fmt(PS.list.subtitleOpen, { n: openCount });
  return (
    <Pressable
      testID={project.personal ? TestIds.projects.personalRow : TestIds.projects.row(project.id)}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      role="button"
      accessibilityLabel={[project.name, pinned ? PS.list.pinnedLabel : null, subtitle]
        .filter(Boolean)
        .join(', ')}
      accessibilityActions={[{ name: 'longpress', label: PS.list.settings }]}
      onAccessibilityAction={() => onLongPress()}
      android_ripple={{ borderless: false }}
      className={cn(
        'mx-4 min-h-16 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent',
        first && 'rounded-t-xl',
        last ? 'rounded-b-xl' : 'border-b border-border',
      )}
    >
      <ProjectIcon name={project.name} color={project.color} avatar={project.avatar} />
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold">{project.name}</Text>
        <Text variant="muted">{subtitle}</Text>
      </View>
      {!project.personal && project.memberIds.length >= 2 ? (
        <Facepile
          personIds={project.memberIds}
          testID={TestIds.memberEntry.projectsFacepile(project.id)}
        />
      ) : null}
      {pinned ? <Icon as={Pin} size={16} className="text-muted-foreground" /> : null}
      {Platform.OS === 'ios' ? (
        <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
      ) : null}
    </Pressable>
  );
});
