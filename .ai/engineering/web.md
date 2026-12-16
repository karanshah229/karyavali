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

## Release

Dev first (`karyavali-dev.web.app`), then prod (`karyavali-prod.web.app`) once the gates pass.
Tests and seed data only ever use dev.
