# Maestro E2E, screenshots and device accessibility

Everything runs from `apps/mobile/`. Three commands (quality gates in `.ai/engineering/m0-plan.md`):

| Command | What it does |
|---|---|
| `npm run e2e` | Maestro flows in `maestro/flows/` (tagged), artifacts in `maestro/artifacts/e2e-*` |
| `npm run screenshots` | Screen tour in light, dark and 200% font; pixel-diff against `maestro/screenshots/baseline/<device>/` |
| `npm run screenshots:approve` | Copies `current/` → `baseline/` (then commit the baseline) |
| `npm run a11y:android` | Screen tour at font scale 1.0 and 2.0; uiautomator checks; report in `maestro/artifacts/a11y-*` |

Each takes a target:

| Option | Target |
|---|---|
| (none) | The only attached physical phone. Takes the shared phone lock first |
| `--emulator` | The `karyavali_e2e` emulator: created if missing, booted headless on port 5580 (`emulator-5580`). No lock |
| `--device <serial>` | A specific device (`ANDROID_SERIAL` works too) |
| `--apk <path>` | Install this APK first (`../../scripts/android-install.mjs`, answers Play Protect "Don't send") |
| `--no-lock-wait` | Fail at once if another project holds the phone lock, instead of waiting |

Examples:

```bash
npm run e2e -- --emulator --apk android/app/build/outputs/apk/release/app-release.apk
npm run e2e -- --emulator --include-tags people
npm run e2e -- --emulator maestro/flows/onboarding-new-user.yaml
npm run e2e -- --device 32231JEGR12038 --dark          # whole suite under system dark mode
npm run screenshots -- --emulator
npm run screenshots -- --compare-only --threshold 0.1 --max-diff 0.002
npm run a11y:android -- --emulator
npm run a11y:android -- --from maestro/artifacts/a11y-2026-11-29-13-00-00   # re-check saved dumps
```

All three scripts always restore the device's font scale and dark mode, force-stop the app, and
leave the phone awake on the home screen. On a physical phone they hold the lock for the whole run.

## Requirements

- Maestro CLI 2.12+ in `%USERPROFILE%\.maestro\bin` (or `MAESTRO_BIN`).
- Java 17+: `MAESTRO_JAVA_HOME`, else `JAVA_HOME`, else the known local Zulu 17. The scripts pass it
  to Maestro per command and start Maestro without a shell (Windows-safe `-e` values). Nothing
  global is changed.
- Android SDK: `ANDROID_HOME` / `ANDROID_SDK_ROOT`, else `%LOCALAPPDATA%\Android\Sdk`.
- A release APK with the `com.karyavali.app` id, built for `arm64-v8a` (phone) and `x86_64`
  (emulator): `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64` (see
  `apps/mobile/README.md`).
- `pngjs` (present in `node_modules`); `pixelmatch` is used when installed (adds anti-aliasing
  detection), otherwise the same YIQ colour rule is built in.

## Test users (dev project only)

Firebase phone-auth test numbers on `karyavali-dev` (no SMS; the codes are dev-only test codes).

| n | Default number | Role |
|---|---|---|
| 1 | +91 90000 00001 | Main user: onboarding, profile, appearance, people |
| 2 | +91 90000 00002 | Second user (the emulator in two-user runs); "On Karyavali" contact |
| 3 | +91 90000 00003 | Spare |
| 4 | +91 90000 00004 | Screenshot and accessibility tour |
| 5 | +91 90000 00005 | Never signs in: the "Not on Karyavali yet" contact. Do not use it to sign in |

Environment variables (all optional): `KV_COUNTRY_CODE` (91), `KV_PHONE_<n>` (national digits),
`KV_CODE_<n>` or `KV_CODE` (123456), `KV_NAME_<n>`. The runner turns them into Maestro variables
`PHONE_n`, `E164_n`, `SHOWN_n` (regex for the number as Profile shows it), `CODE_n`, `NAME_n` and
`CONTACTS_PERMISSION` (allow).

