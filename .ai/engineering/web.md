# Karyavali on the web

One code base: the Expo app in `apps/mobile` also builds for the browser (decision K3, 2026-12-16).
There is no second app. Screens, rules, strings and domain logic are shared.

## How it works

| Part | Phone | Web |
|---|---|---|
| Firebase | `@react-native-firebase/*` (native SDKs) | Metro swaps each package for `src/lib/firebase/web/*`, thin adapters over the `firebase` JS SDK |
| Config | `firebase-config/<env>/google-services.json` | `firebase-config/<env>/web.json` (git-ignored, put in `extra.firebaseWeb`) |
| Offline cache | Native persistence | IndexedDB, shared between tabs |
| Sign-in | Phone + SMS, Play Integrity | Phone + SMS, invisible reCAPTCHA |
| Platform differences | default file | `*.web.ts(x)` beside it; no `Platform.OS === 'web'` forks inside screens unless it is one line |
| Output | APK | Static single-page app in `dist/`, Firebase Hosting |

## What differs for the user

- Wide windows: navigation in a left rail; sheets open as centred dialogs; text pages keep a readable
  width; boards and tables use the full width. Narrow windows look like the phone app.
- Contacts: browsers have no address book. People come from projects, groups and "Add person".
- Push: none on web in this version. The Inbox and its badge are live.
- Camera, "Save to Photos" and the share sheet become file choosers and downloads.

## Gates

1. `npm run check` (typecheck, lint, strings, unit tests).
2. `npm run build:web` (dev or prod).
3. `npm run a11y:web`: axe-core (WCAG 2.2 A/AA) on every main screen, light and dark, wide and narrow.
   Zero violations, except entries in the allowlist with a reason.
4. Manual pass: keyboard only, 200 % zoom, light and dark.

## Commands (in `apps/mobile`)

| Task | Command |
|---|---|
| Develop | `npm run web` (port 8099) |
| Build | `npm run build:web`, `npm run build:web:prod` → `dist/dev`, `dist/prod` |
| Browser test (dev, test user 1) | `npm run e2e:web [-- --url https://karyavali-dev.web.app]` |
| Accessibility (dev, test user 4) | `npm run a11y:web [-- --sizes wide,narrow,tablet,zoomed]` |
| Deploy (from `functions/`) | `node scripts/firebase.mjs deploy --project dev --only hosting:dev` |

Real phone numbers sign in only on the hosted addresses: `localhost` is not an authorised domain, and
only the dev test numbers skip that check.

## Things to know

- `src/lib/web/interop.web.ts` is the one place that adapts React Native elements: ARIA props, style
  classes on animated views, right-click = long press, and text boxes keep their focus when a button
  is pressed. Fix web-wide behaviour there, not per screen.
- Cards drag at once with a mouse and after a hold on touch (`src/lib/pointer-input.web.ts`).
- Browser downloads need the bucket's CORS rule: `storage-cors/<env>.json`, applied with
  `gcloud storage buckets update gs://karyavali-<env>.firebasestorage.app --cors-file=… --project …`.
- An upload that has not finished is lost when the tab closes (phones resume it).

## Release

Dev first (`karyavali-dev.web.app`), then prod (`karyavali-prod.web.app`) once the gates pass.
Tests and seed data only ever use dev.
