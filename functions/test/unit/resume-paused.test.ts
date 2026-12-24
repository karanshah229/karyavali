import { describe, expect, it } from 'vitest';
import { classifyForResume } from '../../src/automation/resume-paused';

describe('KD-56 rules paused with too_often', () => {
  const paused = (code: string) => ({
    enabled: true,
    state: 'paused',
    pausedReason: { code, label: null },
  });

  it('switches on only rules that paused for running too often', () => {
    expect(classifyForResume(paused('too_often'))).toBe('todo');
    expect(classifyForResume({ enabled: true, state: 'active', pausedReason: null })).toBe('on');
    for (const code of ['status_deleted', 'person_left', 'needs_person'])
      expect(classifyForResume(paused(code))).toBe('otherPause');
    expect(classifyForResume({ enabled: true, state: 'paused' })).toBe('otherPause');
  });

  it('leaves rules the Owner turned off, paused or not', () => {
    expect(classifyForResume({ ...paused('too_often'), enabled: false })).toBe('off');
    expect(classifyForResume({ enabled: false, state: 'active' })).toBe('off');
  });
});
