# Progress log

Newest last. Format: `date time · who · what`.

2026-11-29 · orchestrator · User approved coding. Instructions: parallel sub-agents, orchestrator stays available, codify all checks, shadcn RN + Expo, fresh UX validation, phone shared with lendshelf, force-push allowed.
2026-11-29 · orchestrator · Environment checked (see engineering/m0-plan.md). Installed firebase-tools 15.37.0. Installing Temurin JDK 21 for emulators.
2026-11-29 · orchestrator · Reviewed old repo (11 commits, SDK 57 starter). Decision: fresh start; salvaged product reference, screenshots, prompts, ADR into .ai/old/. Old main to be tagged archive/v0-starter before force-push.
2026-11-29 · orchestrator · Wrote engineering/m0-plan.md (layout, gates, agents, phone lock).
2026-11-29 · orchestrator · Phone lock protocol agreed with lendshelf session (10-min refresh, 30-min stale).
2026-11-29 · orchestrator · Tagged old main as archive/v0-starter; force-pushed fresh main (a5e7b35) with docs + skeleton.
2026-11-29 · orchestrator · Wave 1 started in parallel: ux-validator, backend, mobile-scaffold, infra.
2026-11-29 · infra · Provisioned karyavali-dev with scripts/provision-firebase.mjs (idempotent, rerun clean): APIs, Functions v2 IAM, Firestore (default) asia-south1, RTDB karyavali-dev-default-rtdb asia-southeast1, Identity Platform + phone auth (SMS IN only, 5 test numbers), Android/iOS apps com.karyavali.app with RN debug SHA-1/256, secret PHONE_HMAC_SECRET (64-char hex, compute SA accessor). Dev app configs via `npm run firebase:config`. Root tooling: husky (lint-staged --no-stash, commitlint), prettier (md not formatted), scripts/run-all.mjs, `npm run check`. SonarQube CE in Docker + `npm run sonar`. CI workflow, dependabot, PR/issue templates, CONTRIBUTING.md.
