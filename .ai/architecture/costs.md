# Cost estimate (Firebase, Blaze) — v0.1, 2026-12-05

**Answer:** One person or a group of 10 costs **$0 to about $1 a month**, because everything fits in the free tier. A community of 1,000 monthly users (300 a day) costs **about $30 a month in year 1 and about $70 a month in year 3**. Most of that is Firestore **reads**: every app start (or every return after 30 minutes away) re-reads every task in every project, archived ones included, and the archive keeps growing. SMS for sign-in is cheap in normal use but is the main **abuse** risk: India costs $0.07 per SMS, 7 times the US price.

This closes open question 5 ("Cost estimate") and answers question 7 ("Storage growth"): growth matters for reads more than for storage dollars.

## 1. Prices used

Prices were read on **2026-12-05** from the pages below. The functions run in `asia-south1` (`functions/src/config.ts`), and Firestore must be in the same region, so Mumbai prices are used.

| Item | Price | Free tier (per project / billing account) | Source |
|---|---|---|---|
| Firestore reads, Mumbai | $0.035 per 100k | 50k per day | cloud.google.com/firestore/pricing (regional table) |
| Firestore writes, Mumbai | $0.104 per 100k | 20k per day | same |
| Firestore deletes, Mumbai | $0.012 per 100k | 20k per day | same |
| Firestore storage, Mumbai | $0.104 per GiB-month | 1 GiB | same (hourly $0.000142466 × 730 h) |
| Firestore egress to devices | $0.12 per GiB | 10 GiB per month | same, "Internet data transfer" |
| Phone auth SMS, India (IN) | **$0.07 per SMS** | first 10 SMS per day | cloud.google.com/identity-platform/pricing |
| Phone auth SMS, United States | $0.01 per SMS | (same 10 per day) | same |
| Identity Platform MAU (phone is tier 1) | $0 up to 50k MAU | 50k MAU | same |
| Cloud Functions (gen 2 = Cloud Run, Mumbai is tier 1) | $0.40 per M requests, $0.000024 per vCPU-s, $0.0000025 per GiB-s | 2M requests, 180k vCPU-s, 360k GiB-s per month | cloud.google.com/run/pricing |
| Eventarc (Firestore triggers) | free for Google-source events | — | cloud.google.com/eventarc/pricing |
| Cloud Storage, Mumbai, Standard | $0.02 per GB-month; Class A $0.005 per 1k ops; Class B $0.0004 per 1k | **none** (free tier only for us-central1, us-west1, us-east1 buckets) | cloud.google.com/storage/pricing, firebase.google.com/pricing |
| Storage egress | $0.12 per GB | — | same |
| FCM push | free | — | firebase.google.com/pricing |
| Artifact Registry (function images) | per GB above free | 500 MB | firebase.google.com/pricing |

**Not verified, or the sources disagree:**

- The Mumbai Firestore and Storage prices come from the page's embedded regional table, not the visible default (the default shows us-central1: $0.03 / $0.09 / $0.15). Check them against Cloud Billing SKUs once billing is live.
- The two pages give different free tiers for Functions. firebase.google.com/pricing says 400K GB-s and 200K CPU-s, and the Cloud Run page says 360K GiB-s and 180K vCPU-s. This estimate uses Cloud Run's figures. Either way, usage stays far below the limit.
- *Unverified:* the default CPU per function (taken as 1/6 vCPU at 256 MiB), and that the `beforeUserCreated` blocking function needs the Identity Platform upgrade. Neither changes the totals, because MAU is free up to 50k.
- Firebase Phone Number Verification (SIM-based, no SMS) does **not** list India or the US as supported carriers today, so it is not an option for the main market.
- Artifact Registry above 500 MB is a guess: $0 to $1 a month, depending on the image cleanup policy.

## 2. Per-unit costs

How one task edit moves through the system:

```mermaid
flowchart LR
  A[Client update<br/>1 write] --> B[onTaskWrite<br/>1 invocation]
  B --> C[read project<br/>+ parent: 1-2 reads]
  B --> D[audit entries<br/>~1.2 writes]
  B -. new task only .-> E[number + derived fields<br/>1-2 writes, 2nd invocation]
  A --> F[every online listener<br/>1 read per device]
  E --> F
```

