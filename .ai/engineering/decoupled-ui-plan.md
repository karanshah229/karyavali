# Decoupled UI: one core, a UI per platform (KD-50)

Status: **Draft plan, for the owner's review.** No code changes yet. Written 2026-12-24.

**Recommendation in one line:** extract a UI-agnostic `packages/core` first (no behaviour change, ships
like any release), prove the web stack in a short spike, then build `apps/web` in plain React screen by
screen beside the live React Native web build, switch hosting over when it passes the web gates, and
wrap `apps/web` in Tauri for the desktop. The desktop does not add a third UI; the real ongoing cost is
two UIs (phone and web) for every feature.

## 1. Goal and non-goals

Goal: a shared core (data, offline, sync, state, rules, strings, formatting, routes, tokens) with no
React Native in it, consumed by:

- `apps/mobile`: React Native (Expo) for Android and iOS. Phone UX unchanged.
- `apps/web`: plain React DOM with a web component library, built for browsers first.
- `apps/desktop`: Tauri 2 shell around `apps/web`.

Non-goals:

- No change to Firestore data, security rules, Cloud Functions or `packages/shared` contracts.
- No change to the phone app's look or behaviour, its EAS Build / EAS Update setup or its tests.
- No new product scope. The web keeps today's feature set and the differences in `web-gaps.md`.
- No iOS desktop (Mac Catalyst) or React Native Windows/macOS.
- No API or MCP (still OUT, decisions-log 2026-12-16).

## 2. Measurements (2026-12-24, `apps/mobile/src`, test files excluded)

Method: every `.ts/.tsx` file classified by its imports, then its import closure followed through `@/`
and relative paths. "UI" = a `.tsx` file or a direct import of React Native or an RN UI library.

| Kind | Files | Lines | Share |
|---|---|---|---|
| UI (screens, components, routes) | 265 | 43,380 | 55 % |
| Logic, clean of UI (plain TS 28,559 + React hooks/zustand stores 3,581) | 276 | 32,140 | 41 % |
| Logic that imports a UI module somewhere in its closure | 45 | 3,494 | 4 % |
| **Total** | 586 | 79,014 | |
| Tests (175 jest files) | | 20,869 | |

Where the UI is: feature components 20.6k, feature screens 14.3k, `src/components` 4.2k, Linked task
0.8k, routes 0.7k (52 Expo Router files, about 40 screens).

Where the clean logic is: feature `strings*.ts` in four languages 8.5k, feature `domain/` 7.6k, `src/data`
4.9k, `constants/test-ids.ts` 1.5k, feature `data/` 1.4k, `i18n` 1.4k, `lib` 1.4k, feature `stores/` 0.7k,
`theme` 0.6k. `packages/shared` (41 files, 14k lines, zero dependencies) is already shared with `functions`.

The 3.5k tangled lines come from a handful of modules that return React elements or import a UI file:
`history/domain/history-sentences.ts`, `fields/domain/field-format.ts`, `history/domain/viewer-verbs.ts`,
`history/stores/local-changes.ts`, `notifications/data/push.ts`, `lib/phone.ts`,
`members/hooks/use-person-directory.ts`, `members/data/invites.ts`, `contacts/data/contacts-service.ts`,
`tasks/data/share.ts`.

Platform modules reached by the clean logic, through a few chokepoints:

| Capability | Files that import it | Port in core |
|---|---|---|
| Key-value storage (`async-storage`) | `lib/persist.ts`, `stores/theme.ts` | `storage` |
| Locale, calendar, 12/24 h (`expo-localization`) | `i18n/format.ts`, `lib/device-calendar.ts`, `lib/device-clock.ts` | `locale` |
| Build config (`expo-constants`) | `lib/env.ts` | `env` |
| Network state (`netinfo`) | `data/attachments.ts`, `data/member-ops.ts`, `hooks/use-network.ts` | `network` |
| Firebase (`@react-native-firebase/*`) | 35 files, mostly `src/data` and feature `data/` | see §4 |
| Files and pickers (`expo-file-system`, image picker/manipulator, document picker) | about 8 files | stays in each app; core takes bytes/Blobs |

