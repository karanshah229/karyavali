/**
 * M2a shared work on two devices at once (m2-plan exit test, without push): user A (test user 1,
 * the emulator) and user B (test user 2, the phone). Run with `npm run e2e:pair`.
 *
 *  1. A creates "Shared <RUN>", J12 -> Add -> T10 (Add to project) picks "Ravi Contact" (= user 2)
 *     as Member; B sees the project appear live.
 *  2. A assigns a task to You + Ravi, "Everyone completes"; B marks their part (1 of 2, My Tasks
 *     "Waiting on others"); A marks theirs -> the task is Done on both.
 *  3. Comments: B comments with an @mention of A; A replies in the thread, reacts, edits; B deletes
 *     their comment (placeholder, since it has a reply); A sees it and History "deleted a comment".
 *  4. Task-only access: A assigns a task in "Private <RUN>" (B not a member) -> B finds it in
 *     My Tasks with the access note, comments, changes status, then "Unassign me".
 *  5. Viewer: A makes B a Viewer while B has a task open -> the composer turns into
 *     "You can view this task." live; then Member again.
 *  6. A transfers ownership to B (online); B, now Owner, removes A with "Remove and unassign";
 *     A's open Members screen becomes unavailable. B archives the project.
 * Relations / T13 are covered by the single-device flow m2a-relations.
 */
const STEPS = [
  ['b', '01-b-start.yaml'],
  ['a', '02-a-share.yaml'],
  ['b', '03-b-live.yaml'],
  ['a', '04-a-assign.yaml'],
  ['b', '05-b-part.yaml'],
  ['a', '06-a-complete.yaml'],
  ['b', '07-b-comment.yaml'],
  ['a', '08-a-reply.yaml'],
  ['b', '09-b-delete.yaml'],
  ['a', '10-a-sees-deleted.yaml'],
  ['a', '11-a-private.yaml'],
  ['b', '12-b-task-only.yaml'],
  ['a', '13-a-task-only-result.yaml'],
  ['b', '14-b-open-other.yaml'],
  ['a', '15-a-viewer.yaml'],
  ['b', '16-b-read-only.yaml'],
  ['a', '17-a-transfer.yaml'],
  ['b', '18-b-remove.yaml'],
  ['a', '19-a-removed.yaml'],
  ['b', '20-b-cleanup.yaml'],
];

export default {
  name: 'M2a - Two devices: share, assign, comment, roles',
  tags: ['m2a', 'two-device'],
  devices: 2,
  async run(ctx) {
    // KV_PAIR_FROM=<step file> resumes a run part-way (debugging only).
    const from = process.env.KV_PAIR_FROM;
    let on = !from;
    for (const [who, file] of STEPS) {
      if (!on && file === from) on = true;
      if (!on) continue;
      ctx.log(`${who.toUpperCase()} ${file}`);
      await ctx[who].maestro(file);
    }
  },
};
