# M0 Foundations — build plan

Owner: orchestrator session. Approved scope: `product/milestones.md` (M0). Data model: `architecture/data-model.md`.

## Old repo verdict (karanshah229/karyavali)

11 commits (Sep–Nov 2026): an Expo SDK 57 starter with template screens removed, ESLint rules, a commented-out Android CI workflow, changesets, ADR-001 (feature-sliced folders), an older product reference and 36 screenshots of the earlier app.

**Decision: start fresh, force-push to `main`.** Almost no app code exists, it targets SDK 57 (current is 58), and the old product reference conflicts with our newer decisions (it excludes boards, attachments, reactions, mentions; uses per-assignee permissions and lists). Salvaged into `.ai/old/`: product reference (edge-case rules still useful where not contradicted), screenshots (visual identity), PROMPTS, ADR-001 and agent SDLC notes. Before force-pushing, old `main` is preserved as tag `archive/v0-starter`.

## Environment facts

| Item | State |
|---|---|
| Node 22, npm 10, git, gh | OK. gh active account is the company one; personal repos route via `github.com-personal` SSH host (url.insteadOf) |
| Firebase CLI | installed 15.37.0, logged in as personal Google account |
| gcloud | logged in, personal account; **always pass `--project`**, never change global config (other sessions use it) |
| Firebase projects | `karyavali-dev` (Blaze, empty, our target). `kamdhenu-todo` (display name "Karyavali") is the **old app's project — do not touch**. No prod project yet. |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk`; adb from scrcpy install |
| Java | 17 (Zulu) is global for other work. Java 21 (Temurin) installed for Firebase emulators; set per command, do not change global JAVA_HOME |
| Phone | Pixel 6a over USB, shared with the lendshelf session (lock protocol below) |
| Reference project | `../lendshelf`: same stack (Expo 58, RN Firebase 27, rn-primitives, NativeWind, Maestro, vitest rules tests). Reuse its patterns; do not edit it. |

## Repository layout (decided)

Independent npm projects (no workspaces) so parallel agents never fight over one lockfile:

```
apps/mobile/          Expo SDK 58 app (expo-router, NativeWind, React Native Reusables = shadcn for RN)
  src/app/            thin routes only
  src/features/<x>/   vertical slices: screens, components, hooks, data, domain
  src/components/ui/  shadcn RN primitives
  src/lib/ src/hooks/ src/stores/ src/theme/
  maestro/            E2E flows + screenshot capture
packages/shared/      pure TypeScript, zero runtime deps: domain types, phone normalisation, completion rules, audit event types
functions/            Cloud Functions (TS, bundled with esbuild so packages/shared is inlined)
  test/unit test/rules test/integration
firebase.json .firebaserc firestore.rules firestore.indexes.json database.rules.json storage.rules
scripts/              root node scripts: provisioning, check-all, sonar, screenshots diff
.github/workflows/    CI
sonar-project.properties, tools/sonarqube/docker-compose.yml
package.json          root dev tooling only (husky, lint-staged, commitlint, prettier) + orchestration scripts
.ai/                  all product, design, engineering docs and the progress log
```

## Codified quality gates (no LLM needed to rerun)

| Gate | Tool | Command (target) |
|---|---|---|
| Format | Prettier | `npm run format:check` |
| Lint | ESLint (expo config, react-native-a11y, import rules) | `npm run lint` |
| Types | tsc strict, each project | `npm run typecheck` |
| Unit/component | Jest + RNTL (mobile), Vitest (shared, functions) | `npm test` |
| Security rules | @firebase/rules-unit-testing on emulator (Java 21) | `npm run test:rules` |
| Functions integration | Vitest on emulator | `npm run test:integration` |
| Colour contrast (WCAG AA) | unit test over theme tokens | part of `npm test` |
| Device a11y | uiautomator dump checks: labels, 48dp targets, text scale (adapted from lendshelf) | `npm run a11y:android` |
| E2E + screenshots | Maestro flows; screenshots saved and pixel-diffed against baselines | `npm run e2e`, `npm run screenshots` |
| Static analysis | SonarQube CE in Docker + sonar-scanner with lcov | `npm run sonar` |
| Commits | commitlint (Conventional Commits), husky + lint-staged | git hooks |
| CI | GitHub Actions: format, lint, typecheck, unit, rules tests | on push / PR |
| All of it | | `npm run check` |

## Agents and ownership

Agents never commit; the orchestrator reviews and commits. Each agent owns disjoint paths. Questions go to the orchestrator via SendMessage; the orchestrator escalates to the user only when it cannot decide.

| Wave | Agent | Owns | Delivers |
|---|---|---|---|
| 1 | ux-validator (fresh, read-only on code) | `.ai/design/` | Validated IA, navigation, flows, M0/M1 screen specs, design tokens direction |
| 1 | mobile-scaffold | `apps/mobile/` | Expo app, router shell, NativeWind + RN Reusables, theme tokens, RN Firebase, APP_ENV config, Jest |
| 1 | backend | `functions/`, `packages/shared/`, rules files, `firebase.json` | people/peoplePublic, sign-up claim (pid), matchContacts, ensureDormantPerson, audit pipeline, rules + emulator tests |
| 1 | infra | `.github/`, `tools/`, `scripts/`, root config | Firebase dev provisioning, CI, Sonar, hooks, root scripts |
| 2 | mobile-features | `apps/mobile/src/features/*` | Onboarding (phone, OTP, name, avatar), contacts, shell + empty states per UX spec |
| 2 | e2e-a11y | `apps/mobile/maestro/`, a11y scripts | Maestro flows, screenshots baseline, device a11y checks |

## Phone lock protocol

Lock file `D:\projects\Personal_projects\.phone-lock` containing `<project> <ISO time> <purpose>`. Take it only when absent or older than 30 minutes; delete it when done. Agreed with the lendshelf session (2026-11-29): the holder rewrites its line with a fresh time at least every 10 minutes; a line older than 30 minutes is stale (holder died). The holder owns the signed-in app account and data on the phone; on release, leave the phone unlocked on the home screen. Lendshelf runs can take about 90 minutes.

## M0 exit criteria

1. Two phones (or phone + emulator) sign in with OTP (test numbers on dev) and see each other via contacts.
2. A test write produces an audit entry written by a Function, with the correct actor.
3. `npm run check` passes locally and in CI.
4. Maestro onboarding flow passes on the Pixel; screenshots captured; a11y script passes.
