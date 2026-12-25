/** Events that a test delivers itself: twice, late or at once (KD-48). For the project of `no-triggers`. */
import './no-triggers';
import { FieldValue, type DocumentSnapshot } from 'firebase-admin/firestore';
import { db } from './helpers';

export type Doc = Record<string, unknown>;
export const ANN = 'ann';
export const BOB = 'bob';
export const ts = () => FieldValue.serverTimestamp();

export const taskDoc = (o: Doc = {}): Doc => ({
  kind: 'task',
  title: 'Paint wall',
  description: '',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: null,
  tagIds: [],
  assigneeIds: [],
  responsibleIds: [ANN],
  ancestorIds: [],
  completion: { mode: 'any', doneBy: {} },
  creatorId: ANN,
  archived: false,
  deletedAt: null,
  parentId: null,
  createdAt: ts(),
  updatedAt: ts(),
  lastModifiedBy: ANN,
  ...o,
});

export interface Event {
  id: string;
  path: string;
  before: DocumentSnapshot;
  after: DocumentSnapshot;
  time?: string;
}

let n = 0;
/** Make a change and return its event, not delivered yet. */
export async function change(path: string, write: Doc | null, merge = true): Promise<Event> {
  const ref = db.doc(path);
  const before = await ref.get();
  if (!write) await ref.delete();
  else if (before.exists && merge) await ref.update({ updatedAt: ts(), ...write });
  else await ref.set(write);
  return { id: `ev-${++n}`, path, before, after: await ref.get() };
}

export const run = (fn: { run: (e: never) => unknown }, e: Event, params: Doc) =>
  Promise.resolve(
    fn.run({
      id: e.id,
      time: e.time ?? new Date().toISOString(),
      params,
      data: { before: e.before, after: e.after },
    } as never),
  );
