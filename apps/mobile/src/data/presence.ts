import {
  goOffline,
  goOnline,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
} from '@react-native-firebase/database';
import * as React from 'react';
import { AppState } from 'react-native';

import { presenceKey, presencePaths, presentPeople, type PresenceValue } from '@karyavali/shared';

import { database } from '@/lib/firebase';

/**
 * Presence on T3 (M3, ux-spec 12A.16) in the Realtime Database (presence only):
 * - while a shared task's T3 is open and the app is in the foreground, this phone writes
 *   /presence/{p__t}/{me}/{connectionId} = { at } with `onDisconnect().remove()` (re-written on
 *   every reconnect), and removes it on leaving T3 or going to the background;
 * - it reads /taskAccess/{key}/{me} live: without access (removed, unassigned) it neither writes
 *   nor listens, so the pill hides and you stop appearing;
 * - it listens to /presence/{key} and returns the people here now (each once, never me);
 * - offline (`.info/connected` false) the list is empty so the pill hides;
 * - when no shared T3 is open the connection is closed (`goOffline`).
 */

let openCount = 0;

function acquire(): void {
  openCount += 1;
  if (openCount === 1) {
    try {
      goOnline(database());
    } catch {
      // Database module missing in this build: presence simply never shows.
    }
  }
}

function release(): void {
  openCount = Math.max(0, openCount - 1);
  if (openCount === 0) {
    try {
      goOffline(database());
    } catch {
      // ignore
    }
  }
}

function newConnectionId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** True while the app is in the foreground. */
function useAppActive(): boolean {
  const [active, setActive] = React.useState(AppState.currentState !== 'background');
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * People (personIds, most recent arrival first) who have this task open right now. `enabled` =
 * the task is shared (shared `showsPresence`) and the viewer is signed in.
 */
export function usePresence(input: {
  projectId: string;
  taskId: string;
  personId: string | null;
  enabled: boolean;
}): string[] {
  const { projectId, taskId, personId, enabled } = input;
  const active = useAppActive();
  const on = enabled && active && !!personId;
  const key = presenceKey(projectId, taskId);
  const [state, setState] = React.useState<{ key: string; people: string[] }>({
    key,
    people: [],
  });

  React.useEffect(() => {
    if (!on || !personId) return;
    const db = (() => {
      try {
        return database();
      } catch {
        return null;
      }
    })();
    if (!db) return;
    acquire();
    const connectionId = newConnectionId();
    const entry = ref(db, presencePaths.entry(key, personId, connectionId));
    let connected = false;
    let allowed = false;
    let stopList: (() => void) | null = null;
    const clear = () => setState({ key, people: [] });

    const write = () => {
      if (!connected || !allowed) return;
      void onDisconnect(entry)
        .remove()
        .then(() => set(entry, { at: serverTimestamp() }))
        .catch(() => undefined);
    };
    const listen = () => {
      stopList?.();
      stopList = null;
      if (!allowed) return clear();
      stopList = onValue(
        ref(db, presencePaths.task(key)),
        (snap) => {
          if (!connected) return;
          setState({ key, people: presentPeople(snap.val() as PresenceValue, personId) });
        },
        () => clear(),
      );
    };

    const stopConnected = onValue(ref(db, '.info/connected'), (snap) => {
      connected = snap.val() === true;
      if (!connected) clear();
      else {
        write();
        listen();
      }
    });
    const stopAccess = onValue(
      ref(db, presencePaths.myAccess(key, personId)),
      (snap) => {
        const next = snap.val() === true;
        if (next === allowed) return;
        allowed = next;
        if (allowed) write();
        else void remove(entry).catch(() => undefined);
        listen();
      },
      () => {
        allowed = false;
        stopList?.();
        stopList = null;
        clear();
      },
    );

    return () => {
      stopConnected();
      stopAccess();
      stopList?.();
      // The onDisconnect handler stays armed: if goOffline wins the race with this removal, the
      // server still removes the entry when the connection closes.
      void remove(entry).catch(() => undefined);
      release();
    };
  }, [on, key, personId]);

  return on && state.key === key ? state.people : NONE;
}

const NONE: string[] = [];
