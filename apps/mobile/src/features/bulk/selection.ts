import * as React from 'react';
import { Platform } from 'react-native';
import { createStore, useStore, type StoreApi } from 'zustand';

import { useBackHandler } from '@/lib/back-layer';

/**
 * Selecting tasks on one screen (KD-48, ux-spec 9.9a). Each screen has its own selection; rows
 * read only their own tick from it, so ticking one of 1,000 rows draws one row again, not all.
 *
 * Keys are `{projectId}/{taskId}`: My Tasks and Search show tasks of several projects.
 */
export type SelectionState = {
  /** Selecting is on (also with nothing ticked yet). */
  active: boolean;
  ids: ReadonlySet<string>;
  /** The last task ticked: Shift-click ticks the rows from here. */
  anchor: string | null;
  /** How many tasks the filter shows ("Select all {n}"). */
  shownCount: number;
};

export const selectionKey = (task: { projectId: string; id: string }) =>
  `${task.projectId}/${task.id}`;

const NONE: ReadonlySet<string> = new Set();

export type Selection = {
  store: StoreApi<SelectionState>;
  /** Start selecting, with `key` ticked. While selecting, holding a task just ticks it. */
  start(key?: string): void;
  /** Tick or untick; `range` (Shift) ticks every row between the last ticked one and this. */
  toggle(key: string, range?: boolean): void;
  /** Tick these too ("Select all" of a group). */
  add(keys: readonly string[]): void;
  /** Tick everything the filter shows. */
  selectAll(): void;
  /** Select exactly these ("Try again"). */
  select(keys: readonly string[]): void;
  stop(): void;
  /**
   * What the screen shows now. `shown`: every task the filter matches, in order; a ticked task
   * that is no longer in it leaves the selection. `rows`: the ones with a row on screen (not in a
   * folded group), for Shift-click.
   */
  setShown(shown: readonly string[], rows?: readonly string[]): void;
};

export function createSelection(): Selection {
  const store = createStore<SelectionState>()(() => ({
    active: false,
    ids: NONE,
    anchor: null,
    shownCount: 0,
  }));
  let shown: readonly string[] = [];
  let shownSet: ReadonlySet<string> = NONE;
  let rows: readonly string[] = [];

  const add = (keys: readonly string[]) =>
    store.setState((s) => ({
      active: true,
      ids: new Set([...s.ids, ...keys.filter((k) => shownSet.has(k))]),
      anchor: keys.at(-1) ?? s.anchor,
    }));

  return {
    store,
    start: (key) => (key ? add([key]) : store.setState({ active: true })),
    toggle: (key, range) => {
      const { ids, anchor } = store.getState();
      const from = range && anchor ? rows.indexOf(anchor) : -1;
      const to = rows.indexOf(key);
      if (from >= 0 && to >= 0) {
        add(rows.slice(Math.min(from, to), Math.max(from, to) + 1));
        store.setState({ anchor: key });
        return;
      }
      if (!ids.has(key)) {
        add([key]);
        return;
      }
      const next = new Set(ids);
      next.delete(key);
      store.setState({ ids: next, anchor: anchor === key ? null : anchor });
    },
    add,
    selectAll: () => add(shown),
    select: (keys) => {
      store.setState({ ids: NONE, anchor: null });
      add(keys);
    },
    stop: () => store.setState({ active: false, ids: NONE, anchor: null }),
    setShown: (nextShown, nextRows = nextShown) => {
      shown = nextShown;
      shownSet = new Set(nextShown);
      rows = nextRows;
      const { ids, anchor, shownCount } = store.getState();
      const kept = [...ids].filter((k) => shownSet.has(k));
      if (kept.length === ids.size && shownCount === shownSet.size) return;
      store.setState({
        shownCount: shownSet.size,
        ...(kept.length === ids.size ? {} : { ids: new Set(kept) }),
        ...(anchor && !shownSet.has(anchor) ? { anchor: null } : {}),
      });
    },
  };
}

/** The screen's selection. Back stops selecting. Give it to rows with `SelectionContext`. */
export function useSelection(
  shown: readonly string[],
  rows: readonly string[] = shown,
): Selection & { active: boolean } {
  const [selection] = React.useState(createSelection);
  const active = useStore(selection.store, (s) => s.active);
  React.useEffect(() => selection.setShown(shown, rows), [selection, shown, rows]);
  useBackHandler(active, selection.stop, { guard: false });
  return React.useMemo(() => ({ ...selection, active }), [selection, active]);
}

export const SelectionContext = React.createContext<Selection | null>(null);

/**
 * How a ticked or unticked row reads to screen readers. Phones: a checkbox. On the web it stays the
 * same <button>, pressed or not: another role would be another element, and the keyboard would
 * lose its place when selecting starts.
 */
export function tickedProps(ticked: boolean | null): {
  role: 'button' | 'checkbox';
  accessibilityState?: { checked?: boolean; selected?: boolean };
} {
  if (ticked === null) return { role: 'button' };
  return Platform.OS === 'web'
    ? { role: 'button', accessibilityState: { selected: ticked } }
    : { role: 'checkbox', accessibilityState: { checked: ticked } };
}

const IDLE = createSelection().store;

/** The selection of the screen around this component, and whether it is selecting. */
export function useSelecting(): { selecting: boolean; selection: Selection | null } {
  const selection = React.useContext(SelectionContext);
  const selecting = useStore(selection?.store ?? IDLE, (s) => s.active);
  return { selecting, selection };
}

/** One row or card: is it ticked? `null` while not selecting. */
export function useTicked(key: string): boolean | null {
  const selection = React.useContext(SelectionContext);
  return useStore(selection?.store ?? IDLE, (s) => (s.active ? s.ids.has(key) : null));
}
