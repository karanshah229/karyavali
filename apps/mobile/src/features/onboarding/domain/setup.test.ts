import { afterSignUp, afterStep, EMPTY_SETUP, nextStep, type SetupMemory } from './setup';

/** Answers every slide, in the order they come. */
function walk(memory: SetupMemory, pid: string): string[] {
  const steps: string[] = [];
  let m = memory;
  for (let step = nextStep(m, pid); step; step = nextStep(m, pid)) {
    steps.push(step);
    m = afterStep(m, step, pid);
  }
  return steps;
}

describe('first-time setup steps (O6, KD-1)', () => {
  it('a new account gets language, contacts, notifications', () => {
    expect(walk(afterSignUp(EMPTY_SETUP, 'p1'), 'p1')).toEqual([
      'language',
      'contacts',
      'notifications',
    ]);
  });

  it('an existing account on a new device gets the permission slides only', () => {
    expect(walk(EMPTY_SETUP, 'p1')).toEqual(['contacts', 'notifications']);
  });

  it('permissions are asked once per device, the language once per new person', () => {
    const device = { ...EMPTY_SETUP, seen: ['p1'], contacts: true, notifications: true };
    expect(walk(device, 'p1')).toEqual([]);
    expect(walk(device, 'p2')).toEqual([]);
    expect(walk(afterSignUp(device, 'p2'), 'p2')).toEqual(['language']);
    // Profile step again for the same person (e.g. name lost): not shown again.
    expect(walk(afterSignUp(device, 'p1'), 'p1')).toEqual([]);
  });

  it('a language slide waiting for someone else is left for them', () => {
    const memory = afterSignUp({ ...EMPTY_SETUP, contacts: true, notifications: true }, 'p2');
    expect(nextStep(memory, 'p1')).toBeNull();
    expect(afterStep(memory, 'language', 'p1').pendingFor).toBe('p2');
    expect(nextStep(memory, 'p2')).toBe('language');
  });

  it('shows nothing while nobody is signed in', () => {
    expect(nextStep(EMPTY_SETUP, null)).toBeNull();
  });
});
