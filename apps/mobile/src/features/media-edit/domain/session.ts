import { addStep, isEdited, NO_STEPS, redo, undo, type Edit, type Steps } from './edits';

/** A photo as it was chosen. */
export type MediaPhoto = {
  uri: string;
  name: string | null;
  mime: string | null;
  size: number | null;
  width?: number | null;
  height?: number | null;
};

export type SessionItem<P extends MediaPhoto = MediaPhoto> = {
  id: number;
  photo: P;
  steps: Steps;
};

/** The photos in the preview: which there are, which one shows, and the edits of each (KD-87). */
export type Session<P extends MediaPhoto = MediaPhoto> = {
  items: readonly SessionItem<P>[];
  index: number;
  nextId: number;
};

export type SessionAction<P extends MediaPhoto = MediaPhoto> =
  | { type: 'add'; photos: readonly P[]; room: number }
  | { type: 'remove' }
  | { type: 'go'; index: number }
  | { type: 'edit'; edit: Edit }
  | { type: 'undo' }
  | { type: 'redo' };

export function startSession<P extends MediaPhoto>(photos: readonly P[]): Session<P> {
  return {
    items: photos.map((photo, id) => ({ id, photo, steps: NO_STEPS })),
    index: 0,
    nextId: photos.length,
  };
}

export function sessionReducer<P extends MediaPhoto>(
  session: Session<P>,
  action: SessionAction<P>,
): Session<P> {
  const { items, index } = session;
  const change = (update: (steps: Steps) => Steps): Session<P> => ({
    ...session,
    items: items.map((item, i) => (i === index ? { ...item, steps: update(item.steps) } : item)),
  });
  switch (action.type) {
    case 'add': {
      const added = action.photos
        .slice(0, Math.max(0, action.room - items.length))
        .map((photo, i) => ({ id: session.nextId + i, photo, steps: NO_STEPS }));
      if (added.length === 0) return session;
      return {
        items: [...items, ...added],
        // The first of the new ones shows.
        index: items.length,
        nextId: session.nextId + added.length,
      };
    }
    case 'remove': {
      const left = items.filter((_, i) => i !== index);
      return { ...session, items: left, index: Math.max(0, Math.min(index, left.length - 1)) };
    }
    case 'go':
      return { ...session, index: Math.max(0, Math.min(action.index, items.length - 1)) };
    case 'edit':
      return change((steps) => addStep(steps, action.edit));
    case 'undo':
      return change(undo);
    case 'redo':
      return change(redo);
  }
}

/** Would closing lose an edit? Then it asks "Discard changes?". */
export const hasEdits = (session: Session): boolean =>
  session.items.some((item) => isEdited(item.steps));
