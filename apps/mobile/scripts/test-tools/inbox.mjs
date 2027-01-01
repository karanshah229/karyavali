/**
 * A filled Inbox for pictures and checks (KD-104): one row of most kinds, a long task name, four
 * things about one task, daily summaries of four days. karyavali-dev test users only. Written as the Functions write
 * them, with Application Default Credentials and firebase-admin from functions/node_modules (as
 * pair-web.mjs); the rows lead nowhere. `clear()` takes them away again.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'karyavali-dev';
/** Ids of the rows made here: a run that was stopped is cleaned up by the next one. */
const PREFIX = 'sample-';
/** testID of the newest one. */
export const FIRST_SAMPLE_ROW = `inbox.row-${PREFIX}00`;

/** testID of the sixth row of "For you" when nothing else is unread. */
export const SIXTH_SAMPLE_ROW = `inbox.row-${PREFIX}21`;

/** testID of the row that holds four: a nudge, a mention, the nudge before it, being assigned. */
export const MERGED_SAMPLE_ROW = `inbox.row-${PREFIX}03`;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LONG = `Ask the building manager when the lift can be reserved ${'for the big furniture '.repeat(20)}`;

/** [minutes ago, type, actor (1 to 3, or null), what else, read]. */
function samples([asha, ravi, meera]) {
  const home = { projectName: 'Home move' };
  const task = (taskTitle, more) => ({ meta: { ...home, taskTitle, ...more } });
  const summary = (overdue, updates, excerpt) => ({
    excerpt,
    meta: { dueToday: 2, overdue, updates, digestTime: '08:00' },
  });
  const badges = {
    taskId: 'sample-badges',
    meta: { projectName: 'School trip', taskTitle: 'Order the name badges' },
  };
  return [
    [2, 'approval_asked', ravi, task('Clean the van')],
    [
      12,
      'mentioned',
      asha,
      {
        ...task('Book the moving van'),
        excerpt:
          '@Tour can you ask if they bring boxes? We have only four left, and the shop closes.',
      },
    ],
    [
      20,
      'status_moved',
      meera,
      {
        ...task('Pack the kitchen', { statusName: 'Packing' }),
        types: ['commented', 'status_moved'],
        count: 3,
        actorIds: [meera, asha],
      },
    ],
    [45, 'nudged', meera, badges],
    [50, 'assigned_tasks', asha, { meta: { projectName: 'Book club', taskCount: 4 } }],
    [
      55,
      'assigned',
      null,
      { meta: { projectName: 'Personal', taskTitle: 'Buy milk', ruleName: 'Weekly shop' } },
    ],
    [
      58,
      'daily_summary',
      null,
      summary(1, 5, 'Overdue: Renew the passport\nToday: Buy milk and Clean the van'),
    ],
    [59, 'status_moved', ravi, task(LONG, { statusName: 'Waiting for an answer' })],
    [
      DAY / MINUTE,
      'completed',
      asha,
      { meta: { projectName: 'Book club', taskTitle: 'Return the books' } },
      true,
    ],
    [
      DAY / MINUTE + 1,
      'commented',
      asha,
      {
        ...task('Book the moving van'),
        count: 3,
        actorIds: [asha, ravi, meera],
        excerpt: 'The big one is free on Saturday.',
      },
      true,
    ],
    [DAY / MINUTE + 2, 'daily_summary', null, summary(1, 3, 'Overdue: Renew the passport')],
    [
      DAY / MINUTE + 3,
      'due_reminder',
      null,
      task('Renew the passport', { reminderKind: 'due_today' }),
      true,
    ],
    [
      (2 * DAY) / MINUTE,
      'replied',
      ravi,
      { ...task('Measure the sofa'), excerpt: 'It fits.' },
      true,
    ],
    [(2 * DAY) / MINUTE + 1, 'daily_summary', null, summary(0, 9, 'Today: Measure the sofa'), true],
    [
      (2 * DAY) / MINUTE + 2,
      'added_to_project',
      meera,
      { meta: { projectName: 'School trip' } },
      true,
    ],
    [(2 * DAY) / MINUTE + 3, 'sent_back', asha, task('Paint the wall'), true],
    [
      (3 * DAY) / MINUTE,
      'import_done',
      null,
      { meta: { projectName: 'Book club', written: 12 } },
      true,
    ],
    [(3 * DAY) / MINUTE + 1, 'daily_summary', null, summary(2, 0, 'Overdue: Two things'), true],
    // At the end, so that the ids above stay: the rest of "Order the name badges".
    [46, 'mentioned', ravi, { ...badges, excerpt: '@Tour do they need the surnames as well?' }],
    [47, 'nudged', meera, badges],
    [48, 'assigned', meera, badges],
    // The sixth in "For you": it is behind "Show 1 more".
    [57, 'import_stopped', null, { meta: { projectName: 'Book club', written: 40, total: 52 } }],
  ];
}

/** Fills the Inbox of test user `user`; resolves to `clear`. */
export async function fillInbox(user) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const require = createRequire(path.join(root, 'functions/package.json'));
  const { initializeApp, getApps, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');
  const app =
    getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: PROJECT });
  if (app.options.projectId !== PROJECT) throw new Error('The sample Inbox is for dev only.');
  const db = getFirestore(app);
  const pidOf = async (n) => {
    const phone = `+91${process.env[`KV_PHONE_${n}`] ?? `900000000${n}`}`;
    const found = await db.collection('people').where('phoneE164', '==', phone).limit(1).get();
    if (found.empty) throw new Error(`Test user ${n} has not signed up on ${PROJECT}.`);
    return found.docs[0].id;
  };
  const inbox = db.collection(`people/${await pidOf(user)}/inbox`);
  const clear = async () => {
    const batch = db.batch();
    for (const d of (await inbox.get()).docs) if (d.id.startsWith(PREFIX)) batch.delete(d.ref);
    await batch.commit();
  };
  const actors = await Promise.all([1, 2, 3].map(pidOf));
  await clear();
  const now = Date.now();
  const batch = db.batch();
  for (const [i, [minutes, type, actor, more, read]] of samples(actors).entries()) {
    const at = Timestamp.fromMillis(now - minutes * MINUTE);
    const id = `${PREFIX}${String(i).padStart(2, '0')}`;
    const { meta, ...rest } = more;
    batch.set(inbox.doc(id), {
      type,
      types: [type],
      count: 1,
      mergeable: false,
      projectId: null,
      taskId: null,
      commentId: null,
      actorIds: actor ? [actor] : [],
      excerpt: null,
      groupKey: id,
      meta,
      last: { type, actorId: actor, meta },
      createdAt: at,
      firstAt: at,
      readAt: read ? at : null,
      ...rest,
    });
  }
  await batch.commit();
  return clear;
}
