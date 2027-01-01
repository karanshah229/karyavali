#!/usr/bin/env node
/**
 * Two people on the web app at once (karyavali-dev, test users 1 and 2): share a project, assign,
 * comment with a mention, see each other on a task, get the Inbox row and a browser notification,
 * and see the names a phone saved. `npm run build:web` first, or --url.
 *
 * The "phone" is a phoneContacts doc written with Application Default Credentials (dev only).
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright-core';

import { launch, mobileRoot, serveDist, signIn, VIEWPORTS } from './test-tools/web.mjs';

const require = createRequire(path.join(mobileRoot, '../../functions/package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
initializeApp({ credential: applicationDefault(), projectId: 'karyavali-dev' });
const db = getFirestore();

const i = process.argv.indexOf('--url');
const server = i > 0 ? { url: process.argv[i + 1], close() {} } : await serveDist();
const out = path.join(mobileRoot, 'web-artifacts', 'pair');
mkdirSync(out, { recursive: true });
const project = `Flow p${Date.now().toString(36).slice(-4)}`;
const PHONE_2 = process.env.KV_PHONE_2 ?? '9000000002';
const visible = { visible: true };

const browser = await launch();
const contextA = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
// Push needs a real profile and window (Chrome has no push service in incognito or headless).
const profile = mkdtempSync(path.join(os.tmpdir(), 'kv-pair-'));
const contextB = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: false,
  viewport: VIEWPORTS.wide,
  locale: 'en-GB',
  args: ['--window-position=-2400,0'],
});
await contextB.grantPermissions(['notifications'], { origin: server.url });
for (const c of [contextA, contextB]) c.setDefaultTimeout(20_000);

const [a, b] = await Promise.all([
  signIn(contextA, server.url, 1, { prompts: true }),
  signIn(contextB, server.url, 2),
]);
// A said "Not now" in first-time setup; the in-context card may ask again a day later (KD-1).
await a.evaluate(() => {
  const stored = JSON.parse(localStorage.getItem('karyavali.notify'));
  stored.state.primingSnoozedAt -= 24 * 60 * 60 * 1000;
  localStorage.setItem('karyavali.notify', JSON.stringify(stored));
});
await a.reload();
const id = (page, testId) => page.getByTestId(testId).filter(visible);
const pidOf = async (phone) =>
  (await db.collection('people').where('phoneE164', '==', `+91${phone}`).get()).docs[0]?.id;
const pidA = await pidOf(process.env.KV_PHONE_1 ?? '9000000001');
const pidB = await pidOf(PHONE_2);
assert.ok(pidA && pidB, 'test people found');
const names = db.doc(`people/${pidA}/phoneContacts/pair-web-test`);
let failed = 0;
async function check(name, fn) {
  try {
    const note = await fn();
    console.log(`ok   ${name}${note ? ` (${note})` : ''}`);
  } catch (error) {
    failed += 1;
    await a.screenshot({ path: path.join(out, `FAILED-a-${failed}.png`) }).catch(() => undefined);
    await b.screenshot({ path: path.join(out, `FAILED-b-${failed}.png`) }).catch(() => undefined);
    console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 3).join('\n     ')}`);
  }
}
let projectUrl = '';
let taskUrl = '';

await check('W4 a contact name saved by the phone shows on the web', async () => {
  await names.set({
    people: [{ name: 'Phone Book Name', phoneE164: `+91${PHONE_2}` }],
    updatedAt: FieldValue.serverTimestamp(),
  });
  await a.goto(`${server.url}/profile/people`);
  await a.getByText('Phone Book Name').filter(visible).first().waitFor();
});

await check('A shares a new project with B', async () => {
  await a.goto(`${server.url}/projects`);
  await id(a, 'projects.new-project').click();
  await id(a, 'new-project.name-input').fill(project);
  await id(a, 'new-project.create').click();
  await id(a, 'project.screen').waitFor();
  projectUrl = `${server.url}${new URL(a.url()).pathname}`;
  await a.waitForTimeout(1500);
  await a.goto(`${projectUrl}/members`);
  await id(a, 'members.add').first().click();
  await id(a, 'people-picker.sheet').getByText('Phone Book Name').first().click();
  await id(a, 'people-picker.done').click();
  await id(a, 'members.screen').getByText('Phone Book Name').first().waitFor();
  await b.goto(`${server.url}/projects`);
  await b.getByRole('button', { name: new RegExp(`^${project}`) }).waitFor();
});

await check('A assigns B; B sees the Inbox row and a notification', async () => {
  // Nothing pops up while the app is in front, so B looks at another tab.
  await b.waitForTimeout(6000);
  const registered = (await db.collection(`people/${pidB}/devices`).get()).docs.filter(
    (d) => d.data().platform === 'web',
  );
  const other = await contextB.newPage();
  await other.bringToFront();
  await a.goto(projectUrl);
  await id(a, 'project.screen').waitFor();
  await a.getByRole('button', { name: 'New task' }).click();
  await id(a, 'task.title-input').fill('Pair task');
  await a.waitForTimeout(1800);
  await a.goBack();
  await a
    .getByRole('button', { name: /^Pair task/ })
    .filter(visible)
    .first()
    .click();
  await id(a, 'task.screen').waitFor();
  taskUrl = `${server.url}${new URL(a.url()).pathname}`;
  await a
    .getByRole('button', { name: /^Assignees/ })
    .filter(visible)
    .first()
    .click();
  await id(a, 'people-picker.sheet').getByText('Phone Book Name').first().click();
  await id(a, 'people-picker.done').click();
  let shown = [];
  for (let n = 0; n < 25 && shown.length === 0; n += 1) {
    await b.waitForTimeout(1000);
    shown = await b.evaluate(async () => {
      const worker = await navigator.serviceWorker.getRegistration();
      const list = (await worker?.getNotifications()) ?? [];
      return list.map((x) => `${x.title} | ${x.body}`);
    });
  }
  await other.close();
  await b.bringToFront();
  await b.goto(`${server.url}/inbox`);
  await id(b, 'inbox.screen').getByText('Pair task').first().waitFor();
  assert.ok(registered.length > 0, 'browser registered for push');
  assert.ok(shown.length > 0, 'notification shown');
  return shown[0];
});

await check('A is asked about notifications once, as on the phone', async () => {
  await a.getByText('Not now', { exact: true }).filter(visible).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
});

await check('A nudges B; B gets the Inbox row and a notification (KD-39)', async () => {
  const other = await contextB.newPage();
  await other.bringToFront();
  await id(a, 'task.more').first().click();
  await id(a, 'task.menu-nudge').getByText('Remind Phone Book Name to finish it').waitFor();
  await id(a, 'task.menu-nudge').click();
  await a.getByText('Nudged Phone Book Name').filter(visible).first().waitFor();
  let shown = [];
  for (let n = 0; n < 25 && shown.length === 0; n += 1) {
    await b.waitForTimeout(1000);
    shown = (
      await b.evaluate(async () => {
        const worker = await navigator.serviceWorker.getRegistration();
        const list = (await worker?.getNotifications()) ?? [];
        return list.map((x) => `${x.title} | ${x.body}`);
      })
    ).filter((x) => /nudged you/.test(x));
  }
  await other.close();
  await b.bringToFront();
  await b.goto(`${server.url}/inbox`);
  await id(b, 'inbox.screen')
    .getByLabel(/Pair task\..*nudged you/)
    .first()
    .waitFor();
  assert.ok(shown.length > 0, 'nudge notification shown');
  // Once a day: the item is now dimmed and says when.
  await id(a, 'task.more').first().click();
  const item = id(a, 'task.menu-nudge');
  await item.getByText('Nudged today. You can nudge again tomorrow.').waitFor();
  assert.equal(await item.getAttribute('aria-disabled'), 'true');
  await a.keyboard.press('Escape');
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  return shown[0];
});

await check('both see each other on the task', async () => {
  await b.goto(taskUrl);
  await id(b, 'task.screen').waitFor();
  await id(a, 'task.presence').waitFor();
  await id(b, 'task.presence').waitFor();
  return (await id(a, 'task.presence').getAttribute('aria-label')) ?? '';
});

await check('a comment with a mention arrives live', async () => {
  const comments = (p) =>
    p
      .getByText('Comments', { exact: true })
      .filter(visible)
      .first()
      .click()
      .catch(() => undefined);
  await comments(a);
  await comments(b);
  await id(b, 'composer.field').click();
  await id(b, 'composer.field').pressSequentially('Looks good @');
  await b.locator('[data-testid^="composer.mention-"]').filter(visible).nth(1).click();
  await id(b, 'composer.send').click();
  await a
    .getByText(/Looks good @/)
    .filter(visible)
    .first()
    .waitFor();
});

await check('a status change arrives live', async () => {
  await id(a, 'task.status-pill')
    .first()
    .click()
    .catch(async () => {
      await a
        .getByRole('button', { name: /^Status/ })
        .filter(visible)
        .first()
        .click();
    });
  await a.getByRole('dialog').getByText('In progress', { exact: true }).click();
  await b
    .getByRole('button', { name: /^Status.*In progress/ })
    .filter(visible)
    .first()
    .waitFor();
});

await check('tidy up', async () => {
  await names.delete();
  await a.goto(`${server.url}/projects`);
  await a.getByRole('button', { name: new RegExp(`^${project}`) }).click({ button: 'right' });
  await id(a, 'projects.menu-archive').click();
  await a
    .getByRole('alertdialog')
    .getByRole('button', { name: /archive/i })
    .click();
});
await names.delete().catch(() => undefined);
await b.waitForTimeout(1500);
await browser.close();
await contextB.close();
server.close();
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `[pair-web] ${failed} failed` : '[pair-web] all passed');
process.exit(failed ? 1 : 0);
