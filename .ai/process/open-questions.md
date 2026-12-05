# Open questions

- Data model open points (mirror snapshot privacy, search index, offline short IDs, retention, cost, naming): see architecture/data-model.md.
- Audit trail design: write path (Cloud Function triggers vs client batch writes, since clients can forge entries), tamper-resistance via security rules, retention, storage cost, and offline-created changes (use server timestamp on sync, keep device time too).
- Audit trail for linked mirrors: does the history show on both the source and the mirror?
- Milestone phasing of v1 (everything chosen so far is IN; decide order after the walkthrough).
- Presence and share-link need Firestore/RTDB cost and security thinking (share link for non-members: read-only? expiry?).
- Custom fields: types supported (text, number, date, select?) and whether they appear on cards.
- RESOLVED 2026-12-05 (decisions-log): Completion modes are "Anyone completes" (default) and "Everyone completes".
- Linked-mirror semantics: who can edit the mirror, which fields sync, behaviour when source is deleted or the owner removes access.
- RESOLVED 2026-12-05 (decisions-log): Invites go through the system share sheet; what a dormant person sees before joining is specified in the M2 UX spec.
- Cost estimate (architecture/costs.md) and storage growth with unlimited retention.


- Follow-up: move ContactMatch type into @karyavali/shared (currently mirrored in apps/mobile/src/lib/firebase/callables.ts and functions/src/people/service.ts).
- PRIVACY.md and TERMS.md are drafts; revise before any public release.
- Scale: on-device Search and project open-counts attach 2 task listeners per project (shared, ref-counted since 2026-11-30). Fine for personal use; revisit with a denormalised collection-group query (e.g. memberIds on tasks) before projects-per-user grows large. Firestore read cost too.
- Cost follow-ups (architecture/costs.md, 2026-12-05): (a) mobile: do not attach the archived-tasks listener at app start (load on demand), later consider delta sync on updatedAt; add limit(50) to useTaskHistory with "Show all" paging. (b) SMS hardening before any public release: restrict SMS regions to India and the US, enforce App Check on Auth, SMS quotas, budget-triggered kill switch for phone sign-up. (c) Measure real reads per session (fromCache == false) in the release build to replace the 4-starts-per-day guess.