Today's web support inside `apps/mobile`: 24 `*.web.ts(x)` files plus `src/lib/web` (about 2.4k lines
and 245 lines of CSS), 38 `Platform.OS === 'web'` checks in 18 files, 8 modules swapped by Metro on web
(Firebase JS SDK, date picker, contacts). Browser tests: `e2e:web`, `gaps:web`, `pair:web`, `a11y:web`
(Playwright, 1.8k lines). Phone tests: 35 Maestro flows, `a11y:android`, screenshots, the tour.

Native-only modules that stay in `apps/mobile`: `expo-updates`, `expo-contacts`, `expo-haptics` (21
call sites), `expo-media-library`, `expo-sharing`, `@react-native-firebase/messaging`, the
`modules/karyavali-notify` native module, date picker, keyboard controller, gesture handler,
reanimated, bottom sheet, FlashList.

## 3. Target layout

```mermaid
flowchart TB
  shared["packages/shared<br/>pure domain, zero deps<br/>(server + clients)"]
  core["packages/core<br/>data, offline queue, stores, hooks,<br/>i18n + strings, routes, tokens, test ids"]
  fn["functions"]
  mobile["apps/mobile<br/>Expo RN UI, Android/iOS"]
  web["apps/web<br/>React DOM + shadcn/ui"]
  desk["apps/desktop<br/>Tauri 2 shell"]
  shared --> fn
  shared --> core
  core --> mobile
  core --> web
  web --> desk
```

| Moves to `packages/core` | From `apps/mobile/src` |
|---|---|
| `data/` (read hooks, mutations, outbox, mappers, view models) | `data/*` except `outbox-files*.ts` |
| Feature logic | `features/*/domain`, `features/*/data` (minus pickers), `features/*/stores`, `features/*/hooks` without UI |
| Strings and formatting | `i18n/*`, `features/*/strings*.ts` |
| App stores | `stores/auth.ts`, `stores/pending-writes.ts`, `stores/ui.ts` (theme store via the storage port) |
| Tokens | `theme/tokens.ts`, `theme/color.ts`, `theme/contrast*.ts`, `generate-theme-css.mts` |
| Routes | a new `routes.ts`: path builders (`taskPath`, `projectPath`…) used by links, share text and push |
| Test ids | `constants/test-ids.ts` (Maestro and Playwright both use them) |
| Small pure helpers | the clean parts of `lib/` (`time`, `utils`, `submit-keys` logic; `phone` once the SIM country comes through a port) |

Stays in `apps/mobile`: routes, screens, components, `components/ui`, NativeWind setup, haptics,
pickers, contacts, push, OTA, native module, Maestro. Later, all `*.web.*` files and `src/lib/web` leave.

`packages/shared` stays as is: it is the server-safe domain used by `functions`. `core` depends on it.

### Repo rules

The rule "each project is an independent npm project, no root install" stays. `packages/core` works like
`packages/shared` does today:

- Own `package.json`, lockfile and dev dependencies for its own typecheck, lint and Vitest.
- `react`, `zustand` and `firebase` are **peer** dependencies. Apps import core by path alias to its
  source and resolve its third-party imports from the app's own `node_modules` (Metro
  `nodeModulesPaths` as today for shared; Vite `resolve.alias` + `resolve.dedupe`). One React per app.
- A new `scripts/check-peers.mjs` fails CI when an app's `react`, `zustand` or `firebase` version does
  not satisfy core's peer range.
- `scripts/run-all.mjs` `PROJECTS`, the CI matrix and `CLAUDE.md` gain `packages/core`, `apps/web`
  and `apps/desktop`.

## 4. How core stays UI-agnostic

- **No UI imports, enforced.** Core's ESLint bans `react-native*`, `expo*`, `@react-native-*`,
  `react-dom` and `.tsx` files that render elements. A unit test walks core's imports to the same rule.
- **Hooks use only `react`.** Read hooks keep `onSnapshot` + `useSyncExternalStore`; stores are
  zustand. Both work in React Native and React DOM unchanged.
- **Data out, not elements.** The 3.5k tangled lines return structured data (`{ verb, actor, parts }`)
  and each app renders it. History sentences and field formats are the main cases.