| Unit | Count | Cost | Notes |
|---|---|---|---|
| **App start, or return after >30 min** | 1 read per task in all your projects (live + archived) + ~60 other docs | 1,180 docs = **$0.0004** | Each project has 2 listeners in `apps/mobile/src/data/corpus.ts`. Firestore charges a full re-read when a listener has been disconnected for more than 30 minutes, even with offline persistence. |
| **Board open** | 0 reads if the corpus listener for that project is already attached; otherwise 1 per live task | 0 to 80 reads = $0 to $0.00003 | Assumes the SDK shares the identical `board` query (verify). |
| **Task open (History)** | 1 read per audit entry of that task, with no limit | 23 reads (guess) = $0.000008 | `useTaskHistory` has no `limit()`, so this grows with the task's age. |
| **Field edit** (status, title, date) | 2 writes, 1 invocation, 1 function read, plus 1 listener read per online device | **$0.0000035** with 3 devices | About **$3.50 per million edits** |
| **Task create** | ~4 writes (task, audit, task number + project counter), 2 invocations, ~3 function reads, ~3 listener reads per device | **$0.0000084** | |
| **Comment** (M2) | 1 comment + 1 audit + ~2 inbox writes, 1 invocation, ~3 reads | ~$0.000005 | FCM is free |
| **Audit storage per entry, default indexes** | 370 B document + 22 index entries × 244 B | **5.6 KiB** | 93% of it is index entries (see risk 3) |
| **Audit storage per entry, indexes exempted except `at`** | 370 B + 2 × 244 B | **0.86 KiB** | 6.5 times smaller |
| **Audit entry for one description autosave** | full old and new text (1 KB each) + indexes | ~12 KiB | Autosave fires 1 s after typing stops (`use-autosave.ts`), so one editing session writes ~10 of these (~120 KiB) |
| **Sign-in, India** | ~1.3 SMS (resends, typos) | **$0.09**; $0 while under 10 SMS a day | Session persists, so it is paid once per install |
| **Sign-in, US** | ~1.3 SMS | $0.013 | |

## 3. Monthly cost by scenario

**Usage assumptions** (all guesses, chosen to be plausible; the cost scales linearly with each):

| Input | Personal | Small group | Community |
|---|---|---|---|
| Users (MAU / daily active) | 1 / 1 | 10 / 8 | 1,000 / 300 |
| Projects visible per user × live tasks each | 5 × 30 | 6 × 100 | 8 × 80 |
| New archived tasks per project per month | 4 | 15 | 10 |
| App starts or >30 min returns per active user per day | 3 | 5 | 4 |
| Edits per active user per day (20% are creates) | 20 | 30 | 25 |
| Online devices per project at edit time | 1 | 3 | 3 |
| Task opens per day × History entries each | 10 × 23 | 20 × 23 | 15 × 23 |
| Comments per active user per day | 0 | 5 | 4 |
| Uploads per active user per day (400 KB average after compression) | 0.05 | 0.2 | 0.2 |
| Sign-ins per month | 1 per year | 1 | 150 (new users + new phones) |

**Result** (a typical month, using the average archive size for that year):

| Line | Personal Y1 | Personal Y3 | Group Y1 | Group Y3 | Community Y1 | Community Y3 |
|---|---|---|---|---|---|---|
| Reads per day | 1.3k | 2.7k | 53k | 141k | 1.56M | 3.91M |
| Firestore reads | $0 | $0 | $0.03 | $0.97 | **$16.1** | **$41.1** |
| Firestore writes (0.05k / 0.7k / 23k per day) | $0 | $0 | $0 | $0 | $0.09 | $0.09 |
| Firestore egress (~1 KB per read) | $0 | $0 | $0 | $0 | $4.1 | $12.1 |
| Firestore storage | $0 | $0 | $0 | $0.16 | $1.3 | $6.8 |
| Functions (334k invocations, ~28k vCPU-s for community) | $0 | $0 | $0 | $0 | $0 | $0 |
| Storage files + egress | $0 | $0 | $0 | $0.03 | $0.5 | $0.9 |
| SMS (India) | $0 | $0 | $0 | $0 | $0 to $14 (~$7) | $0 to $14 (~$7) |
| Scheduler (2 jobs), FCM, Eventarc, MAU | $0 | $0 | $0 | $0 | $0 | $0 |
| **Total per month** | **$0** | **$0** | **~$0.05** | **~$1.2** | **~$30** | **~$70** |