Flows have no `env:` defaults on purpose: in Maestro 2.12 a flow's own `env:` overrides `-e`, so
values come only from the runner. To run a flow with plain `maestro test`, pass them yourself,
e.g. `-e PHONE_1=9000000001 -e CODE_1=123456 -e NAME_1="Asha E2E" -e SHOWN_1=".*0[ -]?0[ -]?0[ -]?0[ -]?1$" -e CONTACTS_PERMISSION=allow`.

## Flows and tags

| Flow | Tags | Covers |
|---|---|---|
| `onboarding-new-user.yaml` | onboarding, smoke | Cleared app → Welcome → Phone (Send code disabled until valid) → Code → Your profile (name, photo skipped; Done disabled until a name) → My Tasks; Personal project in Projects. Later runs pass through the returning-user path |
| `sign-out-and-in.yaml` | auth, smoke | Sign out alert (Cancel, copy), sign out → Welcome, sign in again → same name and number, no profile step |
| `profile-edit-name.yaml` | profile | Edit profile: Save disabled until changed / when empty, save a new name, restore it |
| `appearance-dark.yaml` | profile, appearance | Dark applies, stays after restart, back to System. Needs the options to expose `checked` |
| `people-permission-denied.yaml` | people | Contacts revoked; "Allow contacts" → system dialog "Don't allow" → "Contacts are off" with Add by phone number and Open Settings; the Add sheet opens |
| `people-manual-add.yaml` | people, two-user | User 2 signs in, user 1 adds user 2 (→ "On Karyavali") and user 5 (→ "Not on Karyavali yet"); reruns accept the duplicate message |

`maestro/flows/config.yaml` sets the order and `continueOnFailure`. Subflows:

| Subflow | Does |
|---|---|
| `subflows/as-user-<n>.yaml` | Opens the app signed in as test user n on My Tasks, signing out someone else first |
| `subflows/as-user.yaml` | The generic version (PHONE, SHOWN, CODE, NAME, CONTACTS_PERMISSION) |
| `subflows/sign-in.yaml` | Welcome → … → My Tasks, filling "Your profile" for a new number |
| `subflows/sign-out.yaml` | Profile → Sign out → confirm → Welcome |
| `subflows/open-profile.yaml` | Header avatar → Profile |

Selectors are the testIDs in `src/constants/test-ids.ts` (`<screen>.<element>`); native tabs are
tapped by label. E2E flows also call `takeScreenshot` at key points; those land in the run's
artifacts folder (`<run>/<time>/<flow>/takeScreenshot/*.png`), not in the baselines.

## Screenshots

The screen tour is `maestro/tour/steps/NN-<screen>.yaml`. Steps run one at a time (they continue
from each other), and after each the script takes `screencap` and a uiautomator dump: uiautomator
cannot dump while Maestro's driver is running, so one-flow-per-screen is what makes the dumps
possible. The tour uses test user 4 with cleared app data and revoked permissions every time, so
screens are deterministic. "Your profile" is only seen while user 4 is new; afterwards that step is
reported as skipped and its baseline as "missing" (not a failure).

Themes: `light`, `dark` (system `cmd uimode night yes`; the app is on Appearance "System"),
`large` (light at `font_scale 2.0`). Files: `current/<device>/<screen>-<theme>.png`, where device is
the phone model (`pixel-6a`) or `emu-karyavali-e2e`.

Masked before comparing: status bar and navigation bar (from `dumpsys window` insets), any focused
text field (cursor blink), and every node whose resource-id matches `maestro/screenshots/masks.json`
(code countdown, version, loading skeletons). Options: `--threshold` (per-pixel colour tolerance,
default 0.1, env `KV_SHOT_THRESHOLD`), `--max-diff` (fraction of pixels allowed to differ, default
0.002, env `KV_SHOT_MAX_DIFF`), `--themes light,dark,large`, `--device-name`.

Results: `diff/<device>/report.html` (baseline / current / diff side by side) and `report.md`.
Exit 1 when a screen differs beyond `--max-diff` or changed size; 3 when the tour failed part-way.

