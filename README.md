# Karyavali

An open-source, collaborative Kanban app for personal and small-group projects. Inspired by Jira's good ideas (projects, tasks, relations, history), without the weight. Your phone contacts are your team.

**Status:** M0 (foundations) in progress. See [.ai/product/milestones.md](.ai/product/milestones.md).

## Repository layout

| Path | What |
|---|---|
| `apps/mobile/` | Expo (React Native) app for Android and iOS |
| `functions/` | Firebase Cloud Functions (TypeScript) |
| `packages/shared/` | Pure TypeScript domain code shared by app and functions |
| `firestore.rules`, `database.rules.json`, `storage.rules` | Security rules |
| `scripts/` | Repo automation |
| `.ai/` | Product decisions, design, architecture, progress log |

## Requirements

- Node 22+, npm 10+
- Java 21 for the Firebase emulators (tests)
- Android SDK for device builds
- A Firebase project on the **Blaze** plan (Cloud Functions are required)

Setup and run instructions are added as each part lands.

## License

[MIT](LICENSE)
