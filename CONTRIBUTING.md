# Contributing to Karyavali

Thanks for helping. Product, design and engineering docs live in [`.ai/`](.ai/README.md); start there.

## Setup

Needs Node 22 (`.nvmrc`), git, and for the emulator tests Java 21+.

```sh
npm install            # root tooling: prettier, husky hooks, commitlint
npm run install:all    # npm ci in apps/mobile, functions, packages/shared
```

The repo has no npm workspaces: `apps/mobile`, `functions` and `packages/shared` are independent projects. Install a dependency inside the project that needs it, not at the root.

To run the app against the shared dev Firebase project you need access to `karyavali-dev`; then `npm run firebase:config` downloads the app config files into `apps/mobile/firebase-config/dev/` (git-ignored). Dev has test phone numbers +91 90000 00001 to 05 with a fixed code (see `scripts/provision-firebase.mjs`).

## Commands (run from the root)

| Command | What it does |
|---|---|
| `npm run check` | Everything below except emulator tests and Sonar |
| `npm run format:check` / `npm run format` | Prettier (root files, then each project's own config) |
| `npm run lint` | ESLint in each project |
| `npm run typecheck` | `tsc` in each project |
| `npm test` | Unit and component tests in each project |
| `npm run test:rules` | Firestore / RTDB security rules on the emulator (Java 21) |
| `npm run test:integration` | Cloud Functions on the emulator |
| `npm run sonar` | SonarQube in Docker + scan (`-- --coverage` to refresh lcov first) |

Root commands run the same script in each project and skip projects or scripts that don't exist yet (`scripts/run-all.mjs`). CI runs the same gates on every push and pull request to `main`.

## Conventions

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:` ...). A commit-msg hook checks this.
- A pre-commit hook formats staged files and lints staged code in the project that owns them.
- UI words follow [`.ai/product/glossary.md`](.ai/product/glossary.md). Scope is governed by [`.ai/features/jira-inventory.md`](.ai/features/jira-inventory.md).
- Never commit secrets, service-account keys or `firebase-config/` files.
- Quality gates and layout: [`.ai/engineering/m0-plan.md`](.ai/engineering/m0-plan.md).

## Firebase projects (maintainers)

`scripts/provision-firebase.mjs --project <id> [--env dev|prod]` sets up a project idempotently: APIs, IAM for Functions v2, Firestore (`asia-south1`), Realtime Database (`asia-southeast1`), Identity Platform with phone sign-in limited to India, Android/iOS apps and Secret Manager secrets (values generated, never printed). Dev also gets test phone numbers and the debug-keystore SHAs.
