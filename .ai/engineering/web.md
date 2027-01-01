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
- Contacts: the phone app saves the names of contacts who are on Karyavali ("Names on the web app"), and
  the web shows them. Mobile browsers with a contact picker offer it. Adding by number always works.
- Push: browser notifications, shown by `public/sw.js` while the browser runs.
- First-time setup (O6): no contacts slide; the notifications slide shows only where the browser has push and
  has not been asked.
- "Save to Photos" and the share sheet become downloads. Take photo uses the webcam.
- The full list of remaining differences: `web-gaps.md`.

## Gates

1. `npm run check` (typecheck, lint, strings, unit tests).
2. `npm run build:web` (dev or prod).
3. `npm run a11y:web`: axe-core (WCAG 2.2 A/AA) on every main screen, light and dark, wide and narrow.
   Zero violations, except entries in the allowlist with a reason.
4. `npm run e2e:web`, `npm run gaps:web` (Back, offline, uploads, photos…), `npm run pair:web` (two people,
   push). `KV_BROWSER=webkit npm run e2e:web` runs Safari's engine.
5. Manual pass: keyboard only, 200 % zoom, light and dark.

## Commands (in `apps/mobile`)

| Task | Command |
|---|---|
| Develop | `npm run web` (port 8099) |
| Build | `npm run build:web`, `npm run build:web:prod` → `dist/dev`, `dist/prod` |
| Browser test (dev, test user 1) | `npm run e2e:web [-- --url https://karyavali-dev.web.app]` |
| Where browsers differ from phones (dev, test user 1) | `npm run gaps:web` |
| Two people and push (dev, test users 1 and 2; opens a Chrome window) | `npm run pair:web` |
| Accessibility (dev, test user 4) | `npm run a11y:web [-- --sizes wide,narrow,tablet,zoomed]` |
| Deploy (from `functions/`) | `node scripts/firebase.mjs deploy --project dev --only hosting:dev` |

Real phone numbers sign in only on the hosted addresses: `localhost` is not an authorised domain, and
only the dev test numbers skip that check.

## Things to know

- `src/lib/web/interop.web.ts` is the one place that adapts React Native elements: ARIA props, style
  classes on animated views, right-click = long press, and text boxes keep their focus when a button
  is pressed. Fix web-wide behaviour there, not per screen.
- Cards drag at once with a mouse and after a hold on touch (`src/lib/pointer-input.web.ts`).
- Text box keys (KD-3): `useSubmitKeys({ onSubmit, enter })` from `src/lib/submit-keys` on every box with a primary
  action: Ctrl/Cmd+Enter does it, Shift+Enter is a new line, plain Enter does it unless `enter: 'newline'` (long-form
  boxes). Phones and touch browsers keep their own Return. `shortcutHint()` puts the shortcut on the button.
- Multi-line boxes start one line tall and grow with their text (`src/lib/web/auto-grow.ts`, from interop); pass
  `rows` for a fixed height.
- Browser downloads need the bucket's CORS rule: `storage-cors/<env>.json`, applied with
  `gcloud storage buckets update gs://karyavali-<env>.firebasestorage.app --cors-file=… --project …`.
  On `karyavali-dev` it allows localhost only on the ports 8098 and 8099: with another `KV_WEB_PORT` the
  PDF step of `e2e:web` fails.
- Back: `src/lib/web/history-layers.ts` gives every open menu, sheet and unsaved form its own history
  entry. Use `useBackLayer` / `useBackHandler` from `src/lib/back-layer.ts`, never `BackHandler` directly.
- PDFs in the attachment viewer (KD-33, `pdf-slide.web.tsx`): Chrome and Edge refuse a PDF in a sandboxed frame, so
  the frame gets a `blob:` copy instead, checked to be a PDF and typed `application/pdf`; never put a Storage URL in a
  frame. Keys pressed in a frame do not reach the page, so the viewer takes the focus back unless Tab moved it.
- Offline: `scripts/build-web.mjs` lists every built file in `sw.js`; a new release replaces the cache.
- Files waiting to upload are kept in IndexedDB (`src/lib/web/file-store.ts`) and continue after a restart.
- Addresses: dev `karyavali-dev.web.app`, prod `karyavali.web.app` (a second Hosting site in karyavali-prod).
  The old `karyavali-prod.web.app` serves `hosting/moved/`, which forwards every page to the new address
  (`--only hosting:prod-moved`).
- Task links are `<address>/project/…`. Android opens them in the app because
  `/.well-known/assetlinks.json` (written by the build) names the signing certificate.

## Release

Dev first (`karyavali-dev.web.app`), then prod (`karyavali.web.app`) once the gates pass.
Tests and seed data only ever use dev.
