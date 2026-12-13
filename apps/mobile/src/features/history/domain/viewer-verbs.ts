import type { SentencePart } from './history-sentences';

/**
 * History sentences start with the person ("{actor} created this task"). English uses the same verb
 * for "You" and "Amit"; French and German do not ("Vous avez" / "Amit a", "Du hast" / "Amit hat").
 * A translation lists the swaps in `historyStrings.youVerbs` as "a=avez|est=êtes"; the first word
 * after the person is swapped when the person is the reader. English leaves it empty.
 */
export function parseViewerVerbs(spec: string): [string, string][] {
  return spec
    .split('|')
    .map((pair) => pair.split('='))
    .filter((p): p is [string, string] => p.length === 2 && !!p[0] && !!p[1])
    .map(([from, to]) => [from.trim(), to.trim()] as [string, string])
    .sort((a, b) => b[0].length - a[0].length);
}

/** Swaps the leading verb of `text` ("a créé…" → "avez créé…"); unchanged when none matches. */
export function viewerVerb(text: string, spec: string): string {
  if (!spec) return text;
  for (const [from, to] of parseViewerVerbs(spec)) {
    if (text === from || text.startsWith(`${from} `)) return to + text.slice(from.length);
  }
  return text;
}

/** The same for sentence parts (the first part, when it is plain text). */
export function viewerVerbParts(parts: SentencePart[], spec: string): SentencePart[] {
  const [first, ...rest] = parts;
  if (!spec || !first || first.bold) return parts;
  const text = viewerVerb(first.text, spec);
  return text === first.text ? parts : [{ ...first, text }, ...rest];
}

/** For whole templates ("{actor} a ajouté {name}"): swaps the verb right after `{actor}`. */
export function viewerVerbTemplate(template: string, spec: string): string {
  const mark = '{actor} ';
  const at = template.indexOf(mark);
  if (!spec || at < 0) return template;
  const head = template.slice(0, at + mark.length);
  return head + viewerVerb(template.slice(at + mark.length), spec);
}
