import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_TEMPLATE_TEXT,
  BUILT_IN_TEMPLATES,
  BUILTIN_SHARE_TEMPLATE_TEXT,
  BUILTIN_SHARE_TEMPLATES,
  builtInTemplate,
  builtInTemplates,
  builtinShareTemplate,
  builtinShareTemplates,
  LIMITS,
  placeholdersOf,
  renderShareTemplate,
  TEMPLATE_LIMITS,
  UNTRANSLATED_TEMPLATE_TEXT,
  type StarterTask,
} from '../src';

const LANGS = ['hi', 'fr', 'de'] as const;

function starterTexts(s: StarterTask): string[] {
  return [s.title, ...s.checklist, ...s.subtasks.flatMap(starterTexts)];
}

/** Every user-visible string of the English built-ins. */
const englishTexts = new Set(
  BUILT_IN_TEMPLATES.flatMap((t) => [
    t.name,
    t.subtitle,
    ...t.columns.map((c) => c.name),
    ...t.tags.map((g) => g.name),
    ...t.fieldDefs.flatMap((f) => [f.name, ...f.options.map((o) => o.name)]),
    ...t.starterTasks.flatMap(starterTexts),
  ]),
);

describe('built-in project templates in every language (D16)', () => {
  it('English is unchanged by default', () => {
    expect(builtInTemplates()).toEqual(BUILT_IN_TEMPLATES);
    expect(builtInTemplate('trip')).toEqual(BUILT_IN_TEMPLATES[1]);
  });

  it.each(LANGS)('%s translates every string and no unknown ones', (lang) => {
    const dict = BUILT_IN_TEMPLATE_TEXT[lang];
    for (const text of englishTexts) {
      if (UNTRANSLATED_TEMPLATE_TEXT.includes(text)) continue;
      expect(dict[text], `${lang}: "${text}"`).toBeTruthy();
    }
    for (const key of Object.keys(dict)) expect(englishTexts.has(key), key).toBe(true);
  });

  it.each(LANGS)('%s keeps ids, categories and limits', (lang) => {
    for (const t of builtInTemplates(lang)) {
      const en = BUILT_IN_TEMPLATES.find((b) => b.key === t.key)!;
      expect(t.name.length).toBeLessThanOrEqual(TEMPLATE_LIMITS.name);
      expect(t.columns.map((c) => [c.id, c.category])).toEqual(
        en.columns.map((c) => [c.id, c.category]),
      );
      expect(t.tags.map((g) => g.id)).toEqual(en.tags.map((g) => g.id));
      for (const g of t.tags) expect(g.name.length).toBeLessThanOrEqual(LIMITS.tagName);
      expect(t.fieldDefs.map((f) => f.id)).toEqual(en.fieldDefs.map((f) => f.id));
      expect(t.starterTasks).toHaveLength(en.starterTasks.length);
    }
  });

  it('gives the creator language text', () => {
    const trip = builtInTemplate('trip', 'fr')!;
    expect(trip.name).toBe('Voyage');
    expect(trip.columns.map((c) => c.name)).toEqual(['Idées', 'Organisation', 'Réservé']);
    expect(trip.starterTasks[3]?.checklist).toEqual(['Chargeurs', 'Médicaments', 'Documents']);
    expect(builtInTemplate('home', 'de')!.columns.map((c) => c.name)).toEqual([
      'Offen',
      'In Arbeit',
      'Erledigt',
    ]);
    expect(builtInTemplate('software', 'hi')!.fieldDefs[0]?.options[0]?.name).toBe('Android');
    expect(builtInTemplate('nope', 'hi')).toBeNull();
  });
});

describe('built-in WhatsApp templates in every language (D16)', () => {
  it('English is unchanged by default', () => {
    expect(builtinShareTemplates()).toEqual(BUILTIN_SHARE_TEMPLATES);
  });

  it.each(LANGS)('%s has every built-in with the same variables', (lang) => {
    const list = builtinShareTemplates(lang);
    expect(list.map((t) => t.id)).toEqual(BUILTIN_SHARE_TEMPLATES.map((t) => t.id));
    for (const t of list) {
      const en = BUILTIN_SHARE_TEMPLATES.find((b) => b.id === t.id)!;
      expect(BUILTIN_SHARE_TEMPLATE_TEXT[lang][t.id].name).toBe(t.name);
      expect(t.name).not.toBe(en.name);
      expect(placeholdersOf(t.body)).toEqual(placeholdersOf(en.body));
    }
  });

  it('renders a translated body with the same line rules', () => {
    const body = builtinShareTemplate('builtin_detailed', 'de')!.body;
    expect(renderShareTemplate(body, { title: 'Router kaufen', due: 'Fr. 5. Dez.' })).toBe(
      ['*Router kaufen*', 'Fällig: Fr. 5. Dez.'].join('\n'),
    );
  });
});
