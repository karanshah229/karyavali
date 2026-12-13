import { afterFinish, afterSignUp, EMPTY_INTRO, shouldShowIntro } from './intro';

describe('O6 intro show-once rules (D18)', () => {
  it('shows only after a new sign-up, for that person', () => {
    expect(shouldShowIntro(EMPTY_INTRO, 'p1')).toBe(false);
    const pending = afterSignUp(EMPTY_INTRO, 'p1');
    expect(shouldShowIntro(pending, 'p1')).toBe(true);
    expect(shouldShowIntro(pending, 'p2')).toBe(false);
    expect(shouldShowIntro(pending, null)).toBe(false);
  });

  it('is never shown again once finished or skipped', () => {
    const done = afterFinish(afterSignUp(EMPTY_INTRO, 'p1'), 'p1');
    expect(done).toEqual({ pendingFor: null, seen: ['p1'] });
    expect(shouldShowIntro(done, 'p1')).toBe(false);
    // Profile step again for the same person on this phone (e.g. name lost): still not shown.
    expect(shouldShowIntro(afterSignUp(done, 'p1'), 'p1')).toBe(false);
  });

  it('an existing user (no sign-up on this phone) is not forced through it', () => {
    expect(shouldShowIntro(EMPTY_INTRO, 'returning')).toBe(false);
  });

  it('a replay finish records the person without touching another pending intro', () => {
    const pending = afterSignUp(EMPTY_INTRO, 'p2');
    const after = afterFinish(pending, 'p1');
    expect(after).toEqual({ pendingFor: 'p2', seen: ['p1'] });
    expect(afterFinish(after, 'p1').seen).toEqual(['p1']);
    expect(afterFinish(after, null)).toBe(after);
  });
});