Add $0 to $1 a month for Artifact Registry in every scenario. The free tier has the biggest effect on the group: it uses about 53k of the 50k free reads per day, so it sits right at the edge in year 1.

**How it scales:** reads grow with active users × app starts × tasks visible. At 10,000 MAU with the same habits, reads cost about **$166 a month** in year 1 and SMS about **$115 a month** (1,950 SMS minus ~300 free). From that point, SMS stops being a rounding error.

## 4. Growth over 1 and 3 years (retention: keep everything)

| Data | Personal | Group | Community, default indexes | Community, audit indexes exempted |
|---|---|---|---|---|
| Firestore added per month | 5 MB | 75 MB | 2.3 GB (audit 1.8, tasks + comments 0.56) | 0.82 GB |
| Firestore at 1 year | 64 MB | 0.9 GB | **28 GB** ($2.8 a month) | 9.9 GB ($0.9 a month) |
| Firestore at 3 years | 0.19 GB | 2.7 GB | **84 GB** ($8.2 a month) | 30 GB ($2.9 a month) |
| Files added per month | 0.6 MB | 20 MB | 0.73 GB | — |
| Files at 1 / 3 years | 7 / 22 MB | 0.23 / 0.7 GB | 8.8 / 26 GB ($0.18 / $0.53 a month) | — |

Storage itself stays cheap: under $10 a month at 3 years even with default indexes. The real cost of growth is the **archived-task listener**. It turns every stored archived task into a read on every app start, and that is why community reads go from $16 to $41 a month between year 1 and year 3. Old audit entries cost reads only when someone opens that task's History.

## 5. Top cost risks, ranked

| # | Risk | Share of the community bill | Distance to pain | Mitigation | Effect |
|---|---|---|---|---|---|
| 1 | **Listener fan-out on app start**: 2 listeners per project, including all archived tasks, fully re-read after 30 min away | 55-60% (reads), plus ~15% (egress, which follows reads) | Linear in DAU and grows every month the archive grows; $166 a month at 10k MAU | (a) Don't attach the `archived` listener at start; search archived tasks only when the user asks. (b) Delta sync: read from cache, then query `updatedAt > lastSync` (soft delete already makes deletes visible as updates). (c) The collection-group query with `memberIds` on tasks (open-questions scale note) reduces listener count, not reads. | Community Y3 reads: $41 → **~$10** with (a), → **~$2.4** with (b) |
| 2 | **SMS cost and SMS-pumping abuse** (India $0.07, some countries $0.16) | ~$7 now; unbounded under attack | An attack of 10k SMS costs **$700**. Budget alerts warn but do not stop spending. | Allow SMS only to IN and US (Identity Platform "SMS regions"); enforce App Check (Play Integrity, App Attest) for Auth; set per-IP and per-project SMS quotas; set a budget alert plus a Pub/Sub kill switch that turns off phone sign-up; keep test numbers for e2e (already used); never force re-login. | Limits the worst day to the quota you set |
| 3 | **Audit entry size**: 22 automatic index entries per entry (5.6 KiB stored for 370 B of data); description autosave writes the full old and new text every 1 s pause | 10% now, growing; never shrinks under keep-forever | 84 GB at 3 years for community | Add `fieldOverrides` in `firestore.indexes.json` exempting `actorId`, `actorKind`, `type`, `field`, `old`, `new`, `meta` on the `audit` group (keep `at`, which History orders by). Store at most ~500 characters plus a hash for long `old`/`new` text. Audit descriptions once per editing session (on blur) rather than per autosave. Also add `limit(50)` with paging to `useTaskHistory`. | Audit storage drops 6.5×; 84 → ~30 GB at 3 years |
| 4 | Storage files in Mumbai (no free tier); cover images loaded full size on boards | <2% | Grows only if covers or originals are re-downloaded per view | Make a small thumbnail on the device at upload; set long `Cache-Control`; run a lifecycle rule or scheduled cleanup for orphan uploads (file uploaded, task doc never written) | Keeps egress near $0.4 a month |
| 5 | Trigger loop or retry storm in `onTaskWrite` (it writes back to the task it was triggered by) | $0 today (334k of the 2M free invocations) | A loop bug multiplies writes and invocations; `maxInstances: 10` caps the rate, not the total | Keep the "derived fields are not audited, so it settles" invariant under test; alert on invocations per hour. Failed events are tried again (KD-48): waits of 10 s to 10 min and an end after an hour keep that to about 12 tries an event | — |

