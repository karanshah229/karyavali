import * as React from 'react';

import { useAllProjects, useProjectRole } from '@/data';
import { FIRST_ANSWER_MS } from '@/data/subscribe';
import { usePrefs } from '@/features/notifications/data/prefs';
import { useIsOnline } from '@/hooks/use-network';
import { useAuthStore } from '@/stores/auth';

import { resolveDefaultProject, UNKNOWN_DEFAULT } from '../domain/default-project';
import { useDefaultProjectStore } from '../stores/default-project';

/** Offline, what is stored here answers at once or not at all. */
const OFFLINE_WAIT_MS = 1500;

/**
 * Follows the Default project (KD-101) for the whole app: the setting, the project and my role in
 * it. Mounted once in the shell; draws nothing.
 */
export function DefaultProjectHost() {
  const pid = useAuthStore((s) => s.pid);
  const { prefs, loading: prefsLoading } = usePrefs();
  const projects = useAllProjects();
  const online = useIsOnline();
  const chosenId = prefs.defaultProject ?? null;
  const chosen = projects.data.find((p) => p.id === chosenId) ?? null;
  const role = useProjectRole(chosen);
  // What was given up on: another choice is waited for anew.
  const key = `${pid}/${chosenId}`;
  const [gaveUp, setGaveUp] = React.useState<string | null>(null);

  const { id, loading } = resolveDefaultProject({
    prefsLoading,
    chosenId,
    projects,
    role: { canAdd: role.permissions.editTasks, loading: role.loading },
    online,
    gaveUp: gaveUp === key,
  });

  React.useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setGaveUp(key), online ? FIRST_ANSWER_MS : OFFLINE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [loading, online, key]);

  React.useEffect(() => {
    useDefaultProjectStore.setState({ value: { id, loading } });
  }, [id, loading]);
  // Signed out: the next person starts unknown.
  React.useEffect(() => () => useDefaultProjectStore.setState({ value: UNKNOWN_DEFAULT }), []);
  return null;
}
