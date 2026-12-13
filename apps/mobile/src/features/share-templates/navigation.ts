import type { Href } from 'expo-router';

/** P15 WhatsApp templates, inside P1's stack (F-4d ix). */
export function shareTemplatesHref(): Href {
  return '/profile/share-templates' as Href;
}

/** P16 for a template (built-in: read-only), or a new one (`new`, optionally a copy of `from`). */
export function shareTemplateHref(templateId: string, from?: string | null): Href {
  const q = from ? `?from=${encodeURIComponent(from)}` : '';
  return `/profile/share-templates/${encodeURIComponent(templateId)}${q}` as Href;
}

export const NEW_TEMPLATE_ID = 'new';