`sendDueReminders` runs every 15 min: 2,920 runs a month at 1 read or more each, which costs nothing. Scheduler's 3 free jobs cover it and `sendDigest`.

## 6. Math (calc.py lines, rerunnable)

```text
rp = $0.035 / 100k                 -> $3.5e-7 per read
wp = $0.104 / 100k                 -> $1.04e-6 per write
docname = (9+21+6+21+6+41+16) B    -> 120 B   (projects/p/tasks/t/audit/e)
parentname = (9+21+6+21+16) B      -> 73 B
auditdoc = docname + 218 B + 32 B  -> 370 B
idx = docname + parentname + 7 B + 12 B + 32 B   -> 244 B (collection-scope entry)
audit_default = auditdoc + 22 * idx              -> 5.6 KiB
audit_exempt  = auditdoc + 2 * idx               -> 858 B
edit_cost_status = 2*wp + 1*rp + 3*rp            -> $3.48e-6
create_cost = 4*wp + 3*rp + 3*3*rp               -> $8.36e-6
community reads/day Y1 = 300 * (4*1180 + 25*3*1.2 + 15*23 + 25*1.3 + 4*3) -> 1.56M
read bill Y1 = (1.56M - 50k) * 30.4 * rp         -> $16.1
read bill Y3 (corpus 3140)                       -> $41.1
egress Y1 = (44.2 GiB - 10 GiB) * $0.12/GiB      -> $4.1
Firestore growth = 300*30.4*(25*6.89 KB + 4*5.74 KB) + other 0.556 GB -> 2.34 GB/month
36 * 2.34 GB                                     -> 84 GB
storage Y3 typical = (30.5 * 2.34 GB - 1 GiB) * $0.104/GiB/month -> $6.8
SMS = 150 * 1.3 * $0.07                          -> $13.7 (before 10/day free)
SMS at 10k MAU = (1950 - 304) * $0.07            -> $115
mitigation (a) = (300*(4*700 + 480) - 50k) * 30.4 * rp -> $9.9
mitigation (b) = (300*(4*110 + 480) - 50k) * 30.4 * rp -> $2.4
functions CPU = 334k * 0.5 s * 0.167 vCPU        -> 27.9k vCPU-s (free: 180k)
```

Index-entry rule (firebase.google.com/docs/firestore/storage-size): document name + parent document name + field name + value + 32 B. With no `fieldOverrides` today, every audit field and `meta` subfield gets an ascending and a descending entry (~11 fields × 2 = 22).

## 7. Bottleneck and what would change this

- **Bottleneck:** Firestore reads from the corpus listeners. Egress comes second, because it follows reads. SMS comes third, and it is the only line that an outsider can drive.
- **Most sensitive guess:** app starts or >30 min returns per active user per day (4), multiplied by tasks visible per user (~1,200). Reads double if either doubles. **Measure it:** in the release build, count snapshot docs with `fromCache == false` per session, and compare with Firestore's *Usage* tab (reads per day ÷ DAU). If reads per DAU per day are far from ~5,000 (community Y1), rescale section 3.
- **Second guess:** audit entries per edit (1.2) and description autosave frequency. Read the real number from the audit collection's document count ÷ task writes in the emulator e2e runs.

