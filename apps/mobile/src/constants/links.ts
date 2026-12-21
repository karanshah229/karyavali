import { WEB_ORIGIN } from '@/lib/env';

/**
 * External pages. Terms, Privacy Policy and account deletion are static pages served with the web
 * app (apps/mobile/public/*.html, firebase.json rewrites); Google Play lists the prod ones
 * (.ai/process/play-store.md).
 */
export const LINKS = {
  sourceCode: 'https://github.com/karanshah229/karyavali',
  terms: `${WEB_ORIGIN}/terms`,
  privacy: `${WEB_ORIGIN}/privacy`,
  /**
   * {appLink} in invite messages (ux-spec 12.13, decisions-log 2026-12-05): configurable; the
   * GitHub releases page until a store landing domain exists. No token in it.
   */
  appLink: 'https://github.com/karanshah229/karyavali/releases',
} as const;
