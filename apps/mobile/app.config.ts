/// <reference types="node" />
// Runs in Node when Expo reads the config (not in the app bundle).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Which Firebase project a build talks to (read when the app is bundled or prebuilt):
 *   dev  → karyavali-dev (the default)
 *   prod → karyavali-prod (only ever selected with APP_ENV=prod)
 *
 * Config files come from firebase-config/<env>/ (git-ignored), or from the paths in
 * GOOGLE_SERVICES_JSON / GOOGLE_SERVICE_INFO_PLIST (EAS file variables, CI).
 */
const APP_ENV = process.env.APP_ENV || 'dev';
if (APP_ENV !== 'dev' && APP_ENV !== 'prod') {
  throw new Error(`APP_ENV must be "dev" or "prod" (got "${APP_ENV}")`);
}

/** The web app's address (same as WEB_ORIGIN in src/lib/env.ts). */
const WEB_HOST = APP_ENV === 'prod' ? 'karyavali.web.app' : 'karyavali-dev.web.app';

/**
 * Android application id and iOS bundle id. One id for both environments: com.karyavali.app is
 * registered in karyavali-dev and karyavali-prod. Dev and prod builds are signed with different
 * keys, so one replaces the other only after an uninstall. A side-by-side `.dev` id would need
 * its own Firebase app registration and Maestro appId changes.
 */
const APP_ID = 'com.karyavali.app';

/**
 * EAS project @karanshah229/karyavali (EAS Build and EAS Update). Not a secret. EAS_PROJECT_ID
 * overrides it (another account, CI).
 */
const EAS_PROJECT_ID_DEFAULT = '1f07a46b-bee9-4d51-8321-3cc2a4cf8ed3';
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || EAS_PROJECT_ID_DEFAULT;

/**
 * EAS Update channel that builds made outside EAS (scripts/build-android-release.mjs) ask for.
 * EAS builds take the channel of their eas.json profile instead (development, dev or prod).
 */
const UPDATE_CHANNEL = APP_ENV === 'prod' ? 'prod' : 'dev';

/** iOS shows this with its question; Android's own question can't carry a text. */
const MICROPHONE_TEXT = 'Karyavali uses the microphone only while you record a voice note.';

/** Env vars that may hold the path of a Firebase config file (EAS "file" variables, CI). */
const FILE_ENV_VARS = {
  'google-services.json': 'GOOGLE_SERVICES_JSON',
  'GoogleService-Info.plist': 'GOOGLE_SERVICE_INFO_PLIST',
} as const;
type FirebaseFile = keyof typeof FILE_ENV_VARS;

/**
 * Commands that generate or build native projects need the Firebase files. Everything else
 * (expo start, expo-doctor, expo config, lint tooling) only warns, so the JS side keeps working
 * on a fresh clone before the files are in place.
 */
const NATIVE_COMMANDS = ['prebuild', 'run:android', 'run:ios', 'export:embed'];
const needsNativeFiles =
  process.env.EAS_BUILD === 'true' || process.argv.some((arg) => NATIVE_COMMANDS.includes(arg));

/** An Android build on EAS: its environment may hold only the Android file. */
const ANDROID_ON_EAS =
  process.env.EAS_BUILD === 'true' && process.env.EAS_BUILD_PLATFORM === 'android';

const warned = new Set<string>();

/** The env-provided path if that file exists, else firebase-config/<env>/<name>. */
function firebaseFile(name: FirebaseFile): string | undefined {
  const envVar = FILE_ENV_VARS[name];
  // Explicit property access (expo/no-dynamic-env-var).
  const fromEnv =
    name === 'google-services.json'
      ? process.env.GOOGLE_SERVICES_JSON
      : process.env.GOOGLE_SERVICE_INFO_PLIST;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const local = `./firebase-config/${APP_ENV}/${name}`;
  if (existsSync(path.resolve(__dirname, local))) return local;

  const message =
    `Missing Firebase config: apps/mobile/firebase-config/${APP_ENV}/${name}. ` +
    `Download it from the Firebase console (project karyavali-${APP_ENV}, app ${APP_ID}) or with ` +
    `\`firebase apps:sdkconfig --project karyavali-${APP_ENV}\`, or set ${envVar} to its path.`;
  const optional = ANDROID_ON_EAS && name === 'GoogleService-Info.plist';
  if (needsNativeFiles && !optional) throw new Error(message);
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`[app.config] ${message} Native builds will fail until it exists.`);
  }
  return undefined;
}