**What it implies:** keep-forever retention is affordable as storage. Make the start-up listeners cheap (mitigation 1a, then 1b), lock down SMS (risk 2), and add the audit index exemptions before M2 adds comment volume. Exemptions apply only to new writes, so adding them later leaves the old index entries in place.

## 8. M3 additions: presence (Realtime Database) and fan-out (backend-m3, 2026-12-05)

**Answer:** M3 adds about **$0 a month** in every scenario above. Presence traffic stays inside the Realtime Database free tier even at 10,000 MAU, and the new Firestore fan-outs only run when a task actually has Linked tasks, so tasks without them cost nothing extra.

Prices for the Realtime Database are the ones quoted in ux-spec E55 (about $5 per GB-month stored and $1 per GB downloaded; free tier 1 GB stored and 10 GB a month downloaded; 200k simultaneous connections per database). *Unverified today:* they were not re-read from firebase.google.com/pricing for this note.

| Item | What runs | Per unit | Community (300 DAU) |
|---|---|---|---|
| Presence | The app connects to RTDB only while T3 of a shared task is open: one ~100 B entry, a listener on that task, ~100 B per arrival or departure, plus ~3.5 KB TLS/connection overhead per connect | ~4 KB per task open | 300 × 15 opens × 4 KB ≈ 18 MB/day ≈ **0.55 GB/month** (free tier 10 GB). 10k MAU ≈ 5.5 GB/month, still free |
| `taskAccess` lists | Function-written `{pid: true}` per task (~40 B per person) | ~200 B per task | 100k tasks ≈ 20 MB stored (free tier 1 GB). RTDB writes are not billed per operation |
| `taskAccess` fan-out on member changes | `onProjectWrite` reads the project's live tasks (1 read each) and sends one multi-path RTDB update | N reads per member change | A member change in a 100-task project ≈ 100 reads ≈ $0.000035; rare |
| Linked task fan-out | Only when the original has `mirrorTotal > 0`: 1 collection-group query (k reads), per Linked task 1 write, then a recount (k reads + 1) | ≈ 2k + 2 reads, k writes per relevant edit | Negligible: a task with 2 Linked tasks costs ~6 reads + 2 writes per title/status/due edit (~$0.000004) |
| Status rows for adders (A49) | Only when `mirrorCount > 0` and the status moved: k reads | k reads | Negligible |
| Project rename/archive/member change | Collection-group query on `source.projectId` + 1 read per original that has Linked tasks | reads ≈ Linked tasks of the project | Rare |
| Move to project | Reads every subcollection doc once to copy and once to delete; writes and deletes each once | ≈ 2n reads, n writes, n deletes (n = comments + History + attachments + time + relations) | A task with 60 docs ≈ $0.0002; rare, online only |
| Repeat created | 1 subtask query, 1 transaction, 2 History writes, the new task's own triggers | ~6 reads, ~4 writes | Negligible |
| Time entry | Trigger re-reads the task's entries (n) + 1 History write + 1 task update | n + 1 reads, 2 writes | Negligible |
| Daily summary | `sendDigest` every 15 min: 1 query (≥ 1 read even when empty) = 2,880 reads/month; per person who opted in: prefs + tasks due/overdue + yesterday's unread rows + 1 row + 1 person update | ~10 reads, 2 writes per person-day | If 30% opt in: ~3k reads/day ≈ **$0.03/month**. Uses the 2nd of the 3 free Scheduler jobs |

Notes:

