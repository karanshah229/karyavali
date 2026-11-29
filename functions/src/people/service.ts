/** Firestore operations on people, peoplePublic and phoneKeys. */
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { COL, type Person, type PersonState, type PhoneKeyIndex } from '@karyavali/shared';
import { planClaim, type ClaimPlan } from './claim';
import { toPublicFields } from './projection';

export interface ClaimInput {
  uid: string;
  phoneE164: string;
  phoneKey: string;
  displayName?: string | null;
}

function publicDoc(
  person: Pick<Person<unknown>, 'state' | 'displayName' | 'avatarUrl' | 'phoneE164'>,
) {
  return { ...toPublicFields(person), updatedAt: FieldValue.serverTimestamp() };
}

async function findByKey(
  db: Firestore,
  tx: Transaction,
  key: string,
): Promise<{ personId: string; person: Person<unknown> } | null> {
  const index = await tx.get(db.collection(COL.phoneKeys).doc(key));
  const personId = (index.data() as PhoneKeyIndex | undefined)?.personId;
  if (!personId) return null;
  const snap = await tx.get(db.collection(COL.people).doc(personId));
  if (!snap.exists) return null;
  return { personId, person: snap.data() as Person<unknown> };
}

/**
 * Sign-up claim: activate the dormant person for this number or create a new
 * one, and write the public projection. Returns the personId for the `pid` claim.
 */
export async function claimPerson(
  db: Firestore,
  input: ClaimInput,
): Promise<{ personId: string; plan: ClaimPlan }> {
  return db.runTransaction(async (tx) => {
    const existing = await findByKey(db, tx, input.phoneKey);
    const plan = planClaim(existing, input.uid);
    const now = FieldValue.serverTimestamp();
    const displayName = input.displayName?.trim() || null;

    if (plan.action === 'create') {
      const ref = db.collection(COL.people).doc();
      const person = {
        state: 'active' as PersonState,
        displayName,
        avatarUrl: null,
        phoneE164: input.phoneE164,
        phoneKey: input.phoneKey,
        authUid: input.uid,
        createdAt: now,
        claimedAt: now,
        createdBy: null,
      };
      tx.set(ref, person);
      tx.set(db.collection(COL.phoneKeys).doc(input.phoneKey), {
        personId: ref.id,
      } satisfies PhoneKeyIndex);
      tx.set(db.collection(COL.peoplePublic).doc(ref.id), publicDoc(person));
      return { personId: ref.id, plan };
    }

    const { personId, person } = existing as { personId: string; person: Person<unknown> };
    if (plan.action === 'noop') return { personId, plan };
    const update: Record<string, unknown> = { state: 'active', authUid: input.uid, claimedAt: now };
    if (!person.displayName && displayName) update.displayName = displayName;
    tx.update(db.collection(COL.people).doc(personId), update);
    tx.set(
      db.collection(COL.peoplePublic).doc(personId),
      publicDoc({
        ...person,
        state: 'active',
        displayName: (update.displayName as string | undefined) ?? person.displayName ?? null,
      }),
    );
    return { personId, plan };
  });
}

/** Find or create a dormant person for a number someone wants to add or assign. */
export async function ensureDormant(
  db: Firestore,
  input: { phoneE164: string; phoneKey: string; createdBy: string },
): Promise<{ personId: string; state: PersonState; created: boolean }> {
  return db.runTransaction(async (tx) => {
    const existing = await findByKey(db, tx, input.phoneKey);
    if (existing)
      return { personId: existing.personId, state: existing.person.state, created: false };
    const ref = db.collection(COL.people).doc();
    const person = {
      state: 'dormant' as PersonState,
      displayName: null,
      avatarUrl: null,
      phoneE164: input.phoneE164,
      phoneKey: input.phoneKey,
      authUid: null,
      createdAt: FieldValue.serverTimestamp(),
      claimedAt: null,
      createdBy: input.createdBy,
    };
    tx.set(ref, person);
    tx.set(db.collection(COL.phoneKeys).doc(input.phoneKey), {
      personId: ref.id,
    } satisfies PhoneKeyIndex);
    tx.set(db.collection(COL.peoplePublic).doc(ref.id), publicDoc(person));
    return { personId: ref.id, state: 'dormant' as PersonState, created: true };
  });
}

export interface ContactMatch {
  phone: string;
  phoneE164: string;
  personId: string;
  state: PersonState;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * Look up people by phone keys. `entries` maps each input string to its key;
 * only matches are returned and nothing is stored about non-matches.
 */
export async function lookupByKeys(
  db: Firestore,
  entries: { phone: string; phoneE164: string; key: string }[],
): Promise<ContactMatch[]> {
  if (entries.length === 0) return [];
  const uniqueKeys = [...new Set(entries.map((e) => e.key))];
  const indexSnaps = await db.getAll(...uniqueKeys.map((k) => db.collection(COL.phoneKeys).doc(k)));
  const personByKey = new Map<string, string>();
  for (const snap of indexSnaps) {
    const personId = (snap.data() as PhoneKeyIndex | undefined)?.personId;
    if (personId) personByKey.set(snap.id, personId);
  }
  const personIds = [...new Set(personByKey.values())];
  if (personIds.length === 0) return [];
  const publicSnaps = await db.getAll(
    ...personIds.map((id) => db.collection(COL.peoplePublic).doc(id)),
  );
  const publicById = new Map(
    publicSnaps.filter((s) => s.exists).map((s) => [s.id, s.data() as Record<string, unknown>]),
  );
  const out: ContactMatch[] = [];
  for (const e of entries) {
    const personId = personByKey.get(e.key);
    const pub = personId ? publicById.get(personId) : undefined;
    if (!personId || !pub) continue;
    out.push({
      phone: e.phone,
      phoneE164: e.phoneE164,
      personId,
      state: pub.state === 'active' ? 'active' : 'dormant',
      displayName: typeof pub.displayName === 'string' ? pub.displayName : null,
      avatarUrl: typeof pub.avatarUrl === 'string' ? pub.avatarUrl : null,
    });
  }
  return out;
}
