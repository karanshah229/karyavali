/**
 * External pages. TODO(orchestrator): Terms and Privacy Policy pages do not exist yet; these point
 * at the repository until real URLs are decided.
 */
export const LINKS = {
  sourceCode: 'https://github.com/karanshah229/karyavali',
  terms: 'https://github.com/karanshah229/karyavali/blob/main/TERMS.md',
  privacy: 'https://github.com/karanshah229/karyavali/blob/main/PRIVACY.md',
  /**
   * {appLink} in invite messages (ux-spec 12.13, decisions-log 2026-12-05): configurable; the
   * GitHub releases page until a store landing domain exists. No token in it.
   */
  appLink: 'https://github.com/karanshah229/karyavali/releases',
} as const;