- **Ports for platform features.** At startup each app calls
  `configureCore({ storage, locale, env, network, firebase })`. Mobile passes AsyncStorage,
  expo-localization, expo-constants, NetInfo; web passes localStorage/IndexedDB, `Intl`, Vite env,
  `navigator.onLine`. Tests pass in-memory fakes.
- **Navigation stays out.** Core exposes path builders and parsers; the app does the navigating.
  `useRouter`'s double-tap guard (KD-43) stays in mobile; the web gets its own.
- **Strings stay in core.** `t()`, catalogs, `{n}` plurals and dates are shared, so the four languages,
  `i18n:check` and the glossary apply to both UIs. Strings only one UI uses carry a `web.`/`mobile.` prefix.

### Firebase on each target

Today the data layer imports `@react-native-firebase/*` and Metro maps it to the Firebase JS SDK on web.
Core flips this: **it imports the JS SDK's modular API (`firebase/firestore` …)**, and Metro maps
`firebase/*` to `@react-native-firebase/*` on Android and iOS. The API surface is the one the web build
already proves at run time; only the types move to the JS SDK. Instances (`db()`, `auth()`,
`functions()`) come from the `firebase` port, so persistence settings stay per platform. If a type does
not line up, a small shim in `apps/mobile/src/lib/firebase` covers it (the spike checks this first).

| | Phone | Web | Desktop (Tauri) |
|---|---|---|---|
| SDK | RN Firebase (native) | Firebase JS SDK | Firebase JS SDK in the webview |
| Offline cache | Native persistence | IndexedDB, multi-tab | IndexedDB in the app's data folder |
| Upload outbox | `expo-file-system` | IndexedDB (`file-store`) | same as web |
| Sign-in | Phone + SMS, Play Integrity | Phone + SMS, reCAPTCHA | reCAPTCHA needs an authorised https origin; see §8 |
| Push | FCM + `karyavali-notify` | Service worker push (W1 limits) | Tauri notification plugin, fed by the Inbox listener while the app runs |
| Contacts | Address book | Synced names (W4) | same as web |

## 5. Routing per app

- Mobile: Expo Router, unchanged.
- Web: React Router 7 in single-page mode (no server rendering: Firebase Hosting serves `index.html`).
  The route table mirrors today's paths exactly, because task links (`/project/{p}/task/{t}`), Android
  App Links (`assetlinks.json`) and push payloads depend on them. Both apps build links from core's
  `routes.ts`; a test checks each mobile route file and each web route against it.
- Back layers (menus, sheets, unsaved forms) on web keep `history-layers` behaviour; it moves from
  `src/lib/web` into `apps/web`.

## 6. Design tokens: shared vs per app

| Shared from core | Per app |
|---|---|
| Colour tokens (light, dark, tags), the generated CSS variables, contrast tests | Components (RN Reusables on phone, shadcn/ui + Radix on web) |
| Radius scale (6 / 12 / 16 / full), spacing and type scale as a Tailwind preset | Layout: tabs on phone, left rail and dialogs on wide web |
| Icon names (lucide on both: `lucide-react-native`, `lucide-react`) | Motion, haptics, hover and focus styles |
| UX spec, glossary and screen ids (ux-spec stays the one spec) | Density and keyboard shortcuts (web only: KD-3) |

Both apps stay on Tailwind 3 so one preset serves NativeWind and the web. shadcn/ui is the natural web
pick: React Native Reusables is its port, and `global.css` already uses its variable names.

## 7. Testing per app

