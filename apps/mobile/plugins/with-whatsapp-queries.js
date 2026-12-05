// Expo config plugin: lets the app check whether WhatsApp is installed (T11 Share on WhatsApp,
// ux-spec 12.6). Android 11+ package visibility needs <queries> for WhatsApp, WhatsApp Business
// and the whatsapp:// scheme; iOS needs the scheme in LSApplicationQueriesSchemes.
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const PACKAGES = ['com.whatsapp', 'com.whatsapp.w4b'];
const SCHEME = 'whatsapp';

/** @type {import('expo/config-plugins').ConfigPlugin} */
module.exports = function withWhatsAppQueries(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const queries = (manifest.queries = manifest.queries || []);
    if (queries.length === 0) queries.push({});
    const q = queries[0];
    q.package = q.package || [];
    for (const name of PACKAGES) {
      if (!q.package.some((p) => p.$ && p.$['android:name'] === name)) {
        q.package.push({ $: { 'android:name': name } });
      }
    }
    q.intent = q.intent || [];
    const hasScheme = q.intent.some((i) =>
      (i.data || []).some((d) => d.$ && d.$['android:scheme'] === SCHEME),
    );
    if (!hasScheme) {
      q.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        data: [{ $: { 'android:scheme': SCHEME } }],
      });
    }
    return cfg;
  });
  return withInfoPlist(config, (cfg) => {
    const schemes = new Set(cfg.modResults.LSApplicationQueriesSchemes || []);
    schemes.add(SCHEME);
    cfg.modResults.LSApplicationQueriesSchemes = [...schemes];
    return cfg;
  });
};
