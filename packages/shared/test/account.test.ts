import { describe, expect, it } from 'vitest';
import { planAccountDeletion, successorOf, type PlanMember, type PlanProject } from '../src';

const m = (
  personId: string,
  role: PlanMember['role'],
  addedAtMs: number | null,
  state: PlanMember['state'] = 'active',
): PlanMember => ({ personId, role, state, addedAtMs });

const project = (
  projectId: string,
  ownerId: string,
  members: PlanMember[],
  personal = false,
): PlanProject => ({ projectId, name: projectId, personal, ownerId, members });

describe('successorOf (KD-36)', () => {
  it('picks the longest-standing active Member', () => {
    expect(
      successorOf('me', [m('me', 'owner', 1), m('b', 'member', 30), m('a', 'member', 20)]),
    ).toBe('a');
  });

  it('prefers a Member over an earlier Viewer, and takes a Viewer when there is no Member', () => {
    expect(successorOf('me', [m('me', 'owner', 1), m('v', 'viewer', 2), m('x', 'member', 9)])).toBe(
      'x',
    );
    expect(successorOf('me', [m('me', 'owner', 1), m('v', 'viewer', 2)])).toBe('v');
  });

  it('skips people not on Karyavali yet, and orders unknown dates last', () => {
    expect(
      successorOf('me', [
        m('me', 'owner', 1),
        m('p', 'member', 2, 'pending'),
        m('late', 'member', null),
        m('early', 'member', 5),
      ]),
    ).toBe('early');
    expect(successorOf('me', [m('me', 'owner', 1), m('p', 'member', 2, 'pending')])).toBeNull();
  });
});

describe('planAccountDeletion (KD-36)', () => {
  it('deletes Personal and unjoined projects, hands over owned ones and leaves the rest', () => {
    const plan = planAccountDeletion(
      'me',
      [
        project('Solo', 'me', [m('me', 'owner', 1)]),
        project('Invited only', 'me', [m('me', 'owner', 1), m('p', 'member', 2, 'pending')]),
        project('personal_me', 'me', [m('me', 'owner', 1)], true),
        project('Mine shared', 'me', [m('me', 'owner', 1), m('a', 'member', 3)]),
        project('Theirs', 'a', [m('a', 'owner', 1), m('me', 'member', 3)]),
      ],
      4,
    );
    expect(plan.deleteProjects.map((p) => p.projectId)).toEqual([
      'personal_me',
      'Invited only',
      'Solo',
    ]);
    expect(plan.handOver).toEqual([
      { projectId: 'Mine shared', name: 'Mine shared', personal: false, toPersonId: 'a' },
    ]);
    expect(plan.leaveProjects.map((p) => p.projectId)).toEqual(['Theirs']);
    expect(plan.assignedTaskCount).toBe(4);
  });
});
