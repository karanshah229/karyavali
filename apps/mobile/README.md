# Karyavali mobile app

Expo SDK 58 · React Native 0.88 (New Architecture) · Expo Router (typed routes) · dev client ·
NativeWind 4 + React Native Reusables · React Native Firebase 27 · Jest (jest-expo) + RNTL.

An independent npm project: run every command from `apps/mobile/`.

## Commands

| Command                              | What it does                                                         |
| ------------------------------------ | -------------------------------------------------------------------- |
| `npm start`                          | Metro for the dev client                                             |
| `npm run android` / `npm run ios`    | Build and run the dev client locally                                 |
| `npm run typecheck`                  | `tsc --noEmit` (strict)                                              |
| `npm run lint`                       | ESLint flat config (expo, react-native-a11y, import order, prettier) |
| `npm test` / `npm run test:coverage` | Jest; coverage goes to `coverage/lcov.info`                          |
| `npm run doctor`                     | expo-doctor                                                          |
| `npm run theme:css`                  | Regenerates `global.css` from `src/theme/tokens.ts`                  |
| `npm run check`                      | typecheck + lint + test                                              |
| `npm run build:android:release`      | release APK (arm64-v8a, x86_64), debug-keystore, dev                 |
| `npm run build:android:prod`         | Local prod APK, upload key (see [Prod builds](#prod-builds-karyavali-prod)) |
| `npm run build:eas:dev`              | EAS Build: dev APK (see [EAS builds](#eas-builds))                   |
| `npm run build:eas:prod-apk`         | EAS Build: prod APK to sideload                                      |
| `npm run build:eas:prod`             | EAS Build: prod app bundle (AAB) for Play                            |
| `npm run update:dev` / `update:prod` | Over-the-air update (see [Over-the-air updates](#over-the-air-updates)) |
| `npm run countries`                  | Regenerates `src/lib/countries.data.ts` from libphonenumber-js       |
| `npm run perf:contacts`              | What the contact lists cost with 500, 1,000 and 2,000 contacts       |
| `npm run test-contacts -- add 2000`  | Puts generated contacts on the development phone; `remove` takes exactly those off again |

## Environments and Firebase config

`APP_ENV` (read by `app.config.ts`) picks the Firebase project: `dev` → `karyavali-dev` (default),
`prod` → `karyavali-prod` (only with `APP_ENV=prod`, never implicit).

Native config files live in `firebase-config/<env>/google-services.json` and
`GoogleService-Info.plist` (git-ignored). `GOOGLE_SERVICES_JSON` / `GOOGLE_SERVICE_INFO_PLIST`
override the paths (EAS file variables, see [EAS builds](#eas-builds); CI). When a file is missing, `expo start`, lint and tests
still work (with a warning); `expo prebuild` / `expo run:*` stop with a message naming the file.

**App id:** `com.karyavali.app` for both environments (it is the app registered in
`karyavali-dev`). A side-by-side `.dev` variant is not needed while only dev exists; add one with
its own Firebase app registration when a prod project is created.

## Layout

| Path                    | Contents                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/`              | Routes only. `(auth)` Welcome → Phone → Code → Your profile; `(app)/(tabs)` My Tasks · Projects · Search; `(app)/profile`                                                |
| `src/features/<slice>/` | Screens and slice code: auth, onboarding, contacts, projects, tasks, inbox (M2), profile, search                                                                         |
| `src/components/ui/`    | React Native Reusables primitives (added with the RNR CLI, then adapted to the tokens and 48 dp targets) plus `sheet` (@gorhom/bottom-sheet) and `toast` (sonner-native) |
| `src/theme/`            | Design tokens (source of truth), colour/contrast utilities, navigation theme                                                                                             |
| `src/lib/`              | Firebase wrappers (lazy, Firestore persistence on), env, phone                                                                                                           |
| `src/stores/`           | zustand stores: auth (stubbed signed out until wave 2), theme preference                                                                                                 |

`@/` maps to `src/`. `@karyavali/shared` maps to `../../packages/shared/src` (tsconfig paths, Metro
`watchFolders` + `extraNodeModules`, Jest `moduleNameMapper`).

## Android build on Windows

`npm run build:android:release` (scripts/build-android-release.mjs) does all of the below per
command, without touching global settings, and prints the APK path
(`android/app/build/outputs/apk/release/app-release.apk`). `plugins/with-gradle-jvm-args.js`
writes the metaspace setting into `gradle.properties` on every prebuild. Manual steps:

`android/` is generated (`npx expo prebuild --platform android --clean`) and git-ignored. From Git
Bash in `apps/mobile/`:

```bash
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
# The SDK's CMake 3.22 ninja fails on reanimated's long paths; use Visual Studio's CMake/ninja.
VSCM="/c/Program Files/Microsoft Visual Studio/18/Community/Common7/IDE/CommonExtensions/Microsoft/CMake"
export PATH="$VSCM/Ninja:$PATH"
echo "cmake.dir=C:/Program Files/Microsoft Visual Studio/18/Community/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake" > android/local.properties
# The JDK fails with "Unable to establish loopback connection" under the 8.3 temp path.
mkdir -p android/.jtmp && export JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=$(cygpath -w "$PWD/android/.jtmp")"
# The generated 512 MB metaspace runs out (D8 OutOfMemoryError: Metaspace); raise it per command.
(cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a "-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m" )  # never run gradlew --stop: it kills other projects' builds
```

Use `assembleRelease` for a standalone APK (signed with the debug keystore, so it only works
against dev).

## Build caches

The local release builds (`build:android:release`, `build:android:prod`, `build:android:prod:aab`)
reuse results of earlier builds, also from other worktrees. Everything sits in
`~/.karyavali/build-cache`; no global Gradle, Java or PATH setting changes, and other projects'
builds are not affected (`scripts/build-cache.mjs`, `scripts/build-cache.init.gradle`).

| Cache | Folder | Reuses | Size limit |
|---|---|---|---|
| Gradle build cache | `gradle/` | compiled Kotlin and Java, resources, code shrinking | 5 GB, oldest results go first; unused ones after 7 days |
| ccache (optional) | `ccache/` | compiled C++ | 5 GB, set in ccache |

Prod bundle on the owner's laptop, December 2026: repeat 27.5 → 13.5 minutes, new worktree 41 → 23,
empty caches 50 → 49. The caches took about 600 MB.

- **Clear them:** delete `~/.karyavali/build-cache` while no build runs. The next build is slower and
  fills it again. Don't delete `~/.karyavali` itself: it holds the upload key.
- **Turn them off** for one build: `KARYAVALI_BUILD_CACHE=off` (or `gradle` / `ccache` to keep only
  that one).
- **Always made new, never stored:** the JavaScript bundle, the app settings and the update resources
  (`scripts/always-fresh.init.gradle`).
- **Without ccache** the build works the same, only the C++ part takes longer.
- **ccache leaves out** `react-native-reanimated` and `react-native-worklets`: CMake writes the
  worktree's path into their precompiled headers, so they never match from another worktree, and a
  miss costs more than compiling without ccache.
- C++ results are tied to the Gradle home folder (`GRADLE_USER_HOME`), because the compiler reads
  headers from it. After moving that folder the first build fills ccache again.

**The clean step** (`prebuild --clean`) deletes and remakes `android/`:

| Build | Clean step |
|---|---|
| Prod (APK and bundle) | Always. `--no-prebuild` is refused. |
| Dev | Skipped when nothing it depends on has changed since `android/` was made. `--clean` runs it in any case. |

A dev build compares `app.config.ts`, `plugins/`, `assets/`, `modules/`, the dev Firebase files,
`package.json` and the lock file, npm's list of installed packages, the Node version, the environment
variables the config reads, the build scripts, and the generated files in `android/`
(`scripts/android-prebuild.mjs`). If one differs, is missing or can't be read, or `android/` was made
for prod, the clean step runs; the log says why. It doesn't notice files changed by hand inside
`node_modules`: use `--clean` after that.

Dev APK on the same laptop, 28 December 2026: with the clean step 10 minutes, without it 2.5.

**The finished file is checked** (`scripts/check-android-app.mjs`): the build fails when the Firebase
project, web address, update channel or name belong to the other environment. By hand:
`node scripts/check-android-app.mjs <file.apk or file.aab> dev` (or `prod`).

**Install ccache** (Windows): download `ccache-<version>-windows-x86_64.zip` and its `.minisig` from
the [official releases](https://github.com/ccache/ccache/releases), check the signature with the
public key on [ccache.dev](https://ccache.dev/download.html), and put `ccache.exe` in
`~/.karyavali/tools/ccache/` (or point `KARYAVALI_CCACHE` at it). Keep it off the PATH: React Native
uses any ccache it finds there, without these settings. Measured with 4.14.4.

**Time a build:** `node scripts/time-android-build.mjs --label <name> --out <folder>` saves the time of
each part and what else the laptop was doing; the options are at the top of the script.

## Prod builds (karyavali-prod)

`npm run build:android:prod` runs `prebuild --clean` with `APP_ENV=prod` and signs the APK with the
upload key. Output: `build/karyavali-prod-<version>.apk` (git-ignored).
`npm run build:android:prod:aab` builds the same as an App Bundle, a local fallback: the Play
bundle normally comes from EAS (`npm run build:eas:prod`, [EAS builds](#eas-builds);
.ai/process/play-store.md).

It needs, outside the repository:

| File | Contents |
|---|---|
| `firebase-config/prod/google-services.json`, `GoogleService-Info.plist` | `firebase apps:sdkconfig ANDROID|IOS <appId> --project karyavali-prod` (git-ignored) |
| `~/.karyavali/karyavali-release.jks` | The upload key (PKCS12, alias `karyavali`). Back it up: a lost key means testers must uninstall to update. |
| `~/.karyavali/release-signing.properties` | `KARYAVALI_UPLOAD_STORE_FILE`, `KARYAVALI_UPLOAD_KEY_ALIAS`, `KARYAVALI_UPLOAD_STORE_PASSWORD`, `KARYAVALI_UPLOAD_KEY_PASSWORD` (or point `KARYAVALI_SIGNING_PROPERTIES` at another file) |

`plugins/with-release-signing.js` reads those variables in `app/build.gradle`; without them release
builds fall back to the debug keystore. Dev and prod share the id `com.karyavali.app` but not the
signing key, so a phone switches between them only after an uninstall. The next dev build notices that
`android/` was made for prod and remakes it.

Deploy backend changes to prod only after the gates pass: `firebase deploy --project karyavali-prod`
from the repository root (alias `prod` in `.firebaserc`).

## EAS builds

EAS project: `@karanshah229/karyavali` (id `1f07a46b-bee9-4d51-8321-3cc2a4cf8ed3`, in `app.config.ts`;
Expo Free plan). The local builds above still work and stay the fallback.

| Profile (`eas.json`) | Command | Output | Firebase | Signed with | Update channel |
|---|---|---|---|---|---|
| `development` | `npx eas build -p android --profile development` | dev client APK | karyavali-dev | debug key | `development` |
| `dev` | `npm run build:eas:dev` | release APK | karyavali-dev | debug key | `dev` |
| `prod-apk` | `npm run build:eas:prod-apk` | phones-only APK to sideload (arm64, about 25 MB, like `build:android:prod -- --phone`) | karyavali-prod | upload key | `prod` |
| `prod` | `npm run build:eas:prod` | app bundle (AAB) for Play | karyavali-prod | upload key | `prod` |

- **Firebase files.** `firebase-config/` is git-ignored, so EAS can't see it. The files are EAS
  "file" environment variables (visibility secret): `GOOGLE_SERVICES_JSON` and
  `GOOGLE_SERVICE_INFO_PLIST`, the dev files in the `development` and `preview` environments, the
  prod files in `production`. The profiles map to them (`development` → development, `dev` →
  preview, `prod-apk` and `prod` → production). To replace one:
  `npx eas env:set --name GOOGLE_SERVICES_JSON --type file --value firebase-config/prod/google-services.json --visibility secret --environment production`.
- **Signing.** EAS remote credentials for `com.karyavali.app` hold the same two keys as the local
  builds, so phones and Firebase see no difference: `upload-key` (default; the upload key from
  `~/.karyavali`, SHA-1 `B0:F2:FA:B4:…:31:43`) for `prod-apk` and `prod`, and `debug-key` (the
  standard React Native debug keystore, SHA-1 `5E:8F:16:06:…:F6:25`, registered in karyavali-dev)
  for `development` and `dev`. Each profile picks its key with `keystoreName`. See them with
  `npx eas credentials -p android`.
- **versionCode.** EAS keeps it (`appVersionSource: remote`); `prod-apk` and `prod` add one on every
  build. It started at 10 (0.7.0), after the local builds' 1–9; `android.versionCode` in
  `app.config.ts` is for local builds only. Check it with `npx eas build:version:get -p android`.
- **Node.** Every profile extends `base`, which pins Node 24.12 on the builder: the EAS default
  (Node 22, npm 10) rejects this lockfile (`npm ci`: "Missing: typescript@5.9.3"), and the
  Firebase JS SDK asks for Node 24.12 or later.
- **Download.** The build page on expo.dev has the file and an install QR code;
  `npx eas build:list -p android` lists them.
- **Check the signer** before handing out an APK:
  `apksigner verify --print-certs <file>.apk` (Android SDK build-tools) shows the SHA-1.

## Over-the-air updates

JavaScript, styles and images can reach installed apps through EAS Update, with no new APK. Native
changes still need a new build.

| Command | Channel | Builds that get it |
|---|---|---|
| `npm run update:dev -- --message "<what changed>"` | `dev` | EAS `dev` APKs and local dev builds (`build:android:release`) |
| `npm run update:prod -- --message "<what changed>"` | `prod` | EAS `prod-apk` / `prod` builds and local prod builds (`build:android:prod`) |

The `development` profile has its own channel (`development`); a dev client loads updates from its
menu, not at startup.

- **Who gets an update.** A build gets an update only when the update's channel and runtime version
  match the build's. The runtime version is `version` in `app.config.ts` (the `appVersion` policy).
  EAS builds take the channel from their profile; local builds ask for `dev` or `prod` from
  `APP_ENV` (`updates.requestHeaders` in `app.config.ts`).
- **Native changes.** Bump `version` whenever native code changes: a new native library, an Expo
  SDK upgrade, a config plugin, a permission, `app.config.ts` fields that end up in the native
  project. Installed builds then never get an update they can't run.
- **When it applies.** A release build checks at launch, downloads in the background and uses the
  update from the next cold start. Seeing it can take two cold starts. An update marked critical
  (`extra.criticalUpdate` in `app.config.ts`) also shows the "Update ready" sheet in the running app
  (KD-67; when to raise the number: `.ai/process/play-store.md`, Release track).
- **Why the scripts.** `eas update` bundles on this machine and bakes `app.config.ts` into the
  update (`extra.appEnv` picks the Firebase project in the JavaScript), and that file defaults to
  dev. `scripts/eas-update.mjs` sets `APP_ENV`, the channel and the EAS environment together, so a
  prod update never carries dev config. Don't run plain `eas update`.
- **Newest wins.** A build runs whichever is newer, its own bundle or the newest update for its
  channel and runtime. A dev update published after a local dev build replaces that build's
  JavaScript at the next cold start (keep this in mind for Maestro runs on dev 0.7.x builds).
- **Roll back.** `npx eas update:republish --group <older group id>` or
  `npx eas update:roll-back-to-embedded --channel <channel> --runtime-version <version>`; list
  updates with `npx eas update:list --branch <channel>`.
- **Cost.** Free on the Expo Free plan (1,000 monthly active users for updates, plus the Free
  plan's monthly build allowance); see expo.dev/pricing.
- **Which builds can update.** Builds that include `expo-updates`: 0.7.0 and later. 0.6.x and
  earlier never update over the air.
- **Web** is not affected: the web app is released with `build:web` and Hosting as before.

### Release steps

1. Gates pass (`npm run check`, device pass, web checks as usual).
2. Critical fix (`.ai/process/play-store.md`, Release track): raise `extra.criticalUpdate` in
   `app.config.ts` by 1 and commit it.
3. JavaScript-only change for a version that is already installed: `npm run update:prod -- --message "<version, tickets>"`.
   Check it on a phone with the prod build first: two cold starts.
4. Native change (or a new version): bump `version` in `app.config.ts` and `package.json`, then
   `npm run build:eas:prod-apk` (APK for the circle) and, for Play, `npm run build:eas:prod`.
   Check the signer SHA-1, install, then hand the APK out as before.

## M0 features (wave 2)

- Session: `src/features/session` (onAuthStateChanged, pid claim with backoff, people doc, setup error + retry).
- Onboarding: Welcome, Phone (country sheet, as-you-type, E.164 via @karyavali/shared), Code (6 boxes, autofill, Android SMS auto-retrieval, resend), Your profile (name, photo uploaded to Storage avatars/<pid>/avatar.jpg).
- Shell: My Tasks (empty), Projects (live list, Personal project), Search (placeholder), Profile and settings, Edit profile, People, Add by phone number, Appearance, About.
- Strings: `src/i18n/en.ts`. Test ids: `src/constants/test-ids.ts` (`<screen>.<element>`).
- Persisted stores use AsyncStorage (`src/lib/persist.ts` explains why not MMKV).

## M1 board (mobile-board)

- Data layer: `src/data/` (live offline-first Firestore hooks + mutations on the shared write contracts). API: `src/data/README.md`.
- Projects tab: J1 Projects (pinned, archived row), J2 New project (`/new-project`, sheet), J3 Project screen (`/project/[projectId]`: Board and List views, chips, in-project search, J4 Filter and sort), J5 settings, J6 Statuses + J7 sheet, J8 Tags, J9 Archived tasks, J10 Deleted tasks (`/project/[projectId]/{settings,statuses,tags,archived,deleted}`), J11 `/archived-projects`.
- Board drag: gesture-handler long-press pan + Reanimated on the UI thread (lift 300 ms, auto page at the edges after 400 ms, auto scroll, drop indicator, haptics); release without moving opens the card menu; "Move to…" and screen-reader custom actions are the non-drag path (WCAG 2.5.7).
- T2 Quick add: `openQuickAdd({ projectId?, columnId? })` / `<QuickAddFab />` from `@/features/quick-add`; the sheet host is mounted in `(app)/_layout.tsx`.
- Strings live in feature-local `strings.ts` (board, projects, quick-add); test ids in the "M1 board" section of `src/constants/test-ids.ts`.
