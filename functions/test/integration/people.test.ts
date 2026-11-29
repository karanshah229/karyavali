import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  callFunction,
  cleanup,
  clearAuth,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  signUp,
  testPhoneKey,
  waitFor,
} from './helpers';

beforeAll(async () => {
  await clearFirestore();
  await clearAuth();
});
afterAll(async () => {
  await cleanup();
});

describe('sign-up claim (beforeUserCreated)', () => {
  it('creates an active person, sets the pid claim and writes the projection', async () => {
    const phone = nextPhone();
    const u = await signUp(phone);
    const person = (await db.doc(`people/${u.pid}`).get()).data();
    expect(person).toMatchObject({
      state: 'active',
      authUid: u.uid,
      phoneE164: phone,
      phoneKey: testPhoneKey(phone),
    });
    expect(person?.claimedAt).toBeDefined();
    expect((await db.doc(`phoneKeys/${testPhoneKey(phone)}`).get()).data()).toEqual({
      personId: u.pid,
    });
    const pub = (await db.doc(`peoplePublic/${u.pid}`).get()).data();
    expect(pub).toMatchObject({
      state: 'active',
      displayName: null,
      avatarUrl: null,
      phoneMasked: `+91 ${phone.slice(3, 8)}-XXXXX`,
    });
    expect(pub).not.toHaveProperty('phoneE164');
  });

  it('creates the Personal project once', async () => {
    const u = await signUp(nextPhone());
    const project = await waitFor(
      async () => (await db.doc(`projects/personal_${u.pid}`).get()).data(),
      'personal project',
    );
    expect(project).toMatchObject({
      name: 'Personal',
      key: 'ME',
      ownerId: u.pid,
      memberIds: [u.pid],
      personal: true,
      nextNumber: 1,
    });
    expect(
      (await db.doc(`projects/personal_${u.pid}/members/${u.pid}`).get()).data(),
    ).toMatchObject({ role: 'owner', state: 'active', via: 'creator' });
  });

  it('claims a dormant person created by someone else (same personId)', async () => {
    const alice = await signUp(nextPhone());
    const bobPhone = nextPhone();
    const dormant = await alice.call<{ personId: string; state: string }>('ensureDormantPerson', {
      phone: bobPhone.replace('+91', '0'),
    });
    expect(dormant.state).toBe('dormant');
    expect((await db.doc(`people/${dormant.personId}`).get()).data()).toMatchObject({
      state: 'dormant',
      createdBy: alice.pid,
      authUid: null,
    });
    expect((await db.doc(`peoplePublic/${dormant.personId}`).get()).data()).toMatchObject({
      state: 'dormant',
    });

    const bob = await signUp(bobPhone);
    expect(bob.pid).toBe(dormant.personId);
    expect((await db.doc(`people/${bob.pid}`).get()).data()).toMatchObject({
      state: 'active',
      authUid: bob.uid,
    });
    await waitFor(
      async () => (await db.doc(`peoplePublic/${bob.pid}`).get()).get('state') === 'active',
      'projection active',
    );
    await waitFor(
      async () => (await db.doc(`projects/personal_${bob.pid}`).get()).exists,
      "bob's personal project",
    );
  });
});

describe('ensureDormantPerson', () => {
  it('is idempotent and returns active people as they are', async () => {
    const alice = await signUp(nextPhone());
    const phone = nextPhone();
    const a = await alice.call<{ personId: string }>('ensureDormantPerson', { phone });
    const b = await alice.call<{ personId: string }>('ensureDormantPerson', {
      phone: `${phone.slice(0, 3)} ${phone.slice(3)}`,
    });
    expect(b.personId).toBe(a.personId);
    const active = await alice.call<{ personId: string; state: string }>('ensureDormantPerson', {
      phone: alice.phone,
    });
    expect(active).toEqual({ personId: alice.pid, state: 'active' });
  });

  it('validates input and requires sign-in', async () => {
    const alice = await signUp(nextPhone());
    await expectStatus(alice.call('ensureDormantPerson', { phone: '12345' }), 'INVALID_ARGUMENT');
    await expectStatus(alice.call('ensureDormantPerson', {}), 'INVALID_ARGUMENT');
    await expectStatus(
      callFunction('ensureDormantPerson', { phone: nextPhone() }),
      'UNAUTHENTICATED',
    );
  });
});

describe('matchContacts', () => {
  it('returns only matches, mapped back to the numbers sent', async () => {
    const alice = await signUp(nextPhone());
    const bob = await signUp(nextPhone());
    const dormantPhone = nextPhone();
    const dormant = await alice.call<{ personId: string }>('ensureDormantPerson', {
      phone: dormantPhone,
    });
    const stranger = nextPhone();
    const bobFormatted = `0${bob.phone.slice(3, 8)} ${bob.phone.slice(8)}`;
    const res = await alice.call<{ matches: Record<string, unknown>[] }>('matchContacts', {
      phones: [bobFormatted, dormantPhone, stranger, 'garbage'],
    });
    expect(res.matches).toHaveLength(2);
    expect(res.matches).toContainEqual({
      phone: bobFormatted,
      phoneE164: bob.phone,
      personId: bob.pid,
      state: 'active',
      displayName: null,
      avatarUrl: null,
    });
    expect(res.matches).toContainEqual(
      expect.objectContaining({
        phone: dormantPhone,
        personId: dormant.personId,
        state: 'dormant',
      }),
    );
    // Nothing is stored about non-matches.
    expect((await db.doc(`phoneKeys/${testPhoneKey(stranger)}`).get()).exists).toBe(false);
  });

  it('caps the batch and requires sign-in', async () => {
    const alice = await signUp(nextPhone());
    await expectStatus(
      alice.call('matchContacts', { phones: Array.from({ length: 501 }, () => nextPhone()) }),
      'INVALID_ARGUMENT',
    );
    await expectStatus(alice.call('matchContacts', { phones: 'x' }), 'INVALID_ARGUMENT');
    await expectStatus(callFunction('matchContacts', { phones: [] }), 'UNAUTHENTICATED');
  });
});

describe('updateProfile', () => {
  it('updates the private record and the projection follows', async () => {
    const u = await signUp(nextPhone());
    await expect(
      u.call('updateProfile', { displayName: '  Asha  Rao ', theme: 'dark' }),
    ).resolves.toEqual({ ok: true });
    expect((await db.doc(`people/${u.pid}`).get()).data()).toMatchObject({
      displayName: 'Asha Rao',
      theme: 'dark',
    });
    const pub = await waitFor(async () => {
      const d = (await db.doc(`peoplePublic/${u.pid}`).get()).data();
      return d?.displayName === 'Asha Rao' ? d : null;
    }, 'projection update');
    expect(pub).not.toHaveProperty('theme');
    await expectStatus(u.call('updateProfile', { displayName: '' }), 'INVALID_ARGUMENT');
  });
});