- The collection-group field overrides on `tasks.source.taskId` / `source.projectId` add index entries only to Linked task docs (other tasks don't have the field), so their storage cost is tiny.
- Risk: a project with thousands of tasks makes each member change re-write that many RTDB access lists in one Function run (batched 500 paths per update). Still cheap, but it is the largest single burst M3 adds; watch the run time if a project grows past ~10k tasks.
- What waits for approval (KD-91): the daily summary runs 1 more query per person (≥ 1 read, plus 1 per waiting task and 1 per project of those), and a task with an approver gets 1 more write when it starts and 1 when it stops waiting. No listener per project.
- Moving a task copies its History, so a moved task's storage is written twice (old copy deleted afterwards); deletes are $0.012 per 100k.

### Bulk changes (KD-57)

Per task on top of a single edit: about 3 reads (record, part, sending) and 1 to 2 writes (the part, a share of the row). 1,000 tasks add about 5,000 operations, about $0.003. Pushes and Inbox rows go down: one per person for the change instead of one per task.

## 9. M4 additions: rules, field clean-up, import, export, templates (backend-m4, 2026-12-05)

**Answer:** M4 adds **well under $1 a month** in every scenario above. Rules cost nothing in projects without active rules (one integer on the project doc, already read by `onTaskWrite`); the only new recurring item is Storage for import uploads and export files, which are small and deleted within a day.

Prices: Firestore Mumbai ≈ $0.035 per 100k reads, $0.104 per 100k writes; Cloud Storage (asia-south1) ≈ $0.023 per GB-month plus operations, no free tier in that region. *Unverified today:* not re-read from the pricing pages for this note.

| Item | What runs | Per unit | Community (300 DAU) |
|---|---|---|---|
| Rule gate | `onTaskWrite` reads `activeRuleCount` from the project doc it already loaded | 0 extra | $0 for projects without rules |
| Rule run | Rules list cached per instance by `rulesVersion` (1 query per change); per run: 2 reads (the rule, the run record), 1 task write + 1 run doc, the task's own `onTaskWrite` (≈ 3 reads, 1–3 History writes), old run records deleted at most once per rule in 10 minutes per instance (up to 450 reads and 400 deletes, KD-56); owner time zone cached 60 s | ≈ 6 reads, 4 writes | If 10% of edits match a rule: 300 × 30 edits × 0.1 × 11 ops ≈ 10k ops/day ≈ **$0.25/month** |
| Rule pause | 1 rules query + 1 write + 1 project History + 1 Inbox row per paused rule | rare | Negligible |
| Field / option delete | 1 query (n reads) + n task writes + n History writes; each write runs `onTaskWrite` (no rules: bulk origin) | ≈ 4n ops | A field on 200 tasks ≈ 800 ops ≈ $0.0007; rare |
| Import of 2,000 tasks | Payload download, ≈ 2,000 task + 2,000 History writes, 2,000 `onTaskWrite` runs (≈ 6k reads, numbering skipped), relations, ≤ 30 order queries, Inbox rows; RTDB access lists | ≈ 10k reads, 6k writes, 2k invocations | ≈ $0.01 per import; rare |
| Export of a 1,000-task project, JSON with History | tasks + per task: links, attachments, time entries, comments, History (≈ 20 reads each) | ≈ 20k reads | ≈ $0.007 per export; CSV ≈ 1k reads |
| Storage | Upload ≤ 5 MB (deleted when the import ends); export file (≈ 100 KB–5 MB, 1-day lifecycle) | ≈ $0.0000008 per MB-day | < $0.01/month |
| Templates | Create: 1 project + member + rules + ≤ 50 starter tasks (each with its own `onTaskWrite`); save: rules + tasks reads, 1 write | ≈ 150 ops | Negligible |

Notes:

- Each rule run is its own task write, so it also runs `onTaskWrite` once more: a busy rule roughly doubles the trigger cost of the edits it matches. Nothing caps how often a rule runs (KD-56): 10,000 runs in one change is ≈ 100,000 ops, about $0.06. Rules start only on a person's change, so they cannot start each other. Run records are kept for a day, so a very large change leaves one small document per run until the rule runs again a day or more later.
- Signed export URLs use the IAM `signBlob` API (free); if the runtime account can't sign, the app reads the file through Storage rules instead (same cost).
- Risk: the import trigger runs up to 540 s with 1 GiB; a 2,000-task import is ≈ 10 batches plus 2,000 trigger runs (≈ 2k × 0.3 s × 0.167 vCPU ≈ 100 vCPU-s), well inside the free 180k vCPU-s.
