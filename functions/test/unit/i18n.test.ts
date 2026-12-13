/**
 * D16: push texts in the recipient's language (people.locale), English fallback, and every
 * language carrying every template with the same placeholders.
 */
import { describe, expect, it } from 'vitest';
import { LOCALES, placeholdersOf, type PluralForms } from '@karyavali/shared';
import { formatDueText, formatTime, pushText, someoneText } from '../../src/notify/plan';
import { PUSH_TEXT, type PushStrings } from '../../src/notify/text';

const common = { actorName: 'Asha', taskTitle: 'Fix tap', projectName: 'Home' };

describe('push texts per language', () => {
  it('English stays the default', () => {
    expect(pushText({ ...common, type: 'completed' })).toEqual(
      pushText({ ...common, type: 'completed', locale: 'en' }),
    );
    expect(someoneText()).toBe('Someone');
  });

  it('Hindi', () => {
    expect(pushText({ ...common, type: 'assigned', dueText: '5 दिस॰', locale: 'hi' })).toEqual({
      title: 'Asha ने आपको एक काम सौंपा',
      body: 'Fix tap · Home · अंतिम तिथि 5 दिस॰',
    });
    expect(
      pushText({
        ...common,
        type: 'added_to_project',
        role: 'member',
        openTaskCount: 1,
        locale: 'hi',
      }),
    ).toEqual({ title: 'Asha ने आपको Home में जोड़ा', body: 'आप सदस्य हैं। 1 खुला काम।' });
    expect(someoneText('hi')).toBe('कोई');
  });

  it('French', () => {
    expect(pushText({ ...common, type: 'mentioned', excerpt: 'regarde', locale: 'fr' })).toEqual({
      title: 'Asha vous a mentionné',
      body: 'Fix tap : « regarde »',
    });
    expect(
      pushText({ ...common, type: 'added_to_project', openTaskCount: 0, locale: 'fr' })?.body,
    ).toBe('0 tâche ouverte.');
  });

  it('German, including a rule and the status fallback', () => {
    expect(
      pushText({ ...common, type: 'status_moved', statusName: null, locale: 'de' })?.title,
    ).toBe('Asha hat Fix tap auf einen anderen Status gesetzt');
    expect(pushText({ ...common, type: 'completed', ruleName: 'Auto', locale: 'de' })).toEqual({
      title: 'Fix tap wurde erledigt',
      body: 'Regel „Auto“ · Home',
    });
    expect(
      pushText({ ...common, type: 'due_reminder', reminderKind: 'due_tomorrow', locale: 'de' })
        ?.title,
    ).toBe('Fix tap ist morgen fällig');
  });

  it('dates and times follow the language', () => {
    const ms = Date.UTC(2026, 11, 5, 9, 30);
    expect(formatDueText(ms, false, 'UTC')).toBe('5 Dec');
    expect(formatDueText(ms, false, 'UTC', 'de')).toBe('5. Dez.');
    expect(formatTime(ms, 'UTC')).toBe('9:30 AM');
    expect(formatTime(ms, 'UTC', 'de')).toBe('9:30');
    expect(formatTime(ms, 'UTC', 'hi')).toBe('9:30 am');
  });

  it('every language has every template with the same placeholders', () => {
    const forms = (v: PushStrings[keyof PushStrings]): string[] =>
      typeof v === 'string' ? [v] : Object.values(v as PluralForms).filter((x): x is string => !!x);
    for (const locale of LOCALES) {
      const t = PUSH_TEXT[locale];
      expect(Object.keys(t).sort(), locale).toEqual(Object.keys(PUSH_TEXT.en).sort());
      for (const key of Object.keys(PUSH_TEXT.en) as (keyof PushStrings)[]) {
        if (key === 'roles') continue;
        const want = placeholdersOf(forms(PUSH_TEXT.en[key]).join(' '));
        for (const form of forms(t[key]))
          expect(placeholdersOf(form), `${locale}.${key}`).toEqual(want);
      }
      for (const role of ['owner', 'member', 'viewer'] as const) expect(t.roles[role]).toBeTruthy();
    }
  });
});
