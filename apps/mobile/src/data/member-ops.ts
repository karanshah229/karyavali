import NetInfo from '@react-native-community/netinfo';
import { create } from 'zustand';

/**
 * Queue for member operations that go through callables or need a server answer (leave, remove,
 * add someone not on Karyavali yet via ensureDormantPerson). Firestore queues plain writes by
 * itself; callables do not, so this keeps such an operation "pending" (row clock, ux-spec 12.10)
 * while offline and re-runs it when the connection is back. A refusal from the server ends it
 * with an error (row "Couldn't save this change." · "Try again").
 */

export type MemberOp = {
  /** Unique per affected row, e.g. `remove:<projectId>/<personId>`. */
  key: string;
  projectId: string;
  /** Row the clock / error shows on. */
  personId: string;
  /** Name to show while the person has no record yet (queued dormant assignee, ux-spec F2). */
  name?: string;
  /** Task the op assigns to (queued dormant assignee). */
  taskId?: string;
  status: 'pending' | 'failed';
  code: string | null;
};

type MemberOpsState = {
  ops: Record<string, MemberOp>;
  set(op: MemberOp): void;
  clear(key: string): void;
};

export const useMemberOps = create<MemberOpsState>()((set) => ({
  ops: {},
  set: (op) => set((s) => ({ ops: { ...s.ops, [op.key]: op } })),
  clear: (key) =>
    set((s) => {
      const { [key]: _gone, ...rest } = s.ops;
      return { ops: rest };
    }),
}));

/** Error code of a failed callable (`details.code` from the server, else the transport code). */
export function callableErrorCode(error: unknown): string {
  const e = error as { details?: { code?: unknown }; code?: unknown } | null;
  if (e && typeof e.details?.code === 'string') return e.details.code;
  if (e && typeof e.code === 'string') return e.code.replace(/^functions\//, '');
  return 'unknown';
}

/** Transport failures worth retrying once the phone is online again. */
export function isNetworkError(error: unknown): boolean {
  const code = callableErrorCode(error);
  return code === 'unavailable' || code === 'deadline-exceeded' || code === 'network-error';
}

const runners = new Map<string, () => Promise<unknown>>();
let unsubscribeNet: (() => void) | null = null;

function watchNetwork() {
  if (unsubscribeNet) return;
  unsubscribeNet = NetInfo.addEventListener((state) => {
    if (state.isConnected === false || state.isInternetReachable === false) return;
    for (const [key, op] of Object.entries(useMemberOps.getState().ops)) {
      if (op.status === 'pending') void attempt(key);
    }
  });
}

const inFlight = new Set<string>();

async function attempt(key: string): Promise<void> {
  const run = runners.get(key);
  if (!run || inFlight.has(key)) return;
  inFlight.add(key);
  try {
    await run();
    runners.delete(key);
    useMemberOps.getState().clear(key);
  } catch (error) {
    const op = useMemberOps.getState().ops[key];
    if (!op) return;
    if (isNetworkError(error)) {
      useMemberOps.getState().set({ ...op, status: 'pending', code: null });
      watchNetwork();
    } else {
      useMemberOps.getState().set({ ...op, status: 'failed', code: callableErrorCode(error) });
    }
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Starts `run` and tracks it under `key`. Returns at once (never await in UI). Offline it stays
 * pending and runs again when the phone is online.
 */
export function runMemberCall(
  op: Pick<MemberOp, 'key' | 'projectId' | 'personId' | 'name' | 'taskId'>,
  run: () => Promise<unknown>,
): void {
  runners.set(op.key, run);
  useMemberOps.getState().set({ ...op, status: 'pending', code: null });
  void attempt(op.key);
}

/** "Try again" on a failed row. */
export function retryMemberOp(key: string): void {
  const op = useMemberOps.getState().ops[key];
  if (!op) return;
  useMemberOps.getState().set({ ...op, status: 'pending', code: null });
  void attempt(key);
}

/** Ops for one project, by person (row clock and error). */
export function opsByPerson(
  ops: Record<string, MemberOp>,
  projectId: string,
): Map<string, MemberOp> {
  const out = new Map<string, MemberOp>();
  for (const op of Object.values(ops))
    if (op.projectId === projectId && !op.taskId) out.set(op.personId, op);
  return out;
}

/** Queued assignees of one task that have no record yet (clock badge, ux-spec F2). */
export function opsForTask(ops: Record<string, MemberOp>, taskId: string): MemberOp[] {
  return Object.values(ops).filter((op) => op.taskId === taskId);
}