/**
 * Web app config from the Firebase console (public values, but kept with the other files in
 * firebase-config/). Only `expo start --web` and `build:web` need it.
 */
function firebaseWebConfig(): Record<string, unknown> | undefined {
  const file = path.resolve(__dirname, `firebase-config/${APP_ENV}/web.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_ENV === 'prod' ? 'Karyavali' : 'Karyavali Dev',
  slug: 'karyavali',
  scheme: 'karyavali',
  // Also the EAS Update runtime version (appVersion policy below): bump it on any native change.
  version: '0.8.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: APP_ID,
    supportsTablet: false,
    googleServicesFile: firebaseFile('GoogleService-Info.plist'),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    // Local builds only (keep above the last EAS build so a local APK installs over it). EAS builds
    // take the versionCode from EAS (eas.json appVersionSource remote).
    versionCode: 20,
    package: APP_ID,
    googleServicesFile: firebaseFile('google-services.json'),
    // Card-stack logo; sources in assets/brand/*.svg (render each to a 1024 px PNG).
    adaptiveIcon: {
      backgroundColor: '#0062C4',
      foregroundImage: './assets/images/adaptive-icon.png',
      monochromeImage: './assets/images/monochrome-icon.png',
    },
    // expo-contacts also adds WRITE_CONTACTS; Karyavali only reads the address book.
    // SYSTEM_ALERT_WINDOW comes from the Expo template; the app never draws over other apps.
    blockedPermissions: [
      'android.permission.WRITE_CONTACTS',
      'android.permission.SYSTEM_ALERT_WINDOW',
      // The O3 SIM country (TelephonyManager.getSimCountryIso) needs no permission (D1).
      'android.permission.READ_PHONE_STATE',
      // expo-media-library declares read access; "Save to device" only writes
      // (requestPermissionsAsync(true): WRITE_EXTERNAL_STORAGE up to Android 12, nothing after),
      // and photos and files are picked with the system picker. Play lists only what is used.
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    ],
    // Task links (https) open the app; the site confirms it in /.well-known/assetlinks.json.
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: WEB_HOST, pathPrefix: '/project' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    // Android 13+ push permission, asked only after the app says why (ux-spec O6, F6).
    permissions: ['android.permission.POST_NOTIFICATIONS'],
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFFFFF',
        image: './assets/images/splash-icon.png',
        imageWidth: 160,
        dark: { backgroundColor: '#0A0A0A', image: './assets/images/splash-icon.png' },
      },
    ],
    'expo-font',
    'expo-image',
    'expo-localization',
    [
      'expo-contacts',
      {
        contactsPermission:
          'Karyavali matches the phone numbers in your contacts so you can assign tasks to people you know. The names of contacts who use Karyavali are saved to your account, for you only, when you allow it.',
      },
    ],
    [
      'expo-image-picker',
      {
        // The photo library uses the system picker (no permission). Camera is asked on "Take photo".
        photosPermission: false,
        cameraPermission:
          'Karyavali uses the camera only when you take a profile photo or a photo to attach to a task.',
        // `false` would take RECORD_AUDIO away from the whole app, also from voice notes (KD-87).
        microphonePermission: MICROPHONE_TEXT,
      },
    ],
    [
      // KD-87 voice notes. Nothing records or plays while the app is in the background, so none of
      // the services Play asks a declaration for.
      'expo-audio',
      {
        microphonePermission: MICROPHONE_TEXT,
        enableBackgroundRecording: false,
        enableBackgroundPlayback: false,
      },
    ],
    // KD-87: plays videos (its screens come with slice 5), also only in the app.
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: false }],
    'expo-web-browser',
    [
      // T14 "Save to Photos" / "Save to device" (M2b). iOS asks for add-only access when saving;
      // Android 10+ saves to Pictures without reading the library, so no READ_MEDIA_* permissions.
      'expo-media-library',
      {
        photosPermission: false,
        savePhotosPermission: 'Karyavali saves the photos you choose to your library.',
        isAccessMediaLocationEnabled: false,
        granularPermissions: [],
      },
    ],
    [
      // Android date/time dialogs in the app's colours (design-tokens.md: primary, card,
      // foreground, muted-foreground; light / dark).
      '@react-native-community/datetimepicker',
      {
        android: {
          datePicker: {
            colorAccent: { light: '#0062C4', dark: '#4DA3FF' },
            colorControlActivated: { light: '#0062C4', dark: '#4DA3FF' },
            colorControlHighlight: { light: '#E6F0FB', dark: '#0F2740' },
            textColorPrimary: { light: '#0B1220', dark: '#F2F4F7' },
            textColorSecondary: { light: '#5B6472', dark: '#A0A7B4' },
            textColorPrimaryInverse: { light: '#FFFFFF', dark: '#04121F' },
            windowBackground: { light: '#FFFFFF', dark: '#1A1A1D' },
          },
          timePicker: {
            background: { light: '#FFFFFF', dark: '#1A1A1D' },
            headerBackground: { light: '#0062C4', dark: '#242428' },
            numbersBackgroundColor: { light: '#EEF0F3', dark: '#2A2B30' },
            numbersSelectorColor: { light: '#0062C4', dark: '#4DA3FF' },
            numbersTextColor: { light: '#0B1220', dark: '#F2F4F7' },
            numbersInnerTextColor: { light: '#5B6472', dark: '#A0A7B4' },
          },
        },
      },
    ],
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/messaging',
    // org.gradle.jvmargs with 4 GB heap and 1 GB metaspace (D8 Metaspace OOM otherwise).
    './plugins/with-gradle-jvm-args',
    // Release builds use the upload key from the environment (prod), else the debug keystore.
    './plugins/with-release-signing',
    // T11: WhatsApp installed check (Android <queries>, iOS LSApplicationQueriesSchemes).
    './plugins/with-whatsapp-queries',
    [
      'expo-build-properties',
      {
        // React Native Firebase v27 uses the SPM-only Firebase Apple SDK 13+, which needs
        // dynamic frameworks (static linkage makes `pod install` fail).
        ios: { useFrameworks: 'dynamic' },
        android: {
          // RNFB v27 pulls Firebase BoM 35 (Kotlin metadata 2.4); RN's default Kotlin 2.2
          // compiler cannot read it, 2.3 can.
          kotlinVersion: '2.3.21',
        },
      },
    ],
  ],
  // One static page; Firebase Hosting sends every path to it (.ai/engineering/web.md).
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/images/icon.png',
  },
  // Over-the-air updates (EAS Update). A build gets an update only when the update's channel and
  // runtime version match its own. Runtime version = `version` above (appVersion policy), so bump
  // `version` whenever native code changes (native library, Expo SDK, config plugin, permission).
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    // Builds made outside EAS (local Gradle) ask for this channel; EAS builds replace it with
    // their profile's channel.
    requestHeaders: { 'expo-channel-name': UPDATE_CHANNEL },
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  experiments: {
    typedRoutes: true,
  },
  extra: {
    ...config.extra,
    eas: { ...config.extra?.eas, projectId: EAS_PROJECT_ID },
    appEnv: APP_ENV,
    // KD-67: raise by 1 in a release that carries a critical fix (what counts as critical:
    // .ai/process/play-store.md, Release track). Phones on a lower number get the "Update ready"
    // sheet. Never lower it.
    criticalUpdate: 2,
    firebaseWeb: firebaseWebConfig(),
  },
});
