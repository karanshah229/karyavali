#!/usr/bin/env node
/**
 * Two people on the web app against the local emulators, for access that no single test user shows:
 * someone assigned to a task, outside the project, edits it and all its subtasks, also offline (KD-77),
 * and has the project in Projects, with only those tasks (KD-79). Then moving 250 tasks to another
 * project, a job of the server (KD-62): progress, the app closed meanwhile, a task that can't move;
 * and copies and Linked tasks of several tasks (KD-63), and a file of several tasks (KD-64);
 * and being in a project with own tasks only until removed (KD-103);
 * and a relation to a task that is deleted and restored, for both of them (KD-85);
 * and what waits for approval in the Inbox until it is decided, and deciding it there: approve, send
 * back, a photo, offline, somebody else faster (KD-104);
 * and how times are shown, and the subtasks in a WhatsApp message of someone outside the project (KD-98).
 * The dev build runs with its Firebase addresses pointed at the emulators; every request to
 * a real Firebase project is refused. Rules and Functions are the ones in this checkout.
 *
 *   npm run build:web && npm --prefix ../../functions run build && npm run e2e:shared-web
 *
 * Screenshots, and axe-core (as in a11y-web.mjs) on the screens this access changes, in light and
 * dark, wide, narrow and at 400 % zoom: web-artifacts/e2e-shared/. Needs Java 21 for the emulators.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';

import { launch, mobileRoot, passSetup, serveDist, VIEWPORTS } from './test-tools/web.mjs';

const { allow } = JSON.parse(
  readFileSync(path.join(mobileRoot, 'scripts/a11y-web-allowlist.json'), 'utf8'),
);
const PROJECT = 'demo-karyavali';
const functionsRoot = path.resolve(mobileRoot, '../../functions');

// Starts itself again inside the emulators.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  const self = fileURLToPath(import.meta.url);
  const { status } = spawnSync(
    process.execPath,
    [
      'scripts/firebase.mjs',
      'emulators:exec',
      '--config',
      '../firebase.test.json',
      '--project',
      PROJECT,
      '--only',
      'auth,firestore,functions,storage,database',
      `node "${self}"`,
    ],
    { cwd: functionsRoot, stdio: 'inherit' },
  );
  process.exit(status ?? 1);
}

const req = createRequire(path.join(functionsRoot, 'package.json'));
const load = (name) => import(pathToFileURL(req.resolve(name)).href);
const { initializeApp } = await load('firebase-admin/app');
const { getFirestore, FieldValue } = await load('firebase-admin/firestore');
initializeApp({ projectId: PROJECT });
const db = getFirestore();

const out = path.join(mobileRoot, 'web-artifacts', 'e2e-shared');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const server = await serveDist();
const browser = await launch();
const errors = [];
const reached = new Set();
const people = {};

async function until(read, what, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** A new person in their own browser, signed in with the code the Auth emulator made. */
async function signUp(name, phone) {
  const context = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
  context.setDefaultTimeout(30_000);
  await context.addInitScript(() => {
    globalThis.__FIREBASE_DEFAULTS__ = {
      emulatorHosts: {
        auth: '127.0.0.1:29099',
        functions: '127.0.0.1:25001',
        database: '127.0.0.1:29000',
        storage: '127.0.0.1:29199',
      },
    };
  });
  await context.route(/^http:\/\/localhost:\d+\/.*\.js(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      // The bucket the Functions emulator writes to.
      .replaceAll('karyavali-dev.firebasestorage.app', `${PROJECT}.appspot.com`)
      .replaceAll('"karyavali-dev"', `"${PROJECT}"`)
      .replaceAll('\\"karyavali-dev\\"', `\\"${PROJECT}\\"`)
      .replace(/="firestore\.googleapis\.com",(\w+)=!0/, '="127.0.0.1:28080",$1=!1');
    await route.fulfill({ response, body });
  });
  // The route added last wins: nothing may reach a real project.
  await context.route(/karyavali-(dev|prod)|firestore\.googleapis|cloudfunctions\.net/, (route) => {
    reached.add(new URL(route.request().url()).host);
    return route.abort();
  });
  const page = await context.newPage();
  people[name] = page;
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.addLocatorHandler(page.getByTestId('notify.priming-card'), () =>
    page.getByTestId('notify.priming-not-now').click(),
  );
  await page.goto(`${server.url}/phone`);
  await page.getByTestId('onboarding-phone.number-input').fill(phone);
  await page.getByTestId('onboarding-phone.continue').click();
  await page.getByTestId('onboarding-code.code-input').waitFor();
  const code = await until(async () => {
    const r = await fetch(
      `http://127.0.0.1:29099/emulator/v1/projects/${PROJECT}/verificationCodes`,
    );
    const { verificationCodes = [] } = await r.json();
    return verificationCodes.findLast((c) => c.phoneNumber.endsWith(phone))?.code;
  }, 'sign-in code');
  await page.getByTestId('onboarding-code.code-input').pressSequentially(code);
  await page.getByTestId('onboarding-profile.name-input').fill(name);
  await page.getByTestId('onboarding-profile.done').click();
  await passSetup(page);
  // Each account makes its own Personal project: that names the person.
  // The first triggers of a busy emulator can take longer than half a minute.
  const pid = await until(
    async () => {
      const found = await db.collection('peoplePublic').get();
      return found.docs.find((d) => JSON.stringify(d.data()).includes(`"${name}"`))?.id;
    },
    `${name} in people`,
    120_000,
  );
  return {
    page,
    context,
    pid,
    id: (testId) => page.getByTestId(testId).filter({ visible: true }).first(),
  };
}

let failed = false;
async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    failed = true;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 8).join('\n     ')}`);
    for (const [who, page] of Object.entries(people))
      await page.screenshot({ path: path.join(out, `FAILED-${who}.png`) }).catch(() => {});
    throw error;
  }
}

/** Screenshots and axe in every theme and size; the page ends light and wide again. */
async function look(page, name) {
  for (const theme of ['light', 'dark'])
    for (const size of ['wide', 'narrow', 'zoomed']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize(VIEWPORTS[size]);
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(out, `${name}-${theme}-${size}.png`) });
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      assert.ok(wider <= 1, `${name} (${theme}, ${size}) is ${wider} px wider than the window`);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        violations
          .filter((v) => !allow.some((a) => a.rule === v.id && (!a.screen || a.screen === 'task')))
          .map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 160)}`),
        [],
        `${name} (${theme}, ${size})`,
      );
    }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize(VIEWPORTS.wide);
}

