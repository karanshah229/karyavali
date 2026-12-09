# Working on Karyavali

- All product, design and engineering docs live in `.ai/`. Start with `.ai/README.md`.
- Scope is governed by `.ai/features/jira-inventory.md` and `.ai/features/decisions-log.md`. Do not build anything marked OUT.
- UI words must follow `.ai/product/glossary.md` (View, Status, History, Linked task, Relations, People...).
- Layout and quality gates: `.ai/engineering/m0-plan.md`. Progress: `.ai/engineering/progress-log.md`.
- Each of `apps/mobile`, `functions`, `packages/shared` is an independent npm project. Install inside it, not at the root.
- Firebase: develop and test on `karyavali-dev`. `karyavali-prod` is live for the owner and their circle: touch it only to deploy a release that passed the gates (`--project karyavali-prod`), never for tests or seed data. Never touch `kamdhenu-todo`. Always pass `--project` to gcloud/firebase; never change global gcloud config.
- Java 21 is needed for emulators; set JAVA_HOME per command, do not change it globally.
- Commits follow Conventional Commits (subject starts lowercase).
- Shared machine: never run `gradlew --stop`, kill java/gradle processes, or stop the Android emulator/daemons you did not start. Other projects (lendshelf) build in parallel. Stop only your own processes by PID.
- The USB phone is shared: use `scripts/phone-lock.mjs` before any device work.
