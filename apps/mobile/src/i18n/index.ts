import { en } from './en';

/** Current dictionary. Only English until localisation is in scope. */
export const S = en;

/** Fills `{name}` placeholders: fmt('Sent to {phone}.', { phone }) */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}