Approving: look at the report, then `npm run screenshots:approve` (all devices in `current/`, or
`-- --device-name pixel-6a`) and commit `maestro/screenshots/baseline/`. `current/` and `diff/` are
git-ignored.

## Device accessibility

`npm run a11y:android` walks the same tour at font scale 1.0 and 2.0 and checks each screen's
hierarchy (only `com.karyavali.app` nodes):

| Check | Level | Rule |
|---|---|---|
| missing-label | error | Clickable / editable / checkable node with no text, content-desc or hint and no readable child text |
| touch-target | error | Clickable node under 48 x 48 dp (px / (density / 160)); nodes cut by the screen edge are skipped |
| duplicate-label | error | Two or more controls on one screen with the same label but different ids |
| text-clipped | error | Text partly outside its (non-scrolling) container |
| text-not-scaled | error | At 2.0, text no taller than at 1.0 (fixed height or `allowFontScaling={false}`) |
| text-ellipsized | warning | Text ending in "…" |
| low-contrast | warning | Estimated from the screenshot (dominant vs most different colour in the text bounds) under 4.5:1; heuristic |

Exceptions go in `maestro/a11y-allowlist.json` with a `reason`:

```json
{ "allow": [{ "check": "touch-target", "screen": "code", "id": "onboarding-code\\.change", "reason": "Inline text link; hitSlop gives 48 dp" }] }
```

Report: `maestro/artifacts/a11y-<time>/report.md` / `.json`, with every dump and screenshot next to it
(re-check without a device via `--from`). Exit 1 on any non-allowed error, 3 when the tour failed.

## Emulator

`--emulator` (or `node scripts/test-tools/emulator.mjs start|stop|status|create`) uses the AVD
`karyavali_e2e`: created from the newest system image in `<sdk>/system-images` (here
android-37.0 google_apis_playstore x86_64) with `avdmanager` when cmdline-tools are installed,
otherwise by writing the AVD files directly. Pixel 6a-like screen (1080 x 2400, 420 dpi), 4 GB RAM.
It boots headless (`-no-window -gpu swiftshader_indirect`, `--window` to see it) on console port 5580,
with animations off and the screen kept on. Other AVDs are not touched. `KARYAVALI_AVD`,
`KARYAVALI_EMU_PORT` override name and port.

First boot is slow (several minutes, and "System UI isn't responding" can show while it settles);
later boots reuse the AVD. If adb shows `emulator-5580 offline` after boot, `adb reconnect offline`.

## Shared phone

The Pixel is shared with lendshelf. The lock file is `D:\projects\Personal_projects\.phone-lock`
(`../../scripts/phone-lock.mjs`): the scripts wait (retry every 60 s) while another project holds
it, refresh it every 5 minutes while running, and release it at the end or on Ctrl+C. Never delete
another project's lock line. Only `com.karyavali.app` is installed, cleared or stopped; other apps
are never touched.

## Writing flows: lessons from the first runs

- The phone fields default to the device region (+1 on the US emulator). Every number entry
  goes through `subflows/pick-country.yaml` (Country sheet → `COUNTRY_NAME` / `COUNTRY_REGION`,
  default India / in; `KV_COUNTRY_NAME`, `KV_COUNTRY_REGION`).
- `hideKeyboard` on Android presses Back when no keyboard is up, which leaves the screen (on
  "Your profile" it leaves the app). Use it only right after `inputText`.
- The tour runs with the keyboard as the screen leaves it (autofocus), so screenshots include it.
- Tab bar items are tapped by label ("My Tasks"); the testIDs of the tab roots
  (`my-tasks.screen` …) tell which tab is showing.

## Known limits

- Maestro `launchApp` grants all permissions unless told otherwise; flows set `contacts` explicitly.
- Firebase phone auth may open a reCAPTCHA browser step on devices without Play Integrity; the
  flows wait up to 120 s for the code screen. The app should set
  `appVerificationDisabledForTesting` only in dev builds if this proves flaky.