| Project | Tests |
|---|---|
| `packages/core` | Vitest: the moved logic tests (106 of today's 175 jest files are `.test.ts` logic tests), port fakes, a no-UI-imports test, contrast tests |
| `packages/shared`, `functions` | Unchanged (Vitest, rules and integration on the emulator) |
| `apps/mobile` | Jest + RNTL for components, Maestro, `a11y:android`, screenshots, tour |
| `apps/web` | Vitest + Testing Library (jsdom) for components; `e2e:web`, `gaps:web`, `pair:web`, `a11y:web` move here (they already drive a real browser by test id and role) |
| `apps/desktop` | Smoke run on Windows (start, sign in with a dev test number, reopen offline, update n to n+1) and a manual list |

`npm run check` at the root still runs every project.

## 8. CI, build and release

- **CI:** matrix gains `core`, `web` (typecheck, lint, test, `vite build`); `desktop` builds only on a
  release tag, on a Windows runner (macOS if Q3 says so).
- **Web hosting:** `hosting:dev` and `hosting:prod` switch `public` from `apps/mobile/dist/<env>` to
  `apps/web/dist/<env>` at cutover. The web build writes `sw.js` (offline list) and `assetlinks.json`,
  as `scripts/build-web.mjs` does now. During phase 3 a third site, `karyavali-next-dev`, serves the
  new web app on dev only.
- **Mobile:** EAS Build and `update:dev` / `update:prod` unchanged. Core changes are JavaScript, so they
  still reach phones over the air.
- **Desktop:** Tauri updater with its own signing key (private key as a GitHub secret, public key in the
  app). Windows code signing (Azure Trusted Signing, about USD 10 a month) or unsigned for the owner's
  circle with a SmartScreen warning. macOS needs the Apple Developer Program (USD 99 a year) for
  notarisation. If the desktop loads the hosted web app (Q4), web fixes reach it with the hosting deploy
  and the updater is needed only for shell changes.
- **Release recipe:** one release = OTA + hosting deploy (+ desktop build when the shell changed). Order
  stays dev first, then prod after the gates.

## 9. Phases (the app ships at every step)

Sizes assume the owner plus agents, as today. S = up to a week, M = 1–3 weeks, L = 3–6 weeks,
XL = 6–10 weeks.

| Phase | Size | What | Exit criteria |
|---|---|---|---|
| 0. Spike | S | `apps/web` skeleton (Vite, React 19, React Router, Tailwind preset, shadcn/ui) shows My Tasks from the mobile code through the alias; check the `firebase/*` → RN Firebase flip on one data file on the Pixel; Tauri shell around the hosted dev web; port one heavy screen (task detail) to measure | Numbers for §10; flip works on the phone; reCAPTCHA sign-in works (or not) in Tauri; go/no-go from the owner |
| 1. Extract core | M (2–3 wks) | 1a: `packages/core` project, CI, aliases in Metro/jest/tsconfig, ports. 1b: move the 32k clean lines (mechanical, `@/data` → `@karyavali/core/data`). 1c: untangle the 3.5k (return data, not elements) | No behaviour change: `npm run check`, `build:web`, `e2e:web`, `gaps:web`, Maestro core flows, tour 0 differences, `a11y:android`; core has no UI import; shipped as an ordinary OTA + hosting release |
| 2. Web foundation | M (2–3 wks) | Sign-in, first-time setup, shell (left rail, narrow layout), My Tasks, board (drag), task detail, new task; on `karyavali-next-dev` | `e2e:web` sign-in, task and board steps pass against it; `a11y:web` zero violations on its screens, light and dark, wide and narrow |
| 3. Web parity | XL (6–10 wks) | The other ~35 screens in groups: projects and settings, members and groups, rules, fields, templates, import/export, inbox and notifications, search, History, attachment viewer, profile. A parity table per screen. New features from now on get both UIs in the same task | All four web gates pass against `apps/web`; owner uses next-dev for a week; then `hosting:dev`, then `hosting:prod` switch; the old build stays deployable for one release as rollback |
| 4. Retire React Native web | S | Remove `*.web.*`, `src/lib/web`, Metro web map, `react-native-web`, web scripts and `platforms: web` from `apps/mobile` | Mobile gates green; web gates green from `apps/web` only |
| 5. Desktop | M (1–2 wks) | `apps/desktop`: Tauri 2 window, notifications plugin, `karyavali://` and https link handling, tray (optional), updater, signing | Installer runs on Windows; sign-in, offline reopen and update n → n+1 checked; listed in `web.md` |

Total: about 3–5 months, during which new features slow down (see §10). Phase 1 is worth doing even if
the later phases stop: it shrinks `apps/mobile`, makes logic testable without React Native, and is
the precondition for everything else.

## 10. Costs and risks vs gains

| Cost or risk | Size | Mitigation |
|---|---|---|
| Two UIs per feature (phone and web; the desktop reuses the web) | UI is 55 % of the code, so a typical feature costs about 1.5× today's code and both test suites | Logic and strings only in core; the RFC slices name both UIs; agents build the second UI from the first plus the ux-spec |
| Web parity rewrite | About 43k lines of RN UI to match, likely 30–40k lines of React DOM | Screen-by-screen behind next-dev; RN web stays live until parity |
| Design drift between two component libraries | Medium | One ux-spec, shared tokens, tour screenshots of the same screen on both in one table |
| Firebase type flip | Low–medium | Spike first; shim in mobile for gaps |
| Peer version drift (React, Firebase) without workspaces | Medium | `check-peers.mjs` in CI; upgrade both apps in one change |
| Tauri: reCAPTCHA on a custom origin, push, signing costs | Medium | Load the hosted https site in the window; notifications while running only; unsigned for the circle |
| Team of one plus agents | High | Phases are independent releases; stopping after phase 1 or 2 leaves a working app |

Gains:

- A web app that behaves like a web app: real links, text selection, browser focus, keyboard, wide
  layouts, no RN interop layer (`interop.web.ts` and 38 platform checks go away).
- Smaller, simpler phone app: no web forks, no Metro web map, faster tests.
- Core logic tested in Vitest without React Native mocks.
- A desktop app for little extra code, and a base for a later API or MCP (still OUT) that reuses core.

## 11. Alternatives

| Option | Cost | What it gives | Why not (or when) |
|---|---|---|---|
| A. Keep RN web, fork only weak web screens as `.web.tsx` with DOM elements | S per screen | Better web on the screens that matter (board, task detail, table) with one UI elsewhere | Forks grow over time; still RN web underneath. Best choice if the main complaint is a few screens |
| B. Expo DOM components (`'use dom'`) | S–M | Write rich pieces once in DOM React (notes editor, markdown, table) and use them on phones in a webview | Does not decouple; webview cost on phones (keyboard, scroll, performance). Useful for single widgets later |
| C. Tauri around today's RN web build | S (about a week) | A desktop app now | Keeps the RN web look on desktop; reasonable if desktop is wanted before phase 3 ends, and phase 5 then just swaps the content |
| D. This plan | 3–5 months | Separate, native-feeling UIs over one core | Chosen, with phase 0 as the gate |

## 12. Recommendation and first step

Approve phases 0 and 1 now. Phase 1 changes nothing the user sees and is useful whatever comes later.
Go on to phases 2–5 by default unless the spike shows a web screen costs more than about 1.5× its RN
version to build, in which case fall back to option A for the weak screens and option C for desktop.

**First concrete step (phase 1a, one branch, one release):** create `packages/core` as an independent
npm project (package.json with peer deps, tsconfig, Vitest, ESLint with the no-UI-imports rule), add it
to `run-all.mjs`, the CI matrix and `CLAUDE.md`, wire the alias in `apps/mobile` (tsconfig paths, Metro
`extraNodeModules`, jest `moduleNameMapper`), add the five ports, and move the first slice that needs
no Firebase change: `theme/tokens.ts` and contrast tests, `constants/test-ids.ts`, and `i18n` with every
feature `strings*.ts` (about 11.5k lines, behind the `storage` and `locale` ports). Gate: `npm run
check`, `build:web`, `e2e:web`, Maestro core flows and the tour show no difference.

## 13. Open questions for the owner

1. Which matters most: a better web UX, a desktop app, or a cleaner code base? [all three, web UX first]
2. Is about 2 months of slower feature work during phase 3 acceptable? [yes, small fixes continue]
3. Desktop on Windows only, or macOS too (Apple Developer Program, USD 99 a year)? [Windows first]
4. Should the desktop window load the hosted web app, or bundle it? [hosted, with the offline service worker]
5. Pay for Windows code signing, or ship unsigned to the circle? [unsigned until a public release]
6. Web stack React Router + shadcn/ui + Tailwind 3 preset? [yes]
7. Should the new web app keep the narrow (phone browser) layout, or send phone browsers to the app? [keep it]
