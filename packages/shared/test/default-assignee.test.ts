import { describe, expect, it } from 'vitest';
import {
  ContractError,
  DEFAULT_ASSIGNEE_CREATOR,
  defaultAssigneeFor,
  liveDefaultAssignee,
  PROJECT_AUDIT_EVENT_TYPES,
  updateProjectSettings,
} from '../src';

const memberIds = ['owner1', 'asha', 'dormant1'];
const project = (defaultAssignee: string | null = null) => ({ memberIds, defaultAssignee });

describe('KD-41 default assignee', () => {
  it('is none when missing or null', () => {
    expect(liveDefaultAssignee({ memberIds })).toBeNull();
    expect(liveDefaultAssignee(project(null))).toBeNull();
    expect(defaultAssigneeFor({ memberIds }, 'owner1')).toBeNull();
    expect(defaultAssigneeFor(project(null), 'owner1')).toBeNull();
  });

  it('"Whoever creates the task" is the creator', () => {
    expect(liveDefaultAssignee(project(DEFAULT_ASSIGNEE_CREATOR))).toBe('creator');
    expect(defaultAssigneeFor(project('creator'), 'asha')).toBe('asha');
    expect(defaultAssigneeFor(project('creator'), '')).toBeNull();
  });

  it('a person of the project, pending people included', () => {
    expect(defaultAssigneeFor(project('asha'), 'owner1')).toBe('asha');
    expect(defaultAssigneeFor(project('dormant1'), 'owner1')).toBe('dormant1');
  });

  it('falls back to none when that person has left the project', () => {
    expect(liveDefaultAssignee(project('gone'))).toBeNull();
    expect(defaultAssigneeFor(project('gone'), 'owner1')).toBeNull();
  });

  it('updateProjectSettings writes the choice, null for none', () => {
    expect(updateProjectSettings('owner1', { defaultAssignee: 'asha' }, 1)).toMatchObject({
      defaultAssignee: 'asha',
      lastModifiedBy: 'owner1',
    });
    expect(updateProjectSettings('owner1', { defaultAssignee: 'creator' }, 1)).toMatchObject({
      defaultAssignee: 'creator',
    });
    expect(updateProjectSettings('owner1', { defaultAssignee: null }, 1)).toMatchObject({
      defaultAssignee: null,
    });
    expect(updateProjectSettings('owner1', { name: 'Home' }, 1)).not.toHaveProperty(
      'defaultAssignee',
    );
  });

  it('rejects values that are not a document id', () => {
    expect(() => updateProjectSettings('owner1', { defaultAssignee: '' }, 1)).toThrow(
      ContractError,
    );
    expect(() => updateProjectSettings('owner1', { defaultAssignee: 'a/b' }, 1)).toThrow(
      ContractError,
    );
    expect(() => updateProjectSettings('owner1', { defaultAssignee: 'x'.repeat(129) }, 1)).toThrow(
      ContractError,
    );
  });

  it('changes are a project History event', () => {
    expect(PROJECT_AUDIT_EVENT_TYPES).toContain('default_assignee_changed');
  });
});
