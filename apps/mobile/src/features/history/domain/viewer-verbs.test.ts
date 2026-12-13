import { projectHistorySentence } from '@/features/members/domain/project-history';
import { useLocaleStore } from '@/i18n';

import { eventSentences, type HistoryEvent, type SentenceContext } from './history-sentences';
import { parseViewerVerbs, viewerVerb, viewerVerbTemplate } from './viewer-verbs';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

const ctx: SentenceContext = {
  viewerId: 'me',
  nameOf: (id) => ({ amit: 'Amit' })[id] ?? null,
  columns: [],
  tags: {},
  nowMs: 0,
};

const ev = (actorId: string): HistoryEvent => ({
  id: 'e1',
  atMs: 0,
  actorId,
  actorKind: 'user',
  type: 'task_created',
  field: null,
  old: null,
  new: null,
  meta: null,
});

const text = (actorId: string) => eventSentences(ev(actorId), ctx).map((s) => s.text);

describe('viewer verbs', () => {
  it('parses and swaps the leading verb only', () => {
    expect(parseViewerVerbs('a=avez|est=êtes|bad')).toEqual([
      ['est', 'êtes'],
      ['a', 'avez'],
    ]);
    expect(viewerVerb('a créé', 'a=avez')).toBe('avez créé');
    expect(viewerVerb('ajouté', 'a=avez')).toBe('ajouté');
    expect(viewerVerb('a créé', '')).toBe('a créé');
    expect(viewerVerbTemplate('{actor} hat {name} entfernt', 'hat=hast')).toBe(
      '{actor} hast {name} entfernt',
    );
  });

  it('keeps English as is', () => {
    expect(text('me')).toEqual(['You created this task']);
    expect(text('amit')).toEqual(['Amit created this task']);
  });

  it('uses the "you" verb in French and German, and the ने form in Hindi', () => {
    useLocaleStore.setState({ locale: 'fr' });
    expect(text('me')).toEqual(['Vous avez créé cette tâche']);
    expect(text('amit')).toEqual(['Amit a créé cette tâche']);
    useLocaleStore.setState({ locale: 'de' });
    expect(text('me')).toEqual(['Du hast diese Aufgabe erstellt']);
    expect(text('amit')).toEqual(['Amit hat diese Aufgabe erstellt']);
    useLocaleStore.setState({ locale: 'hi' });
    expect(text('me')).toEqual(['आप ने यह काम बनाया']);
  });

  it('applies to project History too', () => {
    useLocaleStore.setState({ locale: 'de' });
    const s = projectHistorySentence(
      { id: 'p1', type: 'member_removed', actorId: 'me', old: 'amit', new: null, meta: null },
      { viewerId: 'me', nameOf: (id) => ({ amit: 'Amit' })[id] ?? null },
    );
    expect(s?.text).toBe('Du hast Amit entfernt');
  });
});
