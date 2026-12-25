import { doc, getDocFromCache } from 'firebase/firestore';

import { paths } from '@karyavali/shared';

import { db } from '@/lib/firebase';

/** Writes the browser has not stored yet. */
let unsaved = 0;

/** The browser asks in its own words ("Leave site?"). */
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/**
 * KD-70: a write is safe once Firestore has it in the browser's storage, which is usually a few
 * milliseconds after it starts but can take seconds on a busy computer. Leaving the page in that gap
 * lost it (a sent comment, for example), so until then the browser asks before it leaves. Being
 * offline makes no difference: the stored write is sent later.
 *
 * Firestore runs its work in order, so a cache read asked for after the write is answered once the
 * write is stored. Which document it reads does not matter, nor whether it is there.
 */
export function guardUntilSaved(): void {
  if (unsaved === 0) window.addEventListener('beforeunload', warn);
  unsaved += 1;
  const saved = () => {
    unsaved -= 1;
    if (unsaved === 0) window.removeEventListener('beforeunload', warn);
  };
  getDocFromCache(doc(db(), paths.person('-'))).then(saved, saved);
}
