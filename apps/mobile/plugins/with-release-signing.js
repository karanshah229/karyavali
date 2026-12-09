// Expo config plugin: signs release builds with the Karyavali upload key when its details are in
// the environment, and falls back to the debug keystore otherwise (dev release APKs keep working).
//
//   KARYAVALI_UPLOAD_STORE_FILE      absolute path to the .jks (kept outside the repository)
//   KARYAVALI_UPLOAD_KEY_ALIAS
//   KARYAVALI_UPLOAD_STORE_PASSWORD
//   KARYAVALI_UPLOAD_KEY_PASSWORD
//
// scripts/build-android-release.mjs --prod loads these from a local properties file.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// karyavali: release signing';

const SIGNING_BLOCK = `
        release {
            ${MARKER}
            if (System.getenv('KARYAVALI_UPLOAD_STORE_FILE')) {
                storeFile file(System.getenv('KARYAVALI_UPLOAD_STORE_FILE'))
                storePassword System.getenv('KARYAVALI_UPLOAD_STORE_PASSWORD')
                keyAlias System.getenv('KARYAVALI_UPLOAD_KEY_ALIAS')
                keyPassword System.getenv('KARYAVALI_UPLOAD_KEY_PASSWORD')
            }
        }`;

const RELEASE_SIGNING =
  "signingConfig System.getenv('KARYAVALI_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug";

/** @param {string} gradle */
function applySigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;

  // 1. Add a release signing config after the debug one.
  const debugConfig = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
  if (!debugConfig.test(gradle)) {
    throw new Error('[with-release-signing] signingConfigs.debug not found in app/build.gradle');
  }
  let out = gradle.replace(debugConfig, `$1${SIGNING_BLOCK}`);

  // 2. Point buildTypes.release at it (the template signs release builds with the debug key).
  const releaseType =
    /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!releaseType.test(out)) {
    throw new Error('[with-release-signing] buildTypes.release signingConfig not found');
  }
  out = out.replace(releaseType, `$1${RELEASE_SIGNING}`);
  return out;
}

/** @type {import('expo/config-plugins').ConfigPlugin} */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('[with-release-signing] only Groovy build.gradle is supported');
    }
    cfg.modResults.contents = applySigning(cfg.modResults.contents);
    return cfg;
  });
};

module.exports.applySigning = applySigning;