try {
  let asha;
  let ravi;
  let tasks;
  let columns;
  const write = (id, data) =>
    tasks.doc(id).set({
      kind: 'task',
      title: id,
      description: '',
      columnId: columns[0].id,
      statusCategory: columns[0].category,
      order: 'a0',
      priority: null,
      tagIds: [],
      assigneeIds: [],
      responsibleIds: data.assigneeIds ?? [asha.pid],
      completion: { mode: 'any', doneBy: {} },
      checklist: [],
      creatorId: asha.pid,
      parentId: null,
      ancestorIds: [],
      archived: false,
      deletedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: asha.pid,
      ...data,
    });
  const peopleAbove = async (id) => (await tasks.doc(id).get()).get('inheritedIds') ?? [];
  const shown = (who, text) => who.page.getByText(text, { exact: true }).filter({ visible: true });
  const open = (who, id) => who.page.goto(`${server.url}/project/personal_${asha.pid}/task/${id}`);

  await step('two people sign up', async () => {
    asha = await signUp('Asha', '9000000001');
    ravi = await signUp('Ravi', '9000000002');
    const personal = db.doc(`projects/personal_${asha.pid}`);
    columns = await until(async () => (await personal.get()).get('columns'), "Asha's project");
    tasks = personal.collection('tasks');
  });

  await step('Ravi is assigned to a task; its subtasks come from an older app', async () => {
    const ravis = { assigneeIds: [ravi.pid] };
    const inTrip = { parentId: 'trip', ancestorIds: ['trip'] };
    await write('trip', { title: 'Plan trip', ...ravis });
    await write('train', {
      title: 'Book train',
      ...inTrip,
      assigneeIds: [asha.pid],
      checklist: [{ id: 'c1', text: 'Compare times', done: false }],
    });
    await write('bags', { title: 'Pack bags', ...inTrip, order: 'a1', ...ravis });
    await write('seats', {
      title: 'Reserve seats',
      parentId: 'train',
      ancestorIds: ['trip', 'train'],
    });
    await write('secret', { title: 'Buy a present', order: 'a2' });
    await until(async () => (await peopleAbove('seats')).includes(ravi.pid), 'Ravi above seats');
  });

  await step('Ravi sees every subtask and can complete them', async () => {
    await ravi.page.getByRole('link', { name: 'My Tasks' }).click();
    await shown(ravi, 'Plan trip').first().click();
    await ravi.id('task.subtask-train').waitFor();
    await ravi.id('task.subtask-bags').waitFor();
    assert.match(await ravi.id('task.subtasks-header').innerText(), /0 of 2/i);
    assert.equal(await ravi.page.getByText(/you can't see/).count(), 0);
    for (const id of ['train', 'bags'])
      assert.ok(
        await ravi.id(`task.subtask-circle-${id}`).isEnabled(),
        `the circle of ${id} is off`,
      );
    await look(ravi.page, 'task-with-subtasks');
  });

  await step('a subtask of someone else opens to edit, with the way back up', async () => {
    await ravi.id('task.subtask-train').click();
    await ravi
      .id('task.parent-link')
      .getByText(/Plan trip/)
      .waitFor();
    await ravi.id('task.subtask-seats').waitFor();
    for (const there of ['task.add-details', 'task.add-subtask']) await ravi.id(there).waitFor();
    // Repeat stays with Owners and Members.
    for (const gone of ['task.repeat-row'])
      assert.equal(
        await ravi.page.getByTestId(gone).filter({ visible: true }).count(),
        0,
        `${gone} is offered`,
      );
    await look(ravi.page, 'subtask-to-edit');
    await ravi.id('task.activity-comments').click();
    await ravi.id('composer.field').waitFor();
    await ravi.id('task.subtask-seats').click();
    await ravi
      .id('task.parent-link')
      .getByText(/Book train/)
      .waitFor();
  });

  const saved = (id, check, what) => until(async () => check(await tasks.doc(id).get()), what);
  await step('Ravi changes the priority and who is assigned, picking by name', async () => {
    await ravi.id('task.priority-row').click();
    await ravi.id('task.priority-option-high').click();
    await saved('seats', (d) => d.get('priority') === 'high', 'the priority of seats');
    await ravi.id('task.assignees-row').click();
    const ashas = ravi.id(`people-picker.row-${asha.pid.toLowerCase()}`);
    await ashas.getByText('Asha').waitFor();
    // Neither their role nor their number.
    assert.doesNotMatch(await ashas.innerText(), /owner|\+91|\d{2}/i);
    await look(ravi.page, 'picker-from-outside');
    await ashas.click();
    await ravi.id('people-picker.done').click();
    await saved('seats', (d) => d.get('assigneeIds').includes(asha.pid), 'Asha on seats');
    assert.deepEqual((await tasks.doc('seats').get()).get('assigneeIds'), [asha.pid]);
  });

  await step('Ravi adds a subtask and one below it without a connection', async () => {
    await open(ravi, 'trip');
    await ravi.id('task.subtask-bags').waitFor();
    await ravi.context.setOffline(true);
    const add = async (title) => {
      await ravi.id('task.add-subtask').click();
      await ravi.id('task.add-subtask-input').fill(title);
      await ravi.id('task.add-subtask-input').press('Enter');
      await ravi.id('task.add-subtask-input').press('Escape');
      await shown(ravi, title).first().waitFor();
    };
    await add('Buy tickets');
    await shown(ravi, 'Buy tickets').first().click();
    await ravi
      .id('task.parent-link')
      .getByText(/Plan trip/)
      .waitFor();
    await ravi.id('task.add-details').click();
    await ravi.page.getByText('Subtask', { exact: true }).filter({ visible: true }).last().click();
    await ravi.id('task.add-subtask-input').fill('Print tickets');
    await ravi.id('task.add-subtask-input').press('Enter');
    await shown(ravi, 'Print tickets').first().waitFor();
    const made = async (title) => (await tasks.where('title', '==', title).get()).docs[0];
    assert.equal(await made('Buy tickets'), undefined, 'it was not offline');
    await ravi.context.setOffline(false);
    const tickets = await until(() => made('Buy tickets'), 'tickets saved', 60_000);
    await until(() => made('Print tickets'), 'the one below saved', 60_000);
    assert.deepEqual(tickets.get('inheritedIds'), [ravi.pid]);

    // Deleting takes what is below along.
    await open(ravi, tickets.id);
    await ravi.id('task.more').click();
    await look(ravi.page, 'menu-of-an-assignee');
    await ravi.id('task.menu-delete').click();
    await ravi.id('task.delete-confirm').click();
    await saved(tickets.id, (d) => !!d.get('deletedAt'), 'tickets deleted');
    await until(async () => !!(await made('Print tickets')).get('deletedAt'), 'and below it');
  });

  await step('a subtask Asha adds in the app is there at once', async () => {
    await open(ravi, 'trip');
    await ravi.id('task.subtask-bags').waitFor();
    await open(asha, 'trip');
    await asha.id('task.add-subtask').click();
    await asha.id('task.add-subtask-input').fill('Buy snacks');
    await asha.id('task.add-subtask-input').press('Enter');
    await shown(ravi, 'Buy snacks').first().waitFor();
    const made = (await tasks.where('title', '==', 'Buy snacks').get()).docs;
    assert.equal(made.length, 1);
    assert.deepEqual(made[0].get('inheritedIds'), [ravi.pid]);
  });

  const sharedRow = () =>
    ravi.page.locator('[data-testid^="projects.shared-"]').filter({ visible: true });
  const projects = async () => {
    await ravi.page.goto(`${server.url}/projects`);
    await ravi.id('projects.row-personal').waitFor();
  };

  await step(
    'the project is in the Projects list of Ravi, with the tasks they can see',
    async () => {
      await projects();
      // Trip, train, seats, bags and snacks; not the present.
      await sharedRow().getByText('Shared tasks · 5 open').waitFor();
      assert.equal(await sharedRow().count(), 1);
      await look(ravi.page, 'projects-with-shared');
      // Asha's own list has no such line.
      await asha.page.goto(`${server.url}/projects`);
      await asha.id('projects.row-personal').waitFor();
      assert.equal(await asha.page.locator('[data-testid^="projects.shared-"]').count(), 0);
    },
  );

  await step('it opens as a list of only those tasks, with nothing for members', async () => {
    await sharedRow().click();
    await ravi.id('project.shared-list').waitFor();
    for (const id of ['trip', 'train', 'seats', 'bags'])
      await ravi.id(`list-view.row-${id}`).waitFor();
    await shown(ravi, 'Buy snacks').first().waitFor();
    assert.equal(await shown(ravi, 'Buy a present').count(), 0, 'a task of Asha is shown');
    for (const gone of ['project.more-button', 'project.fab', 'project.facepile'])
      assert.equal(
        await ravi.page.getByTestId(gone).filter({ visible: true }).count(),
        0,
        `${gone} is offered`,
      );
    await look(ravi.page, 'shared-project');
    // Subtasks are completed and reopened from here.
    assert.ok(await ravi.id('list-view.circle-train').isEnabled(), "Asha's circle is off");
    await ravi.id('list-view.circle-bags').click();
    await until(
      async () => (await tasks.doc('bags').get()).get('statusCategory') === 'done',
      'bags done',
    );
    await ravi.id('list-view.circle-bags').click();
    await until(
      async () => (await tasks.doc('bags').get()).get('statusCategory') !== 'done',
      'bags open',
    );
    // A task opens from it, and links back to the project.
    await ravi.id('list-view.row-train').click();
    await ravi.id('task.parent-link').waitFor();
    await ravi.id('task.breadcrumb-project').click();
    await ravi.id('project.shared-list').waitFor();
  });

  await step('My Tasks, Search and the Inbox stay as they were', async () => {
    await ravi.page.goto(`${server.url}/projects`);
    await ravi.page.getByRole('link', { name: 'My Tasks' }).click();
    await shown(ravi, 'Plan trip').first().waitFor();
    // KD-99: a subtask is seen in its task, also one of Ravi's own.
    for (const title of ['Pack bags', 'Book train'])
      assert.equal(await shown(ravi, title).count(), 0, `${title} in My Tasks`);
    await ravi.page.goto(`${server.url}/search`);
    const field = ravi.page.getByRole('searchbox').or(ravi.page.getByRole('textbox')).first();
    await field.fill('Pack');
    await ravi.page
      .getByText(/Pack bags/)
      .filter({ visible: true })
      .first()
      .waitFor();
    await field.fill('train');
    await ravi.page.waitForTimeout(1500);
    assert.equal(
      await ravi.page
        .getByText(/Book train/)
        .filter({ visible: true })
        .count(),
      0,
    );
    const inbox = await db.collection(`people/${ravi.pid}/inbox`).get();
    const about = new Set(inbox.docs.map((d) => d.get('taskId')).filter(Boolean));
    assert.deepEqual([...about].sort(), ['bags', 'trip']);
  });

  await step('unassigning takes it away on every level, also while it is open', async () => {
    await open(ravi, 'seats');
    await ravi.id('task.parent-link').waitFor();
    await tasks.doc('trip').update({
      assigneeIds: [],
      responsibleIds: [asha.pid],
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: asha.pid,
    });
    await ravi.id('task.unavailable').waitFor();
    await open(ravi, 'train');
    await ravi.id('task.unavailable').waitFor();
    // Still assigned to this one.
    await open(ravi, 'bags');
    await ravi.id('task.title').getByText('Pack bags').waitFor();
    // Asha is assigned to "Book train", above it.
    assert.deepEqual(await peopleAbove('seats'), [asha.pid]);
  });

  await step('the project leaves the list with "Unassign me" on the last task', async () => {
    await projects();
    await sharedRow().getByText('Shared tasks · 1 open').waitFor();
    await sharedRow().click();
    await ravi.id('list-view.row-bags').click();
    await ravi.id('task.more').click();
    await ravi.id('task.menu-unassign-me').click();
    await ravi.id('task.unassign-confirm').click();
    await ravi.id('project.unavailable').waitFor();
    await ravi.id('project.go-to-projects').click();
    await ravi.id('projects.row-personal').waitFor();
    await sharedRow().waitFor({ state: 'detached' });
    const personal = await db.doc(`projects/personal_${asha.pid}`).get();
    assert.deepEqual(personal.get('memberIds'), [asha.pid], 'Ravi became a member');
  });

  // ---------- KD-103: in the project until removed ----------
  const seedProject = async (projectId, name, key) => {
    const at = FieldValue.serverTimestamp();
    const by = { createdAt: at, updatedAt: at, lastModifiedBy: asha.pid };
    await db.doc(`projects/${projectId}`).set({
      ...{ name, key, columns, nextNumber: 1, ownerId: asha.pid, memberIds: [asha.pid] },
      ...{ tags: {}, defaultCompletionMode: 'any', archived: false, ...by },
    });
    await db
      .doc(`projects/${projectId}/members/${asha.pid}`)
      .set({ role: 'owner', state: 'active', addedBy: asha.pid, addedAt: at, via: 'invite' });
  };
  const say = (pattern) => asha.page.getByText(pattern).filter({ visible: true }).first();
  const club = db.doc('projects/club');
  const inClub = async () =>
    ((await db.doc('projectCards/club').get()).get('taskPeopleIds') ?? []).includes(ravi.pid);
  const openMembers = async () => {
    await asha.page.goto(`${server.url}/project/club/members`);
    await asha.id(`members.row-${ravi.pid.toLowerCase()}`).waitFor();
  };
  const ravisRow = () => asha.id(`members.row-${ravi.pid.toLowerCase()}`);

  await step('assigned in a shared project: in it, also without a task left (KD-103)', async () => {
    await seedProject('club', 'Club', 'CLB');
    tasks = club.collection('tasks');
    await write('hall', { title: 'Book the hall', assigneeIds: [ravi.pid] });
    await write('budget', { title: 'Secret budget', order: 'a1' });
    await until(inClub, 'Ravi in the club');
    await projects();
    await sharedRow().getByText('Shared tasks · 1 open').waitFor();
    await sharedRow().click();
    await ravi.id('list-view.row-hall').waitFor();
    assert.equal(await shown(ravi, 'Secret budget').count(), 0, 'a task of Asha is shown');
    await ravi.id('list-view.row-hall').click();
    await ravi.id('task.more').click();
    await ravi.id('task.menu-unassign-me').click();
    await ravi.id('task.unassign-confirm').click();
    // Leaving the page before it is sent would lose it.
    await saved('hall', (d) => !d.get('assigneeIds').includes(ravi.pid), 'Ravi off the hall');
    await ravi.page.goto(`${server.url}/project/club`);
    await ravi.id('project.shared-empty').waitFor();
    await look(ravi.page, 'shared-project-empty');
    await projects();
    await sharedRow().getByText('Shared tasks · 0 open').waitFor();
    await look(ravi.page, 'projects-with-empty-shared');
    assert.deepEqual((await club.get()).get('memberIds'), [asha.pid], 'Ravi became a member');
  });

  await step('the Owner sees them under "Own tasks only", and in the People picker', async () => {
    await openMembers();
    await ravisRow()
      .getByText(/No tasks right now/)
      .waitFor();
    await say(/assigned Ravi a task, so they're in the project now/).waitFor();
    await look(asha.page, 'members-own-tasks');
    await asha.page.goto(`${server.url}/project/club/task/budget`);
    await asha.id('task.assignees-row').click();
    const row = asha.id(`people-picker.row-${ravi.pid.toLowerCase()}`);
    await row.getByText('Own tasks only').waitFor();
    await row.click();
    await say('Ravi will see only their own tasks in Club.').waitFor();
    await look(asha.page, 'picker-own-tasks');
    await asha.id('people-picker.done').click();
    await until(
      async () => (await tasks.doc('budget').get()).get('assigneeIds').includes(ravi.pid),
      'Ravi on the budget',
    );
    await projects();
    await sharedRow().getByText('Shared tasks · 1 open').waitFor();
  });

  await step('removed without "unassign": out of the list, the task stays', async () => {
    await openMembers();
    await ravisRow().click();
    await asha.id('members.menu-remove').waitFor();
    await look(asha.page, 'members-own-tasks-menu');
    await asha.id('members.menu-remove').click();
    await asha.id('members.remove-unassign').waitFor();
    await look(asha.page, 'members-own-tasks-remove');
    await asha.id('members.remove-confirm').click();
    await until(async () => !(await inClub()), 'Ravi out of the club');
    await sharedRow().waitFor({ state: 'detached' });
    await ravisRow()
      .getByText(/No longer in the project · 1 task/)
      .waitFor();
    await ravi.page.goto(`${server.url}/project/club/task/budget`);
    await ravi.id('task.title').getByText('Secret budget').waitFor();
  });

  await step('assigned again, back in; then Ravi leaves', async () => {
    await write('keys', { title: 'Bring the keys', order: 'a2', assigneeIds: [ravi.pid] });
    await until(inClub, 'Ravi back in the club');
    await projects();
    await sharedRow().getByText('Shared tasks · 2 open').waitFor();
    await sharedRow().click({ button: 'left', delay: 700 });
    await ravi.id('projects.menu-leave').waitFor();
    await look(ravi.page, 'projects-menu-leave');
    await ravi.id('projects.menu-leave').click();
    await ravi.id('members.leave-confirm').waitFor();
    await look(ravi.page, 'leave-own-tasks');
    await ravi.id('members.leave-confirm').click();
    await until(async () => !(await inClub()), 'Ravi left the club');
    await sharedRow().waitFor({ state: 'detached' });
    assert.deepEqual((await tasks.doc('keys').get()).get('assigneeIds'), [ravi.pid]);
  });

  // ---------- KD-62: Move to another project, as a server job ----------
  const MANY = 250;
  const live = async (projectId) =>
    (await db.collection(`projects/${projectId}/tasks`).get()).docs.filter(
      (d) => !d.get('movedTo') && !d.get('deletedAt'),
    );
  const openOffice = async () => {
    await asha.page.goto(`${server.url}/project/office`);
    await asha.id('project.screen').waitFor();
  };
  const moveTo = async (projectId) => {
    await asha.page.waitForTimeout(400);
    if ((await asha.id('bulk.move').count()) === 0) await asha.id('bulk.more').click();
    await asha.id('bulk.move').click();
    await asha.id(`project-picker.row-${projectId}`).waitFor();
    await asha.page.waitForTimeout(400);
  };

  await step(`${MANY} tasks to move`, async () => {
    await seedProject('office', 'Office', 'OFF');
    await seedProject('garden', 'Garden', 'GRD');
    tasks = db.collection('projects/office/tasks');
    const ids = Array.from({ length: MANY }, (_, i) => `m${String(i).padStart(3, '0')}`);
    for (const [i, id] of ids.entries())
      await write(id, {
        title: `Paper ${id}`,
        order: `a${String(i).padStart(3, '0')}x`,
        // Two for Ravi: one Inbox row for both.
        ...(i < 2 ? { assigneeIds: [ravi.pid] } : {}),
      });
    await until(
      async () => (await tasks.get()).docs.every((d) => d.get('number')),
      'numbers',
      240_000,
    );
  });

  await step('the server moves them, and says how far it is', async () => {
    await openOffice();
    await asha.id('project.select-button').click();
    await asha.id('bulk.select-all').click();
    await asha.id('bulk.count').getByText(`${MANY} selected`).waitFor();
    await moveTo('garden');
    await asha.page.getByText('These tasks are here now').waitFor();
    await asha.page.screenshot({ path: path.join(out, 'move-pick-project.png') });
    await asha.id('project-picker.row-garden').click();
    await asha.page.getByText(`Move ${MANY} tasks to Garden?`).waitFor();
    await asha.page.waitForTimeout(400);
    await asha.page.screenshot({ path: path.join(out, 'move-question.png') });
    await asha.id('bulk.confirm').click();
    await say(`Moving 0 of ${MANY} tasks to Garden`).waitFor();
    await asha.id('bulk.bar').waitFor({ state: 'detached' });
    await say(/Moving [1-9]\d* of 250 tasks to Garden/).waitFor({ timeout: 60_000 });
    // Someone archives these two before the server comes to them.
    await Promise.all(['m248', 'm249'].map((id) => tasks.doc(id).update({ archived: true })));
    await look(asha.page, 'move-progress');
  });

  await step('closing the app stops nothing; opened again it shows the progress', async () => {
    await asha.page.goto('about:blank');
    const before = (await live('garden')).length;
    await until(async () => (await live('garden')).length > before + 5, 'more tasks moved');
    assert.ok((await live('garden')).length < MANY - 2, 'it was over before the app opened');
    await asha.page.goto(`${server.url}/projects`);
    await say(/Moving \d+ of 250 tasks to Garden/).waitFor();
  });

  await step('what could not be moved stays, and is named', async () => {
    await say("Moved 248 tasks to Garden. 2 couldn't be moved.").waitFor({ timeout: 540_000 });
    await say(/Paper m248: it is archived/).waitFor();
    await look(asha.page, 'move-result');
    assert.deepEqual(
      (await live('office')).map((d) => d.id),
      ['m248', 'm249'],
    );
    const there = await live('garden');
    assert.equal(there.length, MANY - 2);
    assert.equal(new Set(there.map((d) => d.get('number'))).size, MANY - 2, 'the same ID twice');
    await asha.page.goto(`${server.url}/inbox`);
    await say(/Moved 248 of 250 tasks to Garden/).click();
    await asha.id('bulk-list.row-m249').waitFor();
    await look(asha.page, 'move-not-moved-list');
    await ravi.page.goto(`${server.url}/inbox`);
    await ravi.page
      .getByText(/moved 2 tasks to Garden/)
      .filter({ visible: true })
      .first()
      .waitFor();
  });

  await step('Try again ticks the tasks that stayed', async () => {
    for (const id of ['a1', 'a2', 'a3']) await write(id, { title: `Late ${id}` });
    await openOffice();
    await asha.id('project.select-button').click();
    await asha.id('bulk.select-all').click();
    await asha.id('bulk.count').getByText('3 selected').waitFor();
    await moveTo('garden');
    await asha.id('project-picker.row-garden').click();
    await asha.page.getByText('Move 3 tasks to Garden?').waitFor();
    // Archived by someone else between the question and the server.
    await asha.context.route('**/startBulkJob', async (route) => {
      if (route.request().method() === 'POST') await tasks.doc('a3').update({ archived: true });
      return route.continue();
    });
    await asha.id('bulk.confirm').click();
    await say("Moved 2 tasks to Garden. 1 couldn't be moved.").waitFor({ timeout: 60_000 });
    await asha.context.unroute('**/startBulkJob');
    await tasks.doc('a3').update({ archived: false });
    await asha.page.waitForTimeout(1000);
    await asha.page.getByText('Try again', { exact: true }).click();
    await asha.id('bulk.count').getByText('1 selected').waitFor();
    // One task goes as from its own page.
    await moveTo('garden');
    await asha.id('project-picker.row-garden').click();
    await asha.page.getByText('Move to Garden?').waitFor();
    await asha.id('bulk.confirm').click();
    await say('Moved to Garden').waitFor();
    assert.equal((await db.doc('projects/garden/tasks/a3').get()).exists, true);
  });

  // ---------- KD-63: Make a copy and Show in another project, as server jobs ----------
  const tickAll = async (n) => {
    await asha.page.goto(`${server.url}/project/books`);
    await asha.id('project.screen').waitFor();
    await asha.id('project.select-button').click();
    // The rows may still be loading.
    await asha.id('bulk.select-all').getByText(`Select all ${n}`).click();
    await asha.id('bulk.count').getByText(`${n} selected`).waitFor();
  };
  const more = async (testId) => {
    await asha.page.waitForTimeout(400);
    if ((await asha.id(testId).count()) === 0) await asha.id('bulk.more').click();
    await asha.id(testId).click();
    await asha.page.waitForTimeout(400);
  };

  await step('copies of many tasks, with their subtasks and assignees (KD-63)', async () => {
    await seedProject('books', 'Books', 'BKS');
    await seedProject('shed', 'Shed', 'SHD');
    tasks = db.collection('projects/books/tasks');
    for (let i = 0; i < 10; i += 1)
      await write(`b${i}`, {
        title: `Book ${i}`,
        order: `a${i}x`,
        ...(i < 2 ? { assigneeIds: [ravi.pid] } : {}),
      });
    for (const id of ['c1', 'c2'])
      await write(id, { title: `Chapter ${id}`, parentId: 'b0', ancestorIds: ['b0'] });
    await until(async () => (await tasks.get()).docs.every((d) => d.get('number')), 'numbers');
    await tickAll(10);
    await more('bulk.copy');
    await asha.id('copy.project').click();
    await asha.id('copy.project-option-shed').click();
    await asha.id('copy.include-assignees').click();
    await asha.page
      .getByText("People who aren't Members of Shed see only their own tasks there.")
      .waitFor();
    await look(asha.page, 'copy-sheet');
    await asha.id('copy.create').getByText('Copy 10 tasks').click();
    await asha.id('bulk.bar').waitFor({ state: 'detached' });
    await say('Copied 10 tasks to Shed').waitFor({ timeout: 60_000 });
    const copies = await live('shed');
    assert.equal(copies.length, 12, 'ten tasks and two subtasks');
    assert.equal(new Set(copies.map((d) => d.get('number'))).size, 12, 'the same ID twice');
    const parent = copies.find((d) => d.get('title') === 'Book 0');
    for (const c of copies.filter((d) => d.get('title').startsWith('Chapter')))
      assert.equal(c.get('parentId'), parent.id);
    assert.equal((await live('books')).length, 12, 'the originals stay');
    await ravi.page.goto(`${server.url}/inbox`);
    await ravi.page
      .getByText(/assigned you 2 tasks/)
      .filter({ visible: true })
      .first()
      .waitFor();
  });

  await step('many tasks shown in another project; the privacy alert comes once', async () => {
    // The alert is only for a project with other people.
    await seedProject('barn', 'Barn', 'BRN');
    await db.doc(`projects/barn/members/${ravi.pid}`).set({
      ...{ role: 'viewer', state: 'active', via: 'invite' },
      ...{ addedBy: asha.pid, addedAt: FieldValue.serverTimestamp() },
    });
    await db.doc('projects/barn').update({ memberIds: [asha.pid, ravi.pid] });
    await tickAll(10);
    await more('bulk.show-in');
    await asha.id('project-picker.row-barn').waitFor();
    assert.equal(await asha.id('project-picker.row-books').count(), 0, 'their own project');
    await look(asha.page, 'show-in-pick-project');
    await asha.id('project-picker.row-barn').click();
    await asha.page.getByText('Show these tasks in Barn?').waitFor();
    await look(asha.page, 'show-in-warning');
    await asha.id('linked-warning.add').click();
    await say('Added 10 tasks to Barn').waitFor({ timeout: 60_000 });
    const linked = async () => (await live('barn')).filter((d) => d.get('kind') === 'mirror');
    assert.equal((await linked()).length, 10);

    // Again: no alert, and each says that it is there.
    await tickAll(10);
    await more('bulk.show-in');
    await asha.id('project-picker.row-barn').click();
    await say(/10 couldn't be added\./).waitFor({ timeout: 60_000 });
    await say(/Book 0: that project shows it already/).waitFor();
    assert.equal((await linked()).length, 10, 'shown twice');

    // A Linked task can't be copied.
    const own = { title: 'Barn door', order: 'a9z' };
    tasks = db.collection('projects/barn/tasks');
    await write('door', own);
    await asha.page.goto(`${server.url}/project/barn`);
    await asha.id('project.select-button').click();
    await asha.id('bulk.select-all').getByText('Select all 11').click();
    await asha.id('bulk.count').getByText('11 selected').waitFor();
    await more('bulk.copy');
    await asha
      .id('bulk.copy-note')
      .getByText(/10 are skipped/)
      .waitFor();
    await asha.id('copy.create').getByText('Copy 1 task').waitFor();
  });

  // ---------- KD-64: Export ----------
  await step('a file of exactly the ticked tasks (KD-64)', async () => {
    const file = async (who) => {
      await who.id('export.start').click();
      await who.id('export.file').waitFor({ timeout: 60_000 });
      const download = who.page.waitForEvent('download');
      await who.id('export.share').click();
      const d = await download;
      return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
    };
    // One task and ten Linked tasks: the Linked tasks are left out, and the sheet says so.
    await asha.page.goto(`${server.url}/project/barn`);
    await asha.id('project.select-button').click();
    await asha.id('bulk.select-all').getByText('Select all 11').click();
    await asha.id('bulk.count').getByText('11 selected').waitFor();
    await more('bulk.export');
    await asha.id('export.project').getByText('1 task').waitFor();
    await asha
      .id('export.note')
      .getByText(/10 are skipped/)
      .waitFor();
    await look(asha.page, 'export-sheet');
    const one = await file(asha);
    assert.match(one.name, /^BRN-[\d-]+\.csv$/);
    assert.deepEqual(one.text.match(/Barn door|Book \d/g), ['Barn door']);
    await asha.id('export.cancel').click();
    await asha.id('bulk.bar').waitFor({ state: 'detached' });

    await tickAll(10);
    await asha.page.getByText('Book 3', { exact: true }).filter({ visible: true }).click();
    await asha.id('bulk.count').getByText('9 selected').waitFor();
    await more('bulk.export');
    await asha.id('export.format-json').click();
    const many = await file(asha);
    assert.match(many.name, /^BKS-[\d-]+\.json$/);
    const { projects } = JSON.parse(many.text);
    assert.deepEqual(
      projects.map((p) => p.tasks.map((t) => t.title).sort()),
      [[0, 1, 2, 4, 5, 6, 7, 8, 9].map((n) => `Book ${n}`)],
    );

    // Someone outside the projects: their own tasks, from My Tasks.
    await ravi.page.goto(`${server.url}/projects`);
    await ravi.page.getByRole('link', { name: 'My Tasks' }).click();
    const mine = ravi.page.getByText('Book 0', { exact: true }).filter({ visible: true });
    await mine.first().click({ button: 'right' });
    await ravi.id('task-menu.select').click();
    await ravi.id('bulk.bar').waitFor();
    await ravi.page.waitForTimeout(400);
    if ((await ravi.id('bulk.export').count()) === 0) await ravi.id('bulk.more').click();
    await ravi.id('bulk.export').click();
    const his = await file(ravi);
    assert.deepEqual(his.text.match(/Book \d|Chapter/g), ['Book 0']);
  });

  // ---------- KD-85: relations to a deleted task ----------
  await step('a relation goes with a deleted task and comes back with it (KD-85)', async () => {
    tasks = db.collection('projects/books/tasks');
    const at = FieldValue.serverTimestamp();
    await write('hinge', { title: 'Fix hinge', order: 'b0', assigneeIds: [ravi.pid] });
    await write('secret', { title: 'Buy secret screws', order: 'b1' });
    await tasks.doc('hinge/links/books__secret').set({
      ...{ type: 'blocked_by', otherProjectId: 'books', otherTaskId: 'secret', deletedAt: null },
      ...{ createdBy: asha.pid, createdAt: at, updatedAt: at, lastModifiedBy: asha.pid },
    });
    const hers = asha.id('task.relation-books-secret');
    const his = ravi.id('task.relation-hidden-books-secret');
    for (const who of [asha, ravi]) await who.page.goto(`${server.url}/project/books/task/hinge`);
    await hers.getByText('Buy secret screws').waitFor();
    await his.getByText("A task you can't see").waitFor();
    for (const who of [asha, ravi]) await who.id('task.blocked-badge').waitFor();

    const change = (deletedAt) =>
      tasks.doc('secret').update({ deletedAt, updatedAt: at, lastModifiedBy: asha.pid });
    const gone = async (who, row) => {
      await row.waitFor({ state: 'hidden' });
      await who.id('task.relations-header').waitFor({ state: 'hidden' });
      await who.id('task.blocked-badge').waitFor({ state: 'hidden' });
      assert.equal(await who.page.getByText("A task you can't see").count(), 0);
    };
    await change(at);
    await gone(asha, hers);
    await gone(ravi, his);
    await asha.page.reload();
    await shown(asha, 'Fix hinge').first().waitFor();
    await asha.page.waitForTimeout(1500);
    await gone(asha, hers);
    await asha.page.screenshot({ path: path.join(out, 'relation-deleted.png') });

    await change(null);
    await hers.getByText('Buy secret screws').waitFor();
    await his.getByText("A task you can't see").waitFor();
    for (const who of [asha, ravi]) await who.id('task.blocked-badge').waitFor();
  });

  // ---------- KD-98 ----------
  await step(
    'a message has the open subtasks for someone outside the project (KD-98)',
    async () => {
      const part = { parentId: 'shelf', ancestorIds: ['shelf'] };
      await write('shelf', { title: 'Build shelf', order: 'c0', assigneeIds: [ravi.pid] });
      await write('saw', { title: 'Saw boards', ...part });
      const done = columns.find((c) => c.category === 'done');
      await write('sand', {
        title: 'Sand boards',
        ...{ ...part, order: 'a1', columnId: done.id, statusCategory: 'done' },
      });
      await write('paint', { title: 'Paint it', order: 'a2', ...part });
      await write('dry', {
        title: 'Let it dry',
        parentId: 'paint',
        ancestorIds: ['shelf', 'paint'],
      });
      await until(async () => (await peopleAbove('paint')).includes(ravi.pid), 'Ravi above paint');
      await until(async () => (await tasks.doc('shelf').get()).get('subtaskCount') === 3, 'count');
      for (const who of [asha, ravi]) {
        await who.page.goto(`${server.url}/project/books/task/shelf`);
        await who.id('task.share').click();
        await who.id('share.preview').getByText('Subtasks: Saw boards, Paint it').waitFor();
        assert.doesNotMatch(await who.id('share.preview').innerText(), /Sand|dry/);
      }
      await ravi.page.screenshot({ path: path.join(out, 'share-subtasks.png') });
    },
  );

  await step('approvals stay in "For you" until they are decided (KD-104)', async () => {
    await seedProject('attic', 'Attic', 'ATT');
    await db.doc(`projects/attic/members/${ravi.pid}`).set({
      ...{ role: 'member', state: 'active', via: 'invite' },
      ...{ addedBy: asha.pid, addedAt: FieldValue.serverTimestamp() },
    });
    await db
      .doc('projects/attic')
      .update({ memberIds: [asha.pid, ravi.pid], approver: asha.pid, ownerId: asha.pid });
    const attic = db.collection('projects/attic/tasks');
    const before = tasks;
    tasks = attic;
    const ids = ['sweep', 'boxes'];
    for (const [id, title] of [
      ['sweep', 'Sweep the attic'],
      ['boxes', 'Sort the boxes'],
    ])
      await write(id, { title, assigneeIds: [ravi.pid] });
    for (const id of ids)
      await tasks.doc(id).update({
        completion: { mode: 'any', doneBy: { [ravi.pid]: FieldValue.serverTimestamp() } },
        lastModifiedBy: ravi.pid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    const inbox = db.collection(`people/${asha.pid}/inbox`);
    const asked = async (id) =>
      (await inbox.where('taskId', '==', id).get()).docs.find(
        (d) => d.get('type') === 'approval_asked',
      );
    for (const id of ids) {
      await until(() => asked(id), `Asha is asked about ${id}`);
      await until(
        async () => (await attic.doc(id).get()).get('waitingFor') === asha.pid,
        `${id} waits for Asha`,
      );
    }
    const title = (n) =>
      asha.page
        .getByRole('heading', { name: n ? `For you · ${n}` : /^For you/, exact: !!n })
        .filter({ visible: true });
    const row = (text, says = 'Ravi finished this. Approve?') =>
      asha.page
        .getByTestId(/^inbox\.row-(?!unread|menu)/)
        .filter({ visible: true })
        .filter({ hasText: text })
        .filter({ hasText: says });
    await asha.page.goto(`${server.url}/inbox`);
    await row('Sweep the attic').waitFor();
    await asha.id('inbox.mark-all-read-button').click();
    await title(2).waitFor();
    await asha.page.waitForTimeout(3000);
    await asha.page.reload();
    await title(2).waitFor();
    for (const text of ['Sweep the attic', 'Sort the boxes']) {
      await row(text).waitFor();
      assert.doesNotMatch(await row(text).getAttribute('aria-label'), /^Unread/);
    }
    // A task without a row is not lost: it is in My Tasks.
    await (await asked('boxes')).ref.delete();
    await title(1).waitFor();
    await say('1 more waits for your approval').waitFor();
    await look(asha.page, 'inbox-approvals');
    await say('1 more waits for your approval').click();
    await asha.id('my-tasks.screen').waitFor();
    for (const text of ['Sweep the attic', 'Sort the boxes'])
      await shown(asha, text).first().waitFor();
    // Decided: the row goes to its day.
    const done = (await db.doc('projects/attic').get())
      .get('columns')
      .find((c) => c.category === 'done');
    for (const id of ids)
      await tasks.doc(id).update({
        columnId: done.id,
        statusCategory: 'done',
        lastModifiedBy: asha.pid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    // It does not ask any more, for screen readers too.
    await asha.page.goto(`${server.url}/inbox`);
    const over = row('Sweep the attic', /Ravi finished this(?!\. Approve)/);
    await over.waitFor();
    assert.doesNotMatch(await over.getAttribute('aria-label'), /Approve/);
    await title(0).waitFor({ state: 'detached' });
    tasks = before;
  });

  await step('approve and send back in the Inbox row, between two people (KD-104)', async () => {
    const before = tasks;
    tasks = db.collection('projects/attic/tasks');
    const read = async (id) => (await tasks.doc(id).get()).data();
    const waits = (id) =>
      until(async () => (await read(id)).waitingFor === asha.pid, `${id} waits for Asha`);
    /** A task that Ravi has finished. */
    const ask = async (id, title) => {
      await write(id, { title, assigneeIds: [ravi.pid] });
      await tasks.doc(id).update({
        completion: { mode: 'any', doneBy: { [ravi.pid]: FieldValue.serverTimestamp() } },
        lastModifiedBy: ravi.pid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      await waits(id);
    };
    const button = (words, title) =>
      asha.page
        .getByRole('button', { name: `${words}: ${title}`, exact: true })
        .filter({ visible: true });
    const row = (who, title, said) =>
      who.page
        .getByTestId(/^inbox\.row-(?!unread|menu)/)
        .filter({ visible: true })
        .filter({ hasText: title })
        .filter({ hasText: said });
    const labels = () =>
      asha.page
        .getByTestId(/^inbox\.approve-/)
        .filter({ visible: true })
        .evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
    /** Decides with `act`: the focus is on the next row's "Approve", or the one before the last. */
    const movesOn = async (title, act) => {
      const all = await labels();
      const at = all.indexOf(`Approve: ${title}`);
      assert.ok(at >= 0 && all.length > 1, `${title} is not among ${all}`);
      await act();
      const active = () =>
        asha.page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      await until(async () => (await active()) === (all[at + 1] ?? all[at - 1]), 'focus moves on');
      await asha.page.waitForTimeout(700);
      assert.equal(await active(), all[at + 1] ?? all[at - 1], 'the focus did not stay');
    };
    const gone = (title) => button('Approve', title).waitFor({ state: 'detached' });
    const stays = () => assert.equal(new URL(asha.page.url()).pathname, '/inbox', 'it opened');
    const LONG = `Ask the building manager when the lift is free ${'for the big boxes '.repeat(8)}`;

    await ask('ladder', 'Fix the ladder');
    await ask('lamp', 'Change the lamp');
    await ask('lift', LONG.trim());
    await ask('roof', 'Look at the roof');
    // With a comment about it: one row, with the buttons once.
    await ravi.page.goto(`${server.url}/project/attic/task/lamp`);
    await ravi.id('task.activity-comments').click();
    await ravi.id('composer.field').fill('The new one is brighter');
    await ravi.id('composer.send').click();
    await asha.page.goto(`${server.url}/inbox`);
    await row(asha, 'Change the lamp', 'The new one is brighter').waitFor();
    assert.equal(await button('Approve', 'Change the lamp').count(), 1);
    await button('Approve', 'Fix the ladder').waitFor();

    await look(asha.page, 'inbox-decide');
    for (const size of ['wide', 'tablet', 'narrow', 'zoomed']) {
      await asha.page.setViewportSize(VIEWPORTS[size]);
      await asha.page.waitForTimeout(700);
      await asha.page.screenshot({ path: path.join(out, `inbox-decide-${size}.png`) });
      for (const words of ['Approve', 'Send back']) {
        const box = await button(words, 'Change the lamp').boundingBox();
        assert.ok(box.height >= 44, `${words} is ${box.height} px high (${size})`);
        assert.ok(box.x >= 0 && box.x + box.width <= VIEWPORTS[size].width, `${words} (${size})`);
      }
    }
    // The longest words, in the narrowest window.
    for (const locale of ['de', 'fr', 'hi', null]) {
      await asha.page.evaluate((to) => {
        const state = { locale: to, chosen: true, unsynced: false };
        if (to) localStorage.setItem('karyavali.locale', JSON.stringify({ state, version: 0 }));
        else localStorage.removeItem('karyavali.locale');
      }, locale);
      await asha.page.reload();
      await asha.id(/^inbox\.approve-/).waitFor();
      if (!locale) break;
      await asha.page.waitForTimeout(700);
      await asha.page.screenshot({ path: path.join(out, `inbox-decide-${locale}.png`) });
      const wider = await asha.page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      assert.ok(wider <= 1, `${locale} is ${wider} px wider than the window`);
    }
    await asha.page.setViewportSize(VIEWPORTS.wide);

    // Approve, with the keyboard: from the row, Tab is on its button. Nothing opens.
    await asha.page.waitForTimeout(700);
    await row(asha, 'Fix the ladder', 'Approve?').focus();
    await asha.page.keyboard.press('Tab');
    assert.equal(
      await asha.page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
      'Approve: Fix the ladder',
    );
    // A key that stays down does not approve the next one as well.
    const left = (await labels()).length - 1;
    await movesOn('Fix the ladder', async () => {
      for (let n = 0; n < 40; n++) {
        await asha.page.keyboard.down('Enter');
        await asha.page.waitForTimeout(40);
      }
      await asha.page.keyboard.up('Enter');
    });
    await gone('Fix the ladder');
    assert.equal((await labels()).length, left, 'the held key decided another one');
    stays();
    await row(asha, 'Fix the ladder', /Ravi finished this(?!\. Approve)/).waitFor();
    await until(async () => (await read('ladder')).statusCategory === 'done', 'ladder done');
    assert.equal((await read('ladder')).lastModifiedBy, asha.pid);
    const items = db.collection(`people/${asha.pid}/inbox`);
    await until(
      async () =>
        (await items.where('taskId', '==', 'ladder').get()).docs.every((d) => d.get('readAt')),
      'the row is read',
    );
    await ravi.page.goto(`${server.url}/inbox`);
    await row(ravi, 'Fix the ladder', 'Asha approved this').waitFor();

    // Send back, with a reason.
    await button('Send back', 'Change the lamp').click();
    await asha.id('approval.reason').fill('It still flickers');
    await asha.page.screenshot({ path: path.join(out, 'inbox-send-back.png') });
    await movesOn('Change the lamp', () => asha.id('approval.reason-confirm').click());
    await gone('Change the lamp');
    stays();
    await until(
      async () => (await read('lamp')).sentBack?.reason === 'It still flickers',
      'lamp sent back',
    );
    assert.deepEqual((await read('lamp')).completion.doneBy, {});
    await row(ravi, 'Change the lamp', 'Asha sent this back').click();
    await ravi.id('approval.sent-back').getByText('It still flickers').waitFor();

    // Without a connection: it leaves at once and is sent later.
    await asha.context.setOffline(true);
    await button('Approve', LONG.trim()).click();
    await gone(LONG.trim());
    await asha.page.waitForTimeout(2000);
    assert.notEqual((await read('lift')).statusCategory, 'done', 'it was not offline');
    await asha.page.screenshot({ path: path.join(out, 'inbox-decide-offline.png') });
    await asha.context.setOffline(false);
    await until(async () => (await read('lift')).statusCategory === 'done', 'lift done', 60_000);

    // Somebody else decides while the reason is typed.
    const columns = (await db.doc('projects/attic').get()).get('columns');
    const byRavi = (id) =>
      tasks.doc(id).update({
        approver: ravi.pid,
        columnId: columns.find((c) => c.category === 'done').id,
        statusCategory: 'done',
        lastModifiedBy: ravi.pid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    await button('Send back', 'Look at the roof').click();
    await asha.id('approval.reason').fill('Too late');
    await byRavi('roof');
    await button('Approve', 'Look at the roof').waitFor({ state: 'detached' });
    await asha.id('approval.reason-confirm').click();
    await say('This is no longer waiting for your approval.').waitFor();
    await asha.page.screenshot({ path: path.join(out, 'inbox-decided-already.png') });
    // The same while Asha is offline: the server refuses it, and the task stays done.
    await ask('door', 'Oil the door');
    await button('Send back', 'Oil the door').waitFor();
    await asha.context.setOffline(true);
    await button('Send back', 'Oil the door').click();
    await asha.id('approval.reason-confirm').click();
    await gone('Oil the door');
    await byRavi('door');
    await asha.context.setOffline(false);
    await asha.page.waitForTimeout(8000);
    for (const id of ['roof', 'door']) {
      const task = await read(id);
      assert.equal(task.statusCategory, 'done', `${id} was opened again`);
      assert.equal(task.sentBack ?? null, null, `${id} was sent back`);
    }
    assert.equal(await button('Approve', 'Oil the door').count(), 0);

    // It needs a photo: nothing to decide until Ravi has added one.
    await write('wall', { title: 'Paint the wall', assigneeIds: [ravi.pid], needsPhoto: true });
    await ravi.page.goto(`${server.url}/project/attic/task/wall`);
    await ravi.id('task.circle').click();
    const chooser = ravi.page.waitForEvent('filechooser');
    await ravi.id('photo.choose').click();
    await (await chooser).setFiles(path.join(mobileRoot, 'maestro/fixtures/located-photo.jpg'));
    assert.equal(await button('Approve', 'Paint the wall').count(), 0);
    await ravi.id('media-preview.add').click();
    await waits('wall');
    await button('Approve', 'Paint the wall').waitFor();
    // The only one left: then the focus is on the heading above the rows.
    await asha.id('inbox.mark-all-read-button').click();
    await asha.page.waitForTimeout(700);
    assert.deepEqual(await labels(), ['Approve: Paint the wall']);
    await button('Approve', 'Paint the wall').focus();
    await asha.page.keyboard.press('Enter');
    await until(
      () =>
        asha.page.evaluate(() =>
          /^inbox\.section-(?!for-you)/.test(document.activeElement?.dataset.testid ?? ''),
        ),
      'focus on the heading',
    );
    await until(async () => (await read('wall')).statusCategory === 'done', 'wall done');
    assert.equal(await asha.page.getByTestId('photo.sheet').filter({ visible: true }).count(), 0);
    stays();
    tasks = before;
  });

  await step('Show times as: at once, with the account, and only for Asha (KD-98)', async () => {
    const prefs = async () => (await db.doc(`people/${asha.pid}/prefs/main`).get()).data() ?? {};
    const DATE = /\d+ \w+ \d+:\d\d/;
    const AGO = /just now|\d+ min ago/;
    const row = asha.id('profile.time-style-row');
    const openHistory = async (who) => {
      await who.page.goto(`${server.url}/project/books/task/shelf`);
      await who.id('task.activity-history').click();
    };
    const entry = (who) =>
      who.page
        .getByTestId(/^history\.entry-/)
        .filter({ visible: true })
        .first();
    const says = (who, pattern) => entry(who).getByText(pattern).first().waitFor();
    await openHistory(asha);
    await says(asha, AGO);
    assert.equal((await prefs()).timeStyle, undefined, 'written without a choice');

    await asha.page.goto(`${server.url}/profile`);
    await row.getByText('Time passed').waitFor();
    await row.click();
    await asha.id('profile.time-style-sheet').getByText('9 h ago').waitFor();
    await look(asha.page, 'time-style-menu');
    await asha.id('profile.time-style-date').click();
    await row.getByText('Date and time').waitFor();
    await until(async () => (await prefs()).timeStyle === 'date', 'saved with the account');
    // At once in the page that stays open, no new page load.
    await asha.page.getByRole('link', { name: 'Projects' }).click();
    await asha.page
      .getByRole('button', { name: /^Books.*updated \d+ \w+ \d+:\d\d/ })
      .first()
      .waitFor();
    // Another device: nothing of its own to go by.
    await asha.page.evaluate(() => localStorage.removeItem('karyavali.time-style'));
    await openHistory(asha);
    await says(asha, DATE);
    await entry(asha).click({ button: 'left', delay: 700 });
    await says(asha, AGO);
    await look(asha.page, 'history-date-time');
    await openHistory(ravi);
    await says(ravi, AGO);
    await asha.page.goto(`${server.url}/profile`);
    await row.click();
    await asha.id('profile.time-style-ago').click();
    await until(async () => (await prefs()).timeStyle === 'ago', 'changed back');
  });

  assert.deepEqual(errors, [], 'errors on the page');
  console.log(`\nAll passed. Screenshots: ${path.relative(mobileRoot, out)}`);
} catch (error) {
  if (!failed) console.log(`FAIL ${error.message}`);
  if (errors.length) console.log(errors.slice(0, 10).join('\n'));
  process.exitCode = 1;
} finally {
  if (reached.size) console.log(`Refused, as meant: ${[...reached].join(', ')}`);
  await browser.close();
  server.close();
}
process.exit(process.exitCode ?? 0);
