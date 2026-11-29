# M1 Solo board — build plan

Scope: `product/milestones.md` M1. Screens: `design/ux-spec.md` §11 (T1, J1–J11, T2–T9, X1), flows F1 and F8, components §9, interactions §14, copy §16, a11y §17.

## M0 result (2026-11-29)

All exit criteria met: OTP sign-in on Pixel + emulator, contacts matching, live History written by Functions with the correct actor, `npm run check` green locally and in CI, 6/6 Maestro flows on both devices, 0 a11y errors, 72 screenshot baselines.

## Agents and ownership

| Agent | Owns | Delivers |
|---|---|---|
| backend-m1 | `functions/`, `packages/shared/`, rules, indexes, `firebase.json` | Write contracts (doc builders + validators in shared), rules for projects/tasks/subtasks/checklist/archive/soft delete/pins, ancestorIds + statusCategory maintenance, M1 History event set, indexes, tests, deploy to dev |
| mobile-board | `apps/mobile/src/data/`, `src/features/projects/`, `src/features/board/`, `src/features/quick-add/`, `src/components/ui/` additions, project routes, tab/app layouts | Data layer (queries + mutations, offline), J1–J11, T2 quick add, Board + List views, drag + "Move to…", filters/sort, pin, archive |
| mobile-task | `src/features/tasks/`, `src/features/my-tasks/`, `src/features/search/`, `src/features/history/`, task routes | T1 My Tasks, T3 task detail, T4–T9 pickers/editor/full history, X1 Search |
| e2e (later) | `apps/mobile/maestro/`, test scripts | M1 flows, screenshots, a11y on emulator + Pixel |

Shared rules: strings go in feature-local `strings.ts` files (merged into i18n later); anything needed from another agent's area is requested through the orchestrator. Orchestrator commits.

## Order

1. backend-m1 publishes shared builders/types first (announced via orchestrator); mobile-board publishes the `src/data/` API next.
2. mobile-task starts with UI that doesn't need data (pickers, history renderer, detail layout) and wires data when the API lands.
3. Release APK → e2e on emulator, then Pixel under the lock.
