# Karyavali — .ai/ workspace

Single home for all product, design, architecture and decision docs. Working name: **Karyavali** (OSS collaborative Kanban, Jira-inspired, phone-contact based).

## Folder map

| Folder | Purpose |
|---|---|
| `old/` | Source material from the previous app (Kamdhenu Handoff). Read-only reference. |
| `product/` | Vision, principles, glossary (Jira term → our term), personas. |
| `features/` | Jira feature inventory + our include/exclude decisions. Source of truth for scope. |
| `architecture/` | Stack, data model, Firebase structure, sync, security rules. |
| `design/` | UX principles, navigation, screen inventory, component notes. |
| `decisions/` | Short ADRs (one file per decision that is hard to reverse). |
| `process/` | How we work: review protocol, conventions, open questions. |
| `rfcs/` | One file per big feature, written and approved before it is built. |

## Key files

- [product/vision.md](product/vision.md) — what and why
- [product/glossary.md](product/glossary.md) — naming map (confirmed)
- [features/jira-inventory.md](features/jira-inventory.md) — every Jira feature, with decision status
- [features/decisions-log.md](features/decisions-log.md) — confirmed decisions, dated
- [architecture/stack.md](architecture/stack.md) — tech stack as currently understood
- [architecture/data-model.md](architecture/data-model.md) — Firestore data model (draft)
- [product/milestones.md](product/milestones.md) — v1 phasing M0 to M4 (approved)
- [features/whatsapp-share.md](features/whatsapp-share.md) — share a task via WhatsApp
- [features/planner-comparison.md](features/planner-comparison.md) — what to learn from Microsoft Planner (KD-46, proposals only)
- [features/bulk-actions.md](features/bulk-actions.md) — bulk actions on selected tasks (KD-48, proposals only)
- [engineering/decoupled-ui-plan.md](engineering/decoupled-ui-plan.md) — plan to split a shared core from separate phone, web and desktop UIs (KD-50, draft)
- [process/decision-conflicts.md](process/decision-conflicts.md) — conflicts found and resolved
- [process/open-questions.md](process/open-questions.md) — things still to settle
- [rfcs/README.md](rfcs/README.md) — how big features go from a task tagged RFC to approved slices
- [process/play-store.md](process/play-store.md) — Google Play release: Data safety, permissions, listing, store graphics, Play Console steps

## Rules

1. Nothing is "in scope" until it is marked `IN` in the inventory and logged in decisions-log.
2. Status values: `?` undecided, `IN` v1, `LATER` post-v1, `OUT` never/not now.
3. Update docs in the same step as the decision, not later.



