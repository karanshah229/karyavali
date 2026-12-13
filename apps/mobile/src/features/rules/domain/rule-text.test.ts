import type { RuleNames } from '@karyavali/shared';

import { useLocaleStore } from '@/i18n';

import { partLabel, ruleText } from './rule-draft';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

const names: RuleNames = {
  status: (id) => ({ review: 'Review' })[id] ?? null,
  tag: (id) => ({ t1: 'Urgent' })[id] ?? null,
  person: (id) => ({ amit: 'Amit' })[id] ?? null,
  field: () => null,
};

const rule = {
  trigger: { type: 'moved_to' as const, columnId: 'review' },
  conditions: [{ kind: 'has_tag' as const, value: 't1' }],
  actions: [
    { kind: 'assign' as const, value: 'amit' },
    { kind: 'due' as const, value: { mode: 'in_days' as const, days: 2 } },
  ],
};

describe('rule sentence in the app language', () => {
  it('reads as before in English', () => {
    expect(ruleText(rule, names)).toBe(
      'When a task moves to Review, if it has the tag Urgent, assign Amit and set the due date to in 2 days.',
    );
    expect(partLabel({ kind: 'condition', value: rule.conditions[0]! }, names)).toBe(
      'Has the tag Urgent',
    );
    expect(partLabel({ kind: 'action', value: rule.actions[0]! }, names)).toBe('Assign Amit');
  });

  it('uses the translated words', () => {
    useLocaleStore.setState({ locale: 'fr' });
    expect(ruleText(rule, names)).toBe(
      "Quand une tâche passe à Review, si elle a le tag Urgent, assigner Amit et fixer l'échéance dans 2 jours.",
    );
    expect(partLabel({ kind: 'condition', value: rule.conditions[0]! }, names)).toBe(
      'A le tag Urgent',
    );
    useLocaleStore.setState({ locale: 'de' });
    expect(partLabel({ kind: 'condition', value: rule.conditions[0]! }, names)).toBe(
      'Hat das Tag Urgent',
    );
    useLocaleStore.setState({ locale: 'hi' });
    expect(ruleText(rule, names)).toBe(
      'जब कोई काम Review में जाए, अगर टैग Urgent हो, तो Amit को सौंपें और अंतिम तिथि 2 दिन बाद रखें।',
    );
  });
});
