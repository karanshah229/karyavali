#!/usr/bin/env node
/**
 * End-to-end check of the web app on karyavali-dev (test user 1): sign-in, first-time setup, a project, tasks, mouse
 * drag, keyboard, right-click menu, selecting tasks (KD-57, KD-58: Archive, Delete, Restore, KD-59: Assign, Unassign, KD-60: Due date, Priority, Tags, Pin, KD-61: Nudge, KD-62: the question of Move to project, KD-63: the sheets of Make a copy and Show in another project, KD-64: the sheet of Export; `KV_OLD_FUNCTIONS=1` answers `nudgeTasks` itself, for a project without it; `KV_OLD_RULES=1` leaves out saving many at once and a subtask of an assigned task (KD-77), for a project without the rules), task detail, text box keys (KD-3, KD-6), date picker, Repeat (KD-86), My Tasks as a Board, a Table and a Calendar (KD-68), Default project (KD-101; `KV_OLD_PREFS_RULES=1` leaves it out, for a project without its rules), Show times as (KD-98; `KV_OLD_TIME_RULES=1` leaves it out, for a project without its rules), open subtasks in a WhatsApp message (KD-98), notes
 * (headings, undo, paste; KD-8, KD-11), comment (keys, markdown; KD-3, KD-29), attachment, photo preview and marks (KD-87), voice notes with Chrome's fake microphone (KD-87; `KV_OLD_VOICE_RULES=1` leaves them out, for a project without the rule for `durationMs`; other browsers skip them), photo viewer (KD-55), PDF in the viewer (KD-33), the Inbox of test user 2 (KD-104), search, reload, history (Back), archive
 * and sign-out. Uses names scripts/e2e-cleanup.mjs recognises
 * ("Flow <run>").
 *
 *   npm run build:web && npm run e2e:web
 *   npm run e2e:web -- --url https://karyavali-dev.web.app
 *
 * Screenshots: web-artifacts/e2e/.
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';

import { dragFiles, paste as pasteInto } from './test-tools/drag.mjs';
import { fillInbox, MERGED_SAMPLE_ROW, SIXTH_SAMPLE_ROW } from './test-tools/inbox.mjs';
import { samplePdf } from './test-tools/pdf.mjs';
import {
  FAKE_MICROPHONE,
  firstUse,
  inspectVoice,
  leaveAndComeBack,
  pressVoice,
  recorded,
  recordFor,
  startRecording,
} from './test-tools/voice.mjs';
import {
  failInbox,
  holdTaskLists,
  launch,
  mobileRoot,
  resetSetup,
  serveDist,
  signIn,
  VIEWPORTS,
} from './test-tools/web.mjs';

const i = process.argv.indexOf('--url');
const server = i > 0 ? { url: process.argv[i + 1], close() {} } : await serveDist();
const out = path.join(mobileRoot, 'web-artifacts', 'e2e');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const run = `p${Date.now().toString(36).slice(-4)}`;
const project = `Flow ${run}`;
const browser = await launch(FAKE_MICROPHONE);
const context = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
// Playwright's WebKit for Windows needs ~16 ms per stored row, so its pages load slowly.
context.setDefaultTimeout(process.env.KV_BROWSER === 'webkit' ? 90_000 : 20_000);
const errors = [];
let page;
let projectUrl = '';
let n = 0;

async function step(name, fn) {
  n += 1;
  const started = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    const shot = path.join(out, `FAILED-${n}.png`);
    if (page) await page.screenshot({ path: shot });
    console.log(
      `FAIL ${name}\n     ${error.message.split('\n').slice(0, 4).join('\n     ')}\n     ${shot}`,
    );
    throw error;
  }
}
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
// Screens under the current one stay in the page, hidden: match visible elements only.
const visible = { visible: true };
const id = (testId) => page.getByTestId(testId).filter(visible);
const text = (value) => page.getByText(value, { exact: true }).filter(visible).first();
const card = (title) => page.locator('[data-testid^="board.card-"]', { hasText: title });
const column = (status) =>
  page
    .locator('[data-testid^="board.column-"]')
    .filter({ has: page.getByRole('heading', { name: new RegExp(`^${status}`) }) })
    .first();
const dialog = () => page.getByRole('dialog').last();

async function newTask(title) {
  await page.getByRole('button', { name: 'New task' }).click();
  await id('task.title-input').fill(title);
  // D8: the draft is written after a short pause.
  await page.waitForTimeout(1800);
  await page.goBack();
  await id('project.screen').waitFor();
}

let failed = false;
try {
  await step('sign in with a phone number', async () => {
    // Counts the browser's notification prompts; only the setup slide's button may open one. The
    // permission starts undecided, whatever this browser's default is.
    await context.addInitScript(() => {
      const key = 'e2e.prompts';
      const asked = () => Number(localStorage.getItem(key) ?? 0);
      Object.defineProperty(Notification, 'permission', {
        get: () => (asked() ? 'denied' : 'default'),
      });
      Notification.requestPermission = async () => {
        localStorage.setItem(key, String(asked() + 1));
        return 'denied';
      };
    });
    page = await signIn(context, server.url, 1, { setup: true });
    page.on('pageerror', (e) => errors.push(e.message));
    if (process.env.KV_LOG) page.on('console', (m) => console.log('     ' + m.text()));
  });
  const prompts = () => page.evaluate(() => Number(localStorage.getItem('e2e.prompts') ?? 0));
  const home = () => page.getByRole('link', { name: 'My Tasks' });
  await step('a new device asks about notifications, not contacts', async () => {
    await id('setup.notifications').waitFor();
    assert.equal(await home().count(), 0, 'the app is not open behind the slide');
    await shot('setup-notifications');
    await id('setup.not-now').click();
    await home().waitFor();
    assert.equal(await prompts(), 0, '"Not now" opened the browser prompt');
    await page.reload();
    await home().waitFor();
    assert.equal(await id('setup.screen').count(), 0, 'setup came back after a reload');
  });
  await step(
    'a new account: language, notifications, then the page it was heading for',
    async () => {
      await resetSetup(page, { newAccount: true });
      await page.goto(`${server.url}/projects`);
      await id('setup.language').waitFor();
      await shot('setup-language');
      await id('language.option-fr').click();
      await page.getByText('Choisissez votre langue').waitFor();
      await id('language.option-en').click();
      await page.getByText('Choose your language').waitFor();
      await id('setup.next').click();
      await id('setup.notifications').waitFor();
      assert.equal(await prompts(), 0, 'the browser prompt opened before the button');
      await id('setup.allow').click();
      await id('projects.new-project').waitFor();
      assert.equal(await prompts(), 1);
    },
  );
  await step('create a project', async () => {
    await page.getByRole('link', { name: 'Projects' }).click();
    await id('projects.new-project').click();
    await id('new-project.name-input').fill(project);
    // KD-3: the Create button names its shortcut; Ctrl+Enter in the description creates.
    assert.equal(await id('new-project.create').getAttribute('aria-keyshortcuts'), 'Control+Enter');
    await id('new-project.description-input').fill('Made by the browser test');
    await id('new-project.description-input').press('Control+Enter');
    await id('project.screen').waitFor();
    projectUrl = `${server.url}${new URL(page.url()).pathname}`;
    await text('No tasks yet').waitFor();
  });
  await step(
    'an empty list has one add control; "+" floats from the first item (KD-30)',
    async () => {
      const titleY = {};
      // [screen, the add control while empty, the floating "+"]
      for (const [route, emptyId, fabId] of [
        ['fields', 'fields.empty-add', 'fields.add'],
        ['rules', 'rules.empty-add', 'rules.add'],
        ['members', 'members.only-you-hint', 'members.add'],
        ['tags', 'tags.empty-add', 'tags.add'],
      ]) {
        await page.goto(`${projectUrl}/${route}`);
        await id(emptyId).waitFor();
        assert.equal(await id(fabId).count(), 0, `${route}: floating "+" on an empty list`);
        if (route === 'fields' || route === 'tags')
          titleY[route] = (await id(`${route}.empty-title`).boundingBox()).y;
      }
      assert.ok(Math.abs(titleY.tags - titleY.fields) <= 1, `titles: ${JSON.stringify(titleY)}`);
      // The first tag, by keyboard.
      await id('tags.empty-add').focus();
      await page.keyboard.press('Enter');
      await id('tags.name-input').fill('garden');
      await page.keyboard.press('Enter');
      await id('tags.add').waitFor();
      assert.equal(await id('tags.empty-add').count(), 0);
      // The last tag deleted.
      await id(/^tags\.row-/).click();
      await id('tags.delete').click();
      await id('tags.delete-confirm').click();
      await id('tags.empty-add').waitFor();
      assert.equal(await id('tags.add').count(), 0, 'floating "+" after the last tag is deleted');
      await page.goto(projectUrl);
      await id('project.screen').waitFor();
    },
  );
  await step('add three tasks', async () => {
    for (const title of ['Alpha', 'Beta', 'Gamma']) await newTask(title);
    for (const title of ['Alpha', 'Beta', 'Gamma']) await text(title).waitFor();
  });
  await step(
    'a double click on New task opens it once; Back returns to the project (KD-43)',
    async () => {
      await page.getByRole('button', { name: 'New task' }).dblclick();
      await id('task.title-input').waitFor();
      await page.goBack();
      await id('project.screen').waitFor();
      await page.waitForTimeout(500);
      assert.equal(await id('new-task.screen').count(), 0, 'a second New task under the first');
    },
  );
  await step('the new task title stays one line tall while typing (KD-6)', async () => {
    await page.getByRole('button', { name: 'New task' }).click();
    const box = id('task.title-input');
    const height = async () => (await box.boundingBox()).height;
    const empty = await height();
    assert.ok(empty <= 50, `one line tall, not ${empty} px`);
    await box.pressSequentially('Epsilon');
    assert.equal(await height(), empty);
    // Shift+Enter adds nothing to a title; Enter ends editing (and creates the task).
    await box.press('Shift+Enter');
    assert.equal(await box.inputValue(), 'Epsilon');
    await box.press('Enter');
    await id('task.title').getByText('Epsilon', { exact: true }).waitFor();
    assert.equal((await id('task.title').boundingBox()).height, empty);
    await page.goBack();
    await id('project.screen').waitFor();
    await text('Epsilon').waitFor();
  });
  await step('the title does not move on focus, typing or blur (KD-53)', async () => {
    // Where the first line of text starts (a text box has no element for its text: its padding
    // edge), and the top of the row below, which moves if the title's height changes.
    const places = async (testId) => {
      const title = await id(testId).evaluate((el) => {
        const round = (n) => Math.round(n * 10) / 10;
        if (el.tagName !== 'TEXTAREA') {
          const { x, y } = el.firstElementChild.getBoundingClientRect();
          return { x: round(x), y: round(y) };
        }
        const { x, y } = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const px = (name) => parseFloat(style.getPropertyValue(name));
        return {
          x: round(x + px('border-left-width') + px('padding-left')),
          y: round(y + px('border-top-width') + px('padding-top') - el.scrollTop),
        };
      });
      return { ...title, below: (await id('task.status-pill').boundingBox()).y };
    };
    const box = id('task.title-input');
    const read = id('task.title');
    const long = `Eta ${'wraps over more than one line '.repeat(5)}`.trim();
    for (const size of ['wide', 'narrow']) {
      await page.getByRole('button', { name: 'New task' }).click();
      await box.waitFor();
      await page.setViewportSize(VIEWPORTS[size]);
      await box.blur();
      await read.waitFor();
      const before = await places('task.title');
      await read.click();
      await box.waitFor();
      assert.deepEqual(await places('task.title-input'), before, `${size}: on focus`);
      await box.press('E');
      assert.deepEqual(await places('task.title-input'), before, `${size}: first letter`);
      await box.fill('');
      await box.blur();
      await read.waitFor();
      assert.deepEqual(await places('task.title'), before, `${size}: on blur`);
      // The same for a title that wraps, once saved.
      await read.click();
      await box.fill(long);
      const editing = await places('task.title-input');
      assert.ok(editing.below > before.below, `${size}: the long title wraps`);
      await box.press('Enter');
      await read.getByText(long, { exact: true }).waitFor();
      // Saving adds the breadcrumb above the title, so compare heights here and places after it.
      await id('task.breadcrumb-project').waitFor();
      const saved = await places('task.title');
      assert.equal(saved.below - saved.y, editing.below - editing.y, `${size}: long title saved`);
      await read.click();
      await box.waitFor();
      assert.deepEqual(await places('task.title-input'), saved, `${size}: long title, on focus`);
      await box.blur();
      await read.waitFor();
      assert.deepEqual(await places('task.title'), saved, `${size}: long title, on blur`);
      await page.setViewportSize(VIEWPORTS.wide);
      await page.goBack();
      await id('project.screen').waitFor();
    }
  });
  await step('the Project menu stays open while a typed title waits (KD-2)', async () => {
    await page.getByRole('button', { name: 'New task' }).click();
    await id('task.title-input').fill('Delta');
    await id('task.project-row').click();
    // Longer than the 1 s pause that writes the task.
    await page.waitForTimeout(2000);
    await id('new-task.project-menu').waitFor();
    await shot('new-task-project');
    await page.keyboard.press('Escape');
    await id('task.breadcrumb-project').waitFor();
    await id('task.project-row').click();
    await id('project-picker.current').getByText(project, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await page.goBack();
    await id('project.screen').waitFor();
  });
  await step('Default assignee: a new task starts with whoever creates it (KD-41)', async () => {
    const setDefault = async (option, shown) => {
      await page.getByRole('button', { name: 'More', exact: true }).filter(visible).click();
      await id('project.menu-settings').click();
      await id('project-settings.default-assignee').click();
      await id(`project-settings.default-assignee-${option}`).click();
      await id('project-settings.default-assignee').getByText(shown, { exact: true }).waitFor();
    };
    await setDefault('creator', 'Whoever creates the task');
    await shot('default-assignee');
    await page.goBack();
    await id('project.screen').waitFor();
    await page.getByRole('button', { name: 'New task' }).click();
    const assignees = id('task.assignees-row');
    assert.equal(await assignees.getAttribute('aria-label'), 'Assignees: You');
    await id('task.title-input').fill('Zeta');
    await id('task.title-input').press('Enter');
    await id('task.title').getByText('Zeta', { exact: true }).waitFor();
    await page.goBack();
    await id('project.screen').waitFor();
    // Written with the task: the saved task shows it.
    await text('Zeta').click();
    await id('task.screen').waitFor();
    assert.equal(await id('task.assignees-row').getAttribute('aria-label'), 'Assignees: You');
    // A new subtask starts with it too (owner 2026-12-24). Needs the KD-77 rules: older ones refuse
    // the subtask's first save, and the assignment behind it.
    if (!process.env.KV_OLD_RULES) {
      await id('task.add-details').click();
      await id('task.add-details-menu').getByText('Subtask', { exact: true }).click();
      await id('task.add-subtask-input').fill('Zeta part');
      await id('task.add-subtask-input').press('Enter');
      await text('Zeta part').click();
      await id('task.parent-link').waitFor();
      await id('task.assignees-row').and(page.locator('[aria-label="Assignees: You"]')).waitFor();
      // KD-77: a subtask below an assigned task is really saved.
      await page.reload();
      await id('task.parent-link').waitFor();
      await page.goBack();
      await id('task.screen').waitFor();
    }
    await page.goBack();
    await id('project.screen').waitFor();
    await setDefault('none', 'None');
    await page.goBack();
    await id('project.screen').waitFor();
  });
  await step(
    'Nudge everyone: in the project menu, dimmed with nobody to nudge (KD-49)',
    async () => {
      await page.getByRole('button', { name: 'More', exact: true }).filter(visible).click();
      const item = id('project.menu-nudge-everyone');
      await item.waitFor();
      // Every task here is assigned to You only: nobody else to remind.
      assert.equal(
        await item.getAttribute('aria-label'),
        'Nudge everyone, No open tasks with someone to nudge',
      );
      assert.equal(await item.getAttribute('aria-disabled'), 'true');
      await page.keyboard.press('Escape');
      await dialog().waitFor({ state: 'detached' });
    },
  );
  await step('About: the version, and no Update line on the web (KD-43 follow-up)', async () => {
    await page.goto(`${server.url}/profile/about`);
    await id('about.version').waitFor();
    assert.match(await id('about.version').innerText(), /^Version \d/);
    assert.equal(await page.getByTestId('about.update').count(), 0);
    await page.goBack();
    await id('project.screen').waitFor();
  });
  await step('switch to the board', async () => {
    await page.getByRole('button', { name: 'More', exact: true }).filter(visible).click();
    await dialog().getByText('Board', { exact: true }).click();
    await card('Alpha').waitFor();
    await dialog().waitFor({ state: 'detached' });
  });
  await step('drag a card to the next status with the mouse', async () => {
    const from = await card('Alpha').boundingBox();
    const to = await column('In progress').boundingBox();
    const start = { x: from.x + 60, y: from.y + 20 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(to.x + 100, to.y + 120, { steps: 30 });
    await page.waitForTimeout(300);
    await shot('dragging');
    await page.mouse.up();
    await column('In progress').getByText('Alpha', { exact: true }).waitFor();
  });
  await step('right-click opens the card menu; Escape closes it', async () => {
    await card('Beta').click({ button: 'right' });
    await dialog().waitFor();
    await page.waitForTimeout(500);
    await shot('card-menu');
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
  });
  // ---------- KD-48 / KD-57: selecting tasks ----------
  const bulk = (name) => id(`bulk.${name}`);
  const selected = async (n) =>
    page.waitForFunction(
      (want) =>
        [...document.querySelectorAll('[data-testid="bulk.count"]')].some(
          (e) => e.checkVisibility() && e.textContent.startsWith(`${want} `),
        ),
      n,
    );
  const showView = async (name) => {
    await page.getByRole('button', { name: 'More', exact: true }).filter(visible).click();
    await dialog().getByText(name, { exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
  };
  const row = (title) => page.locator('[data-testid^="list-view.row-"]', { hasText: title });
  await step('Select on the board: clicks tick, nothing drags or opens (KD-57)', async () => {
    const searchBox = await id('project.search-input').boundingBox();
    await id('project.select-button').click();
    await selected(0);
    const bar = await bulk('bar').boundingBox();
    assert.ok(Math.abs(bar.height - 48) <= 1, `the bar is ${bar.height} high, not 48`);
    assert.ok(Math.abs(bar.y - searchBox.y) <= 2, 'the bar is not where the search row was');
    await card('Alpha').click();
    await card('Beta').click();
    await selected(2);
    assert.equal(await card('Beta').getAttribute('aria-pressed'), 'true');
    assert.equal(await id('task.screen').count(), 0, 'a card opened while selecting');
    await shot('select-board');
    // Browser Back stops selecting and stays on the project.
    await page.goBack();
    await bulk('bar').waitFor({ state: 'detached' });
    await id('project.search-input').waitFor();
  });
  await step('right-click → Select; Shift-click ticks the rows between (KD-57)', async () => {
    await showView('List');
    // By place, not title: Shift-click is about neighbours, whichever tasks they are.
    const nth = (i) => page.locator('[data-testid^="list-view.row-"]').filter(visible).nth(i);
    await nth(0).click({ button: 'right' });
    await id('task-menu.select').click();
    await selected(1);
    await nth(2).click({ modifiers: ['Shift'] });
    await selected(3);
    await nth(1).focus();
    await page.keyboard.press('Space');
    await selected(2);
    await shot('select-list');
    const all = Number((await bulk('select-all').innerText()).match(/\d+/)[0]);
    assert.ok(all > 3, `Select all offers ${all}`);
    await bulk('select-all').click();
    await selected(all);
    // Two or more ticked on a wide window: Assign is in the bar, Delete never is.
    await bulk('assign').waitFor();
    await bulk('more').click();
    await bulk('delete').waitFor();
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await bulk('stop').click();
  });
  await step('one ticked task keeps its whole menu in the bar and More (KD-57)', async () => {
    await id('project.select-button').click();
    await row('Beta').click();
    await bulk('more').click();
    for (const action of ['open', 'pin', 'delete']) await id(`task-menu.${action}`).waitFor();
    await page.waitForTimeout(400);
    await shot('select-more');
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await selected(1);
    await bulk('archive').waitFor();
    await bulk('complete').click();
    await bulk('bar').waitFor({ state: 'detached' });
    await row('Beta').click({ button: 'right' });
    await id('task-menu.complete').click();
  });
  await step('change the Status of several tasks, then complete and reopen them', async () => {
    const statusOf = async (title, status) =>
      page
        .locator(`[data-testid^="list-view.row-"][aria-label*="${title}"][aria-label*="${status}"]`)
        .waitFor();
    const selectThree = async () => {
      await id('project.select-button').click();
      for (const title of ['Alpha', 'Beta', 'Gamma']) await row(title).click();
      await selected(3);
    };
    await selectThree();
    await bulk('change-status').click();
    await id('bulk.status-sheet').waitFor();
    await dialog().getByText('In progress', { exact: true }).click();
    // Alpha is there already (dragged above): only real changes count.
    await text('Changed 2 tasks').waitFor();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await statusOf(title, 'In progress');
    // Saved, not only shown: the same after a reload.
    await page.waitForTimeout(2500);
    await page.reload();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await statusOf(title, 'In progress');
    await selectThree();
    await bulk('complete').click();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await statusOf(title, 'Done');
    await selectThree();
    assert.equal(await bulk('complete').innerText(), 'Reopen');
    await bulk('complete').click();
    for (const title of ['Alpha', 'Beta', 'Gamma']) await statusOf(title, 'To do');
    assert.equal(await page.getByText("couldn't be changed").count(), 0);
  });
  // ---------- KD-58: Archive, Delete, Restore ----------
  const tick = async (titles) => {
    await id('project.select-button').click();
    for (const title of titles) await row(title).click();
    await selected(titles.length);
  };
  const restoreRow = (list, title) =>
    page.locator(`[data-testid^="${list}-tasks.row-"]`, { hasText: title });
  /** Opens Archived or Deleted tasks, ticks these and restores them, then opens the project. */
  const restoreFrom = async (list, titles, { inList = true } = {}) => {
    await page.waitForTimeout(1500);
    await page.goto(`${projectUrl}/${list}`);
    await restoreRow(list, titles[0]).waitFor();
    // The menu starts selecting too.
    await restoreRow(list, titles[0]).click({ button: 'right' });
    await id(`${list}-tasks.menu-select`).click();
    await selected(1);
    for (const title of titles.slice(1)) await restoreRow(list, title).click();
    await selected(titles.length);
    await page.waitForTimeout(300);
    await shot(`select-${list}`);
    await bulk('restore').click();
    for (const title of titles) await restoreRow(list, title).waitFor({ state: 'detached' });
    await page.waitForTimeout(1500);
    if (!inList) return;
    await page.goto(projectUrl);
    for (const title of titles) await row(title).waitFor();
  };
  await step('Archive and Delete ask first; Cancel keeps the selection (KD-58)', async () => {
    await tick(['Beta', 'Gamma']);
    await bulk('archive').click();
    await text('Archive 2 tasks?').waitFor();
    await text('They move to Archived tasks. You can restore them anytime.').waitFor();
    await page.waitForTimeout(300);
    await shot('archive-two');
    await bulk('confirm-cancel').click();
    await selected(2);
    await bulk('more').click();
    await bulk('delete').click();
    await text('Delete 2 tasks?').waitFor();
    await page.getByText('Owners and Members can restore them').filter(visible).waitFor();
    await page.waitForTimeout(300);
    await shot('delete-two');
    await bulk('confirm-cancel').click();
    await selected(2);
    await bulk('stop').click();
  });
  await step('archive one, delete one, restore them by selecting (KD-58)', async () => {
    await tick(['Gamma']);
    await bulk('archive').click();
    await id('task-menu.archive-confirm').click();
    await row('Gamma').waitFor({ state: 'detached' });
    await restoreFrom('archived', ['Gamma']);
    await tick(['Gamma']);
    await bulk('more').click();
    await id('task-menu.delete').click();
    await id('task-menu.delete-confirm').click();
    await row('Gamma').waitFor({ state: 'detached' });
    await restoreFrom('deleted', ['Gamma']);
  });
  await step('archive, delete and restore several at once (KD-58)', async () => {
    const three = ['Alpha', 'Beta', 'Gamma'];
    await tick(three);
    await bulk('archive').click();
    await bulk('confirm').click();
    await text('Archived 3 tasks').waitFor();
    for (const title of three) await row(title).waitFor({ state: 'detached' });
    await restoreFrom('archived', three);
    await tick(three);
    await bulk('more').click();
    await bulk('delete').click();
    await bulk('confirm').click();
    await text('Deleted 3 tasks').waitFor();
    // Gone from the list = stored in the browser; leaving before that loses the change (KD-70).
    for (const title of three) await row(title).waitFor({ state: 'detached' });
    await restoreFrom('deleted', three);
    assert.equal(await page.getByText("couldn't be changed").count(), 0);
  });
  // ---------- KD-59: Assign, Unassign, Unassign me ----------
  /** The button of an action: in the bar, or else in More. */
  const act = async (name) => {
    // The bar has more places once it knows its width.
    await page.waitForTimeout(300);
    if ((await bulk(name).count()) === 0) await bulk('more').click();
    await bulk(name).click();
  };
  const pickMe = async () => {
    await id('people-picker.sheet').waitFor();
    await dialog().getByRole('checkbox', { name: /^You/ }).click();
    await id('people-picker.done').click();
    await id('people-picker.sheet').waitFor({ state: 'detached' });
  };
  /** Opens the task and says whether it is assigned to me. */
  const mineIs = async (title, mine) => {
    await row(title).click();
    await id('task.screen').waitFor();
    if (mine)
      await page
        .getByLabel(/^Assignees: You/)
        .filter(visible)
        .waitFor();
    else
      await page
        .getByLabel(/^Assignees: You/)
        .filter(visible)
        .waitFor({ state: 'detached' });
    await page.goBack();
    await row(title).waitFor();
  };
  await step('assign and leave one ticked task (KD-59)', async () => {
    await tick(['Beta']);
    await act('assign');
    await pickMe();
    await bulk('bar').waitFor({ state: 'detached' });
    await mineIs('Beta', true);
    await tick(['Beta', 'Gamma']);
    await act('assign');
    await text('They are added to 2 tasks. People already assigned stay.').waitFor();
    assert.equal(await dialog().getByRole('checkbox', { checked: true }).count(), 0);
    assert.ok(await id('people-picker.done').isDisabled(), 'Add works with nobody picked');
    await page.waitForTimeout(300);
    // KD-102: the list takes the room in the sheet; it used to stay at its smallest height.
    const sheetBox = await id('people-picker.sheet').boundingBox();
    const listBox = await id('people-picker.list').boundingBox();
    assert.ok(
      listBox.height > sheetBox.height / 2,
      `the people list is ${listBox.height} px of ${sheetBox.height} px`,
    );
    await shot('assign-many');
    await id('people-picker.cancel').click();
    await selected(2);
    await act('unassign');
    await text('On 1 of 2 tasks').waitFor();
    await page.waitForTimeout(300);
    await shot('unassign-many');
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await selected(2);
    await act('unassign-me');
    await text('Unassign yourself from 1 task?').waitFor();
    await text('You can still see it.').waitFor();
    await page.waitForTimeout(300);
    await shot('unassign-me');
    await bulk('confirm-cancel').click();
    await selected(2);
    await bulk('stop').click();
    await tick(['Beta']);
    await act('unassign-me');
    await bulk('confirm').click();
    await bulk('bar').waitFor({ state: 'detached' });
    await mineIs('Beta', false);
  });
  await step('assign, unassign and leave several at once (KD-59)', async () => {
    const three = ['Alpha', 'Beta', 'Gamma'];
    await tick(three);
    await act('assign');
    await pickMe();
    await text('Changed 3 tasks').waitFor();
    await page.waitForTimeout(2500);
    await page.reload();
    for (const title of three) await mineIs(title, true);
    await tick(three);
    await act('unassign');
    await text('On 3 of 3 tasks').waitFor();
    await dialog().getByRole('checkbox', { name: /^You/ }).click();
    await id('bulk.unassign-done').click();
    await text('Changed 3 tasks').waitFor();
    await mineIs('Alpha', false);
    await tick(three);
    await act('assign');
    await pickMe();
    await bulk('bar').waitFor({ state: 'detached' });
    await tick(three);
    await act('unassign-me');
    await text('Unassign yourself from 3 tasks?').waitFor();
    await bulk('confirm').click();
    await bulk('bar').waitFor({ state: 'detached' });
    for (const title of three) await mineIs(title, false);
    assert.equal(await page.getByText("couldn't be changed").count(), 0);
  });
  // ---------- KD-60: Due date, Priority, Tags, Pin ----------
  /** The row in List says this (its label has the date, Priority and tags). */
  const says = (title, words) =>
    page
      .locator(`[data-testid^="list-view.row-"][aria-label*="${title}"][aria-label*="${words}"]`)
      .waitFor();
  const saysNot = (title, words) =>
    page
      .locator(`[data-testid^="list-view.row-"][aria-label*="${title}"][aria-label*="${words}"]`)
      .waitFor({ state: 'detached' });
  const closeSheet = async () => {
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
  };
  const three = ['Alpha', 'Beta', 'Gamma'];
  await step('Due date, Priority and Tags of ticked tasks; Pin and Unpin (KD-60)', async () => {
    await tick(['Beta']);
    await act('priority');
    await id('task.priority-option-high').click();
    await bulk('bar').waitFor({ state: 'detached' });
    await says('Beta', 'High');
    await tick(['Beta', 'Gamma']);
    await act('due');
    // Neither has a date: there is nothing to move.
    await id('date-picker.sheet').waitFor();
    assert.equal(await id('date-picker.move-by-days').count(), 0);
    await closeSheet();
    await selected(2);
    await act('tags');
    await id('tag-picker.sheet').waitFor();
    await closeSheet();
    await selected(2);
    await bulk('stop').click();
    await tick(three);
    await act('pin');
    await text('Pinned 3 tasks').waitFor();
    await tick(three);
    await bulk('more').click();
    assert.equal(await bulk('pin').innerText(), 'Unpin');
    await bulk('pin').click();
    await text('Unpinned 3 tasks').waitFor();
  });
  // Needs the KD-60 rules; KV_OLD_RULES=1 leaves it out against a project that has older ones.
  if (!process.env.KV_OLD_RULES)
    await step('set, move and clear dates, Priority and tags of several (KD-60)', async () => {
      await tick(three);
      await act('due');
      await id('date-picker.today').click();
      await text('Changed 3 tasks').waitFor();
      for (const title of three) await says(title, 'Today');
      await tick(three);
      await act('due');
      await id('date-picker.move-by-days').waitFor();
      await page.waitForTimeout(300);
      await shot('due-many');
      await id('date-picker.move-by-days').click();
      await id('bulk.move-days-done').waitFor();
      await page.waitForTimeout(300);
      await shot('move-by-days');
      await id('bulk.move-days-done').click();
      for (const title of three) await says(title, 'Tomorrow');
      await tick(three);
      await act('priority');
      await id('task.priority-option-high').click();
      // Beta has it already.
      await text('Changed 2 tasks').waitFor();
      for (const title of three) await says(title, 'High');
      await tick(['Alpha', 'Beta']);
      await act('tags');
      await id('tag-picker.search').fill('garden');
      await id('tag-picker.create').click();
      await id('tag-picker.done').click();
      for (const title of ['Alpha', 'Beta']) await says(title, 'garden');
      // Saved, not only shown.
      await page.waitForTimeout(2500);
      await page.reload();
      for (const title of three) await says(title, 'Tomorrow');
      for (const title of ['Alpha', 'Beta']) await says(title, 'garden');
      await tick(three);
      await act('tags');
      const garden = dialog().getByRole('checkbox', { name: /^garden/ });
      await text('On 2 of 3 tasks').waitFor();
      assert.equal(await garden.getAttribute('aria-checked'), 'mixed');
      await page.waitForTimeout(300);
      await shot('tags-many');
      await garden.click();
      await garden.click();
      await id('tag-picker.done').click();
      for (const title of ['Alpha', 'Beta']) await saysNot(title, 'garden');
      await tick(three);
      await act('due');
      await id('date-picker.no-date').click();
      await tick(three);
      await act('priority');
      await id('task.priority-option-none').click();
      for (const title of three) {
        await saysNot(title, 'Tomorrow');
        await saysNot(title, 'High');
      }
      assert.equal(await page.getByText("couldn't be changed").count(), 0);
    });
  // ---------- KD-89: Share on WhatsApp ----------
  await step('ticked tasks go in one WhatsApp message per person (KD-89)', async () => {
    const ravi = () => dialog().getByRole('checkbox', { name: /^Ravi Contact/ });
    // Never opens WhatsApp: only the links count.
    const links = [];
    await context.route(/wa\.me|whatsapp\.com/, (route) => {
      links.push(new URL(route.request().url()));
      return route.fulfill({ contentType: 'text/html', body: 'stopped by the test' });
    });
    await tick(['Alpha', 'Beta']);
    await act('assign');
    await id('people-picker.sheet').waitFor();
    await ravi().click();
    await id('people-picker.done').click();
    await text('Changed 2 tasks').waitFor();
    await tick(three);
    await act('share');
    await id('share.sheet').waitFor();
    await dialog()
      .getByText(/^1 task has nobody else assigned/)
      .waitFor();
    await dialog()
      .getByRole('checkbox', { name: /^Ravi Contact.*2 tasks/ })
      .waitFor();
    await page.waitForTimeout(300);
    await shot('share-many');
    // KD-98: a template for this share only.
    const template = (name) => dialog().getByRole('button', { name: `Template, ${name}` });
    await template('Simple list').click();
    await id('share.template-builtin-detailed').click();
    await template('Detailed').waitFor();
    await id('share.preview')
      .getByText(/Status: /)
      .waitFor();
    await page.waitForTimeout(300);
    await shot('share-many-template');
    await id('share.cancel').click();
    await dialog().waitFor({ state: 'detached' });
    await selected(3);
    await act('share');
    await template('Simple list').click();
    await id('share.template-builtin-detailed').click();
    await id('share.send').getByText('Send to Ravi Contact').click();
    await page.waitForTimeout(1500);
    assert.equal(links.length, 1, `${links.length} chats opened`);
    const message = links[0].searchParams.get('text');
    assert.match(message, /Alpha/);
    assert.match(message, /Beta/);
    assert.doesNotMatch(message, /Gamma/, 'Ravi got a task that is not theirs');
    assert.equal(message.match(/Hi Ravi Contact,/g)?.length, 1, 'one greeting');
    assert.equal(message.match(/Status: /g)?.length, 2, 'the template for each task');
    for (const p of context.pages()) if (p !== page) await p.close();
    await context.unroute(/wa\.me|whatsapp\.com/);
    await page.goto(projectUrl);
    // As they were.
    await tick(['Alpha', 'Beta']);
    await act('unassign');
    await ravi().click();
    await id('bulk.unassign-done').click();
    await text('Changed 2 tasks').waitFor();
  });
  // ---------- KD-61: Nudge ----------
  await step('nudge one task, then several: the one from today is left out (KD-61)', async () => {
    const ravi = () => dialog().getByRole('checkbox', { name: /^Ravi Contact/ });
    await tick(three);
    // No Nudge with nobody assigned. Waits: soon after a page load the browser can show the version
    // from before the last change until the server answers (KD-58).
    await bulk('nudge').waitFor({ state: 'detached' });
    await bulk('stop').click();
    await tick(three);
    await act('assign');
    await id('people-picker.sheet').waitFor();
    await ravi().click();
    await id('people-picker.done').click();
    await text('Changed 3 tasks').waitFor();
    // The server has them.
    await page.waitForTimeout(2500);
    await tick(['Beta']);
    await act('nudge');
    await text('Nudged Ravi Contact').waitFor();
    await bulk('bar').waitFor({ state: 'detached' });
    await tick(['Beta']);
    await act('nudge');
    await text('You already nudged today. You can nudge again tomorrow.').waitFor();
    await bulk('stop').click();

    const sent = [];
    await context.route('**/nudgeTasks', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') sent.push(request.postDataJSON().data);
      if (!process.env.KV_OLD_FUNCTIONS) return route.continue();
      return route.fulfill({
        status: request.method() === 'POST' ? 200 : 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*, authorization, content-type',
        },
        contentType: 'application/json',
        body: JSON.stringify({
          result: { ok: true, nudgedIds: ['someone'], taskCount: 2, notOnApp: [] },
        }),
      });
    });
    await tick(three);
    await act('nudge');
    await text('Nudge about 2 of 3 tasks?').waitFor();
    await text('1 is skipped: you already nudged about it today.').waitFor();
    await page.waitForTimeout(300);
    await shot('nudge-many');
    await bulk('confirm').click();
    await text('Nudged 1 person').waitFor();
    await bulk('bar').waitFor({ state: 'detached' });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].tasks.length, 2);
    await context.unroute('**/nudgeTasks');
    // As they were.
    await tick(three);
    await act('unassign');
    await ravi().click();
    await id('bulk.unassign-done').click();
    await text('Changed 3 tasks').waitFor();
  });
  // ---------- KD-62: Move to project (the move itself: e2e-shared-web.mjs, on the emulators) ----------
  await step(
    'Move to project asks for two tasks, and Cancel keeps them ticked (KD-62)',
    async () => {
      await tick(['Alpha', 'Beta']);
      await act('move');
      await text('These tasks are here now').waitFor();
      await dialog()
        .locator('[data-testid^="project-picker.row-"]')
        .filter({ hasText: 'Personal' })
        .click();
      await text('Move 2 tasks to Personal?').waitFor();
      await page.waitForTimeout(300);
      await shot('move-many');
      await bulk('confirm-cancel').click();
      await selected(2);
      await bulk('stop').click();
    },
  );
  // ---------- KD-63: the sheets (the jobs themselves: e2e-shared-web.mjs) ----------
  await step('Make a copy and Show in another project for two tasks (KD-63)', async () => {
    await tick(['Alpha', 'Beta']);
    await act('copy');
    await id('copy.create').getByText('Copy 2 tasks').waitFor();
    await page.waitForTimeout(300);
    await shot('copy-many');
    await id('copy.cancel').click();
    await selected(2);
    await act('show-in');
    await dialog().locator('[data-testid^="project-picker.row-"]').first().waitFor();
    await page.waitForTimeout(300);
    await shot('show-in-many');
    await page.keyboard.press('Escape');
    await selected(2);
    await bulk('stop').click();
  });
  // ---------- KD-64: the sheet (the file itself: e2e-shared-web.mjs) ----------
  await step('Export for two tasks; Cancel keeps them ticked (KD-64)', async () => {
    await tick(['Alpha', 'Beta']);
    await act('export');
    await id('export.project').getByText('2 tasks').waitFor();
    assert.equal(await id('export.include-archived').count(), 0);
    await page.waitForTimeout(300);
    await shot('export-many');
    await id('export.cancel').click();
    await selected(2);
    await bulk('stop').click();
  });
  await step('back to the board', async () => {
    await showView('Board');
    await card('Beta').waitFor();
  });
  await step('open a card with the keyboard, go Back', async () => {
    await card('Beta').focus();
    await page.keyboard.press('Enter');
    await id('task.screen').waitFor();
    await page.goBack();
    await card('Beta').waitFor();
  });
  await step('open a card with a click and rename it', async () => {
    await card('Beta').click();
    await id('task.screen').waitFor();
    await id('task.title').click();
    await id('task.title-input').fill('Beta renamed');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
  });
  await step('comment keys: Shift+Enter new line, Enter and Ctrl+Enter send (KD-3)', async () => {
    await id('task.activity-comments').click();
    const field = id('composer.field');
    await field.click();
    const oneLine = (await field.boundingBox()).height;
    await field.pressSequentially('First line');
    await field.press('Shift+Enter');
    await field.pressSequentially('second line');
    assert.equal(await field.inputValue(), 'First line\nsecond line');
    assert.ok((await field.boundingBox()).height > oneLine, 'the box grows with a second line');
    await id('composer.send').hover();
    await shot('comment-shortcut');
    await field.press('Enter');
    await page.getByText('second line', { exact: false }).filter(visible).first().waitFor();
    assert.equal(await field.inputValue(), '');
    assert.equal((await field.boundingBox()).height, oneLine);
    await field.pressSequentially('Sent with the shortcut');
    await field.press('Control+Enter');
    await text('Sent with the shortcut').waitFor();
    assert.equal(await field.inputValue(), '');
  });
  await step('a link in a comment is a real link (KD-54)', async () => {
    await context.route('https://example.com/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: 'example' }),
    );
    await id('composer.field').fill('See https://example.com/one');
    await id('composer.field').press('Enter');
    const link = page.getByRole('link', { name: 'https://example.com/one' }).filter(visible);
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), 'https://example.com/one');
    const here = page.url();
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      link.click({ modifiers: ['ControlOrMeta'] }),
    ]);
    await tab.close();
    assert.equal(page.url(), here, 'Ctrl+click leaves the app where it is');
    // Right-click: the browser's own menu, not the comment's.
    await page.evaluate(() =>
      addEventListener('contextmenu', (e) => (window.kvBlocked = e.defaultPrevented)),
    );
    await link.click({ button: 'right' });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.kvBlocked ?? false), false);
    assert.equal(await text('Copy text').count(), 0, "the comment's menu stays closed");
    await page.keyboard.press('Escape');
  });
  await step('a pasted markdown comment keeps its lines and shows formatted (KD-29)', async () => {
    const field = id('composer.field');
    const body = '## Plan\n- **First** step\n- Second step\n\nRun `npm run check`';
    await field.click();
    // A real paste where the browser allows the clipboard (Chromium); else typed in one go.
    const pasted = await context
      .grantPermissions(['clipboard-read', 'clipboard-write'])
      .then(() => page.evaluate((t) => navigator.clipboard.writeText(t).then(() => true), body))
      .catch(() => false);
    if (pasted) await page.keyboard.press('Control+V');
    else await page.keyboard.insertText(body);
    assert.equal(await field.inputValue(), body, 'the pasted line breaks are kept');
    await field.press('Control+Enter');
    const row = page.locator('[data-testid^="comments.row-"]', { hasText: 'Second step' }).last();
    await row.waitFor();
    const shown = await row.innerText();
    assert.ok(shown.includes('Plan') && shown.includes('First step'), shown);
    assert.ok(!/##|\*\*|`/.test(shown), `raw markdown in the comment: ${shown}`);
    assert.equal(
      await row.getByText('First', { exact: true }).evaluate((e) => getComputedStyle(e).fontWeight),
      '600',
    );
    await row.scrollIntoViewIfNeeded();
    await shot('comment-markdown');
  });
  await step(
    'the composer stays pinned to the bottom of the task page while it scrolls (KD-38)',
    async () => {
      const dock = id('composer.dock');
      const screenBox = await id('task.screen').boundingBox();
      const before = await dock.boundingBox();
      // In the task page, not the browser window: same column, at its bottom.
      assert.ok(before.x >= screenBox.x - 1, `dock x ${before.x} vs page ${screenBox.x}`);
      assert.ok(
        before.x + before.width <= screenBox.x + screenBox.width + 1,
        'dock inside the page column',
      );
      assert.ok(
        Math.abs(before.y + before.height - (screenBox.y + screenBox.height)) <= 2,
        `dock bottom ${before.y + before.height} vs page bottom ${screenBox.y + screenBox.height}`,
      );
      // Scroll the task back to its title: the composer does not move and stays usable.
      const title = id('task.title');
      // isVisible() ignores scrolling: compare the title's box with the top of the page instead.
      const titleShown = async () => (await title.boundingBox()).y >= screenBox.y;
      assert.ok(!(await titleShown()), 'the thread starts scrolled past the title');
      await page.mouse.move(screenBox.x + screenBox.width / 2, screenBox.y + screenBox.height / 3);
      for (let i = 0; i < 10 && !(await titleShown()); i++) {
        await page.mouse.wheel(0, -800);
        await page.waitForTimeout(200);
      }
      assert.ok(await titleShown(), 'scrolled back to the title');
      assert.deepEqual(await dock.boundingBox(), before, 'the composer moved with the scroll');
      assert.ok(await id('composer.field').isVisible());
      await shot('comment-pinned-top');
      // History has no composer.
      await id('task.activity-history').click();
      await dock.waitFor({ state: 'hidden' });
      await id('task.activity-comments').click();
      await dock.waitFor();
    },
  );
  await step('set a due date with the date picker', async () => {
    await id('task.due-row').click();
    await id('date-picker.calendar').click();
    await page.locator('#karyavali-date-time-input').fill('2027-03-15');
    await shot('date-picker');
    await page.locator('dialog button[type=submit]').click();
    await id('date-picker.done').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await id('task.due-row').getByText('15 Mar').waitFor();
    await shot('task');
  });
  await step('Repeat has its own row; mouse and keyboard (KD-86)', async () => {
    const row = id('task.repeat-row');
    await row.and(page.getByRole('button', { name: 'Repeat, Never' })).waitFor();
    await row.click();
    await id('repeat.screen').waitFor();
    await id('repeat.removes-due-note').waitFor();
    await shot('repeat');
    await id('repeat.option-weekly').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await row.getByText('Every week on Monday').waitFor();
    // A repeating task has no due date; its day stays in the schedule.
    await id('task.due-row').waitFor({ state: 'detached' });
    await shot('repeat-row');
    // Escape changes nothing and gives the row the focus back; Enter opens the sheet again.
    await row.focus();
    await page.keyboard.press('Enter');
    await id('repeat.screen').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('data-testid') === 'task.repeat-row',
    );
    await page.keyboard.press('Enter');
    await id('repeat.option-never').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await row.getByText('Never').waitFor();
    // Room for a due date again: it did not come back by itself.
    await id('task.due-row').getByText('Add').waitFor();
    // Saved, not only shown.
    await page.waitForTimeout(2500);
    await page.reload();
    await row.getByText('Never').waitFor();
    await id('task.due-row').getByText('Add').waitFor();
  });
  await step('write notes', async () => {
    await id('task.description').click();
    await id('task.description-input').fill('First line\n**bold** words');
    // KD-8 follow-up: when the tools do not fit on one row, Done stays at the end of the first.
    await page.setViewportSize(VIEWPORTS.zoomed);
    const bar = await id('editor.toolbar').boundingBox();
    const bold = await id('editor.bold').boundingBox();
    const heading = await id('editor.heading').boundingBox();
    const done = await id('editor.done').boundingBox();
    assert.ok(heading.y > bold.y, 'the tools wrap at 320 px');
    assert.ok(Math.abs(done.y - bold.y) < 2, 'Done is on the first row');
    assert.ok(bar.x + bar.width - (done.x + done.width) < 12, 'Done is at the end of the row');
    await shot('notes-toolbar-narrow');
    await page.setViewportSize(VIEWPORTS.wide);
    await id('editor.done').click();
    await text('bold').waitFor();
  });
  await step('add a tag from Add details (KD-4)', async () => {
    await id('task.add-details').click();
    await id('task.add-details-tags').click();
    await id('tag-picker.search').fill('errand');
    await id('tag-picker.create').click();
    await id('tag-picker.done').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await id('task.tags-row').getByText('errand').waitFor();
    // KD-28: Add details sits right under the property rows (Tags now last), above the notes.
    const top = async (testId) => (await id(testId).boundingBox()).y;
    const tagsBottom = await id('task.tags-row')
      .boundingBox()
      .then((b) => b.y + b.height);
    const addDetails = await top('task.add-details');
    assert.ok(tagsBottom <= addDetails, 'Add details is under the Tags row');
    assert.ok(addDetails < (await top('task.description')), 'Add details is above the notes');
  });
  await step('attach a screenshot and wait until it is uploaded', async () => {
    // Storage answers that are refusals (a 403 from the rules) fail the step, whatever the tile shows.
    const refused = [];
    const onResponse = (r) => {
      if (r.url().includes('firebasestorage') && r.status() >= 400)
        refused.push(`${r.request().method()} ${r.status()}`);
    };
    page.on('response', onResponse);
    // A Windows-screenshot-sized PNG with so much detail that it stays over 256 KB as a JPEG, so the
    // SDK uses a resumable upload.
    const png = Buffer.from(
      await page.evaluate(async () => {
        const c = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
        const g = c.getContext('2d');
        g.fillStyle = '#f3f3f3';
        g.fillRect(0, 0, c.width, c.height);
        const noise = g.getImageData(0, 0, c.width, 900);
        for (let p = 0; p < noise.data.length; p += 4) noise.data[p] = Math.random() * 255;
        g.putImageData(noise, 0, 0);
        const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let k = 0; k < bytes.length; k += 0x8000)
          s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
        return btoa(s);
      }),
      'base64',
    );
    assert.ok(png.length > 256 * 1024, `test image is only ${png.length} bytes`);
    const chooser = page.waitForEvent('filechooser');
    await id('task.add-details').click();
    await dialog().getByText('Attachment', { exact: true }).click();
    await page.getByText('Choose file', { exact: true }).click();
    const name = 'Screenshot 2026-12-18 115053.png';
    await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: png });
    // Uploaded: no upload state on the tile and nothing left in the outbox; a failed tile stops.
    const result = await page.waitForFunction(
      (label) => {
        const tile = [...document.querySelectorAll('[data-testid^="task.attachment-"]')].find((e) =>
          e.getAttribute('aria-label')?.startsWith(label),
        );
        const state = tile?.getAttribute('aria-label') ?? '';
        if (/Not uploaded/.test(state)) return 'failed';
        const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
        const waiting = Object.keys(outbox.state?.entries ?? {}).length;
        return tile && !/Uploading|Waiting to upload/.test(state) && !waiting && 'uploaded';
      },
      // Saved as a JPEG: smaller (KD-87).
      `Photo ${name.replace('.png', '.jpg')}`,
      { timeout: 90_000 },
    );
    assert.equal(await result.jsonValue(), 'uploaded');
    page.off('response', onResponse);
    assert.deepEqual(refused, [], 'Storage refused a request');
    await shot('attachment');
  });
  await step('notes: H2, Ctrl+Z, pasted formatting and a pasted image (KD-8, KD-11)', async () => {
    await id('task.description').click();
    const box = id('task.description-input');
    await box.press('Control+End');
    await box.press('Enter');
    await box.pressSequentially('Plan');
    await id('editor.heading').click();
    await id('editor.heading-level-2').click();
    assert.match(await box.inputValue(), /\n## Plan$/);
    // The browser's own undo takes back the bar's change, then the typing.
    await box.press('Control+z');
    assert.match(await box.inputValue(), /\nPlan$/);
    await box.press('Control+z');
    assert.doesNotMatch(await box.inputValue(), /Plan/);
    // A synthetic paste event with what a browser puts on the clipboard.
    const paste = (data) =>
      box.evaluate((el, { html, png }) => {
        const dt = new DataTransfer();
        if (html) {
          dt.setData('text/html', html);
          dt.setData('text/plain', 'plain');
        }
        if (png) {
          const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
          dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
        }
        el.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
        );
      }, data);
    await paste({ html: '<h3>Shop</h3><ul><li><b>Milk</b> and <i>eggs</i></li></ul>' });
    assert.match(await box.inputValue(), /\n### Shop\n- \*\*Milk\*\* and _eggs_$/);
    const before = await box.inputValue();
    const png = readFileSync(path.join(mobileRoot, 'assets/images/icon.png')).toString('base64');
    await paste({ png });
    // KD-87: the photo preview first; closed, the notes go on where they were.
    await id('media-preview.screen').waitFor();
    await shot('notes-paste-preview');
    await page.keyboard.press('Escape');
    await page.getByTestId('media-preview.screen').waitFor({ state: 'detached' });
    const typing = () => box.evaluate((el) => document.activeElement === el);
    for (let k = 0; k < 20 && !(await typing()); k += 1) await page.waitForTimeout(50);
    assert.ok(await typing(), 'the notes lost the focus');
    assert.equal(await id('editor.paste-note').count(), 0);
    await paste({ png });
    await id('media-preview.add').click();
    await id('editor.paste-note').getByText('Added to Attachments').waitFor();
    assert.equal(await box.inputValue(), before);
    await shot('notes-paste');
    // Ctrl+Enter is Done; the notes show the heading and the list.
    await box.press('Control+Enter');
    await id('task.description').getByRole('heading', { name: 'Shop' }).waitFor();
    await id('task.attachments-header').getByText('Attachments · 2').waitFor();
    // KD-28 (owner, 2026-12-19): sections added from Add details open under it; the notes are the
    // last block, right above Comments / History.
    const y = async (testId) => (await id(testId).boundingBox()).y;
    const order = ['task.add-details', 'task.attachments-header', 'task.description'];
    const ys = await Promise.all([...order, 'task.activity-comments'].map(y));
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i - 1] < ys[i], `order at ${i}: ${ys}`);
  });
  await step('a photo keeps one size while it loads; the next one is ready (KD-55)', async () => {
    const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
    // A slow connection: the full files arrive well after their thumbnails.
    const slow = /firebasestorage.*%2Ffile\?/;
    const downloads = [];
    let finished = 0;
    const onFinished = (r) => {
      if (slow.test(r.url()) && r.url().includes('alt=media')) finished += 1;
    };
    page.on('requestfinished', onFinished);
    await page.route(slow, async (route) => {
      if (route.request().url().includes('alt=media')) downloads.push(route.request().url());
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    // The picture as painted, not its element: object-fit decides how large it looks.
    const record = () =>
      page.evaluate(() => {
        const seen = (window.__seen = []);
        const frame = () => {
          if (window.__seen !== seen) return;
          const img = [...document.querySelectorAll('[data-testid="viewer.screen"] img')]
            .filter((e) => e.complete && e.naturalWidth)
            .at(-1);
          if (img) {
            const box = img.getBoundingClientRect();
            const [w, h] = [img.naturalWidth, img.naturalHeight];
            const fit = getComputedStyle(img).objectFit;
            const contain = Math.min(box.width / w, box.height / h);
            const scale = fit === 'scale-down' ? Math.min(1, contain) : contain;
            const size = fit === 'fill' ? [box.width, box.height] : [w * scale, h * scale];
            seen.push({ natural: w, width: Math.round(size[0]), height: Math.round(size[1]) });
          }
          requestAnimationFrame(frame);
        };
        frame();
      });
    /** The pictures seen and the sizes they had on screen; `except` leaves out the photo before. */
    const seen = (except = 0) =>
      page.evaluate((skip) => {
        const own = window.__seen.filter((s) => s.natural !== skip);
        const unique = (list) => [...new Set(list)];
        return {
          naturals: unique(own.map((s) => s.natural)),
          sizes: unique(own.map((s) => `${s.width}x${s.height}`)),
        };
      }, except);
    const loaded = (width) =>
      page.waitForFunction((w) => window.__seen.some((s) => s.natural === w), width);
    // The image pasted into the notes is uploaded too.
    await page.waitForFunction(() => {
      const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
      return !Object.keys(outbox.state?.entries ?? {}).length;
    });
    try {
      // Wide first: a 512 px thumbnail shows its own size only where the photo is larger than that.
      for (const size of ['wide', 'narrow']) {
        await page.setViewportSize(VIEWPORTS[size]);
        await page.reload();
        await tiles.nth(1).locator('img').waitFor();
        downloads.length = 0;
        finished = 0;
        await record();
        await tiles.first().click();
        await loaded(1600);
        await page.waitForTimeout(200);
        const first = await seen();
        assert.deepEqual(first.naturals, [512, 1600], 'thumbnail first, then the full file');
        assert.equal(first.sizes.length, 1, `${size}: photo resized: ${first.sizes.join(' > ')}`);
        // The next photo is fetched ahead: paging to it downloads nothing.
        for (let k = 0; k < 100 && finished < 2; k += 1) await page.waitForTimeout(100);
        assert.equal(finished, 2, 'the next photo was not fetched ahead');
        await record();
        await page.keyboard.press('ArrowRight');
        await id('viewer.counter').getByText('2 of 2').waitFor();
        await page.waitForTimeout(300);
        const second = await seen(1600);
        assert.equal(second.naturals.at(-1), 1024, 'the next photo was not ready');
        assert.equal(second.sizes.length, 1, `${size}: next photo: ${second.sizes.join(' > ')}`);
        assert.equal(downloads.length, 2, 'paging downloaded the photo again');
        await id('viewer.close').click();
        await page.getByTestId('viewer.screen').waitFor({ state: 'detached' });
      }
    } finally {
      await page.unroute(slow);
      page.off('requestfinished', onFinished);
      await page.setViewportSize(VIEWPORTS.wide);
    }
  });
  // KD-87: what the steps about photos share.
  const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
  const photo = readFileSync(path.join(mobileRoot, 'maestro/fixtures/located-photo.jpg'));
  const jpg = (name) => ({ name, mimeType: 'image/jpeg', buffer: photo });
  const choose = async (button, label, files) => {
    const chooser = page.waitForEvent('filechooser');
    if (button) await id(button).click();
    if (label) await text(label).click();
    await (await chooser).setFiles(files);
  };
  const uploaded = (n) =>
    page.waitForFunction(
      (expected) => {
        const all = document.querySelectorAll(
          '[data-testid^="task.attachment-"]:not([data-testid$="-add"])',
        );
        const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
        return all.length === expected && !Object.keys(outbox.state?.entries ?? {}).length;
      },
      n,
      { timeout: 90_000 },
    );
  // On the web the label is on the <img> inside; the small picture before it has it too.
  const label = (value) => id('media-preview.photo').getByAltText(value, { exact: true }).last();
  const gone = () => page.getByTestId('media-preview.screen').waitFor({ state: 'detached' });

  // The file on the server, not this browser's own copy of it.
  const stored = async (n) => {
    await tiles.nth(n).click();
    await id('viewer.photo').waitFor();
    const file = await page.waitForFunction(() => {
      const img = [...document.querySelectorAll('[data-testid="viewer.screen"] img')]
        .filter((e) => e.complete && e.naturalWidth > 512 && e.src.startsWith('http'))
        .at(-1);
      return img && { src: img.src, width: img.naturalWidth, height: img.naturalHeight };
    });
    const { src, width, height } = await file.jsonValue();
    const answer = await context.request.get(src);
    assert.ok(answer.ok(), `the file on the server: HTTP ${answer.status()}`);
    const bytes = await answer.body();
    const corners = await page.evaluate(async (list) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(list)]));
      const c = Object.assign(document.createElement('canvas'), {
        width: bitmap.width,
        height: bitmap.height,
      });
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      const at = (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
      const [r, b] = [c.width - 20, c.height - 20];
      return [at(20, 20), at(r, 20), at(20, b), at(r, b)];
    }, Array.from(bytes));
    // The bar with Close has faded by now.
    await page.keyboard.press('Escape');
    await page.getByTestId('viewer.screen').waitFor({ state: 'detached' });
    return { bytes, width, height, corners };
  };
  await step('photos open in the preview first: crop, undo, remove, then add (KD-87)', async () => {
    // On a task of its own: the grid shows six files, and the next step counts them.
    await page.goBack();
    await card('Gamma').click();
    await id('task.screen').waitFor();
    assert.ok(photo.includes('Exif') && photo.includes('Greenwich'), 'the fixture has a place');
    // Closed without an edit: no question, nothing added.
    const first = async () => {
      await id('task.add-details').click();
      await dialog().getByText('Attachment', { exact: true }).click();
    };
    await first();
    await choose(null, 'Choose photos', [jpg('one.jpg')]);
    await id('media-preview.screen').waitFor();
    await page.keyboard.press('Escape');
    await gone();
    assert.equal(await tiles.count(), 0);

    if (await id('task.attachment-add').count())
      await choose('task.attachment-add', 'Choose photos', [jpg('one.jpg'), jpg('two.jpg')]);
    else {
      await first();
      await choose(null, 'Choose photos', [jpg('one.jpg'), jpg('two.jpg')]);
    }
    await label('Photo 1 of 2').waitFor();
    await choose('media-preview.more', null, [jpg('three.jpg')]);
    await label('Photo 3 of 3').waitFor();
    await id('media-preview.add').getByText('Add 3').waitFor();
    // The arrow keys page; Delete leaves the last one out.
    await page.keyboard.press('ArrowLeft');
    await label('Photo 2 of 3').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Delete');
    await label('Photo 2 of 2').waitFor();

    // Crop: buttons, then the mouse on a corner, then a quarter turn.
    await id('media-preview.crop').click();
    await id('crop-editor.screen').waitFor();
    for (let k = 0; k < 5; k += 1) await id('crop-editor.more-left').click();
    await id('crop-editor.side-left').getByText('Left 25%').waitFor();
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      for (const size of ['zoomed', 'narrow', 'wide']) {
        await page.setViewportSize(VIEWPORTS[size]);
        await page.waitForTimeout(400);
        await shot(`crop-${size}-${colorScheme}`);
      }
    }
    const stage = await id('crop-editor.frame').boundingBox();
    // The photo is 3:4 with 24 px around it: its bottom right corner is the frame's.
    const high = stage.height - 48;
    const corner = {
      x: stage.x + stage.width / 2 + (high * 0.75) / 2,
      y: stage.y + stage.height - 24,
    };
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x, corner.y - high / 4, { steps: 8 });
    await page.mouse.move(corner.x, corner.y - high / 2, { steps: 8 });
    await page.mouse.up();
    const bottom = await id('crop-editor.side-bottom').innerText();
    assert.match(bottom, /^Bottom (49|50|51)%$/, 'the corner follows the mouse');
    await page.keyboard.press('Control+z');
    await id('crop-editor.side-bottom').getByText('Bottom 0%').waitFor();
    await id('crop-editor.rotate').click();
    await id('crop-editor.side-top').getByText('Top 25%').waitFor();
    await id('crop-editor.done').click();
    await label('Photo 2 of 2, edited').waitFor();
    await page.keyboard.press('Control+z');
    await label('Photo 2 of 2').waitFor();
    await page.keyboard.press('Control+y');
    await label('Photo 2 of 2, edited').waitFor();
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      for (const size of ['zoomed', 'narrow', 'wide']) {
        await page.setViewportSize(VIEWPORTS[size]);
        await page.waitForTimeout(400);
        await shot(`preview-${size}-${colorScheme}`);
      }
    }

    // Close asks because of the edit, and again after the browser's Back; "Keep editing" stays.
    for (const leave of [() => page.keyboard.press('Escape'), () => page.goBack()]) {
      await leave();
      await text('Discard changes?').waitFor();
      await text('Keep editing').click();
      await label('Photo 2 of 2, edited').waitFor();
    }
    await id('media-preview.add').click();
    await gone();
    await uploaded(2);

    // What was uploaded: no hidden data, upright, and really cropped and turned.
    const NAMES = {
      '200,40,30': 'red',
      '30,140,60': 'green',
      '20,90,200': 'blue',
      '240,190,40': 'yellow',
    };
    const names = (corners) =>
      corners.map((c) => {
        const near = Object.keys(NAMES).find((k) =>
          k.split(',').every((v, i) => Math.abs(Number(v) - c[i]) < 25),
        );
        return near ? NAMES[near] : c.join(',');
      });
    const plain = await stored(0);
    assert.deepEqual([plain.width, plain.height], [1200, 1600]);
    assert.deepEqual(names(plain.corners), ['red', 'green', 'blue', 'yellow'], 'upright');
    const edited = await stored(1);
    // 25% off the left of 1800 x 2400, then a quarter turn: 2400 x 1350, made 1600 long.
    assert.deepEqual([edited.width, edited.height], [1600, 900]);
    assert.deepEqual(names(edited.corners), ['blue', 'red', 'yellow', 'green'], 'turned');
    for (const { bytes } of [plain, edited])
      for (const word of ['Exif', 'Example', 'Greenwich'])
        assert.ok(!bytes.includes(word), `${word} was uploaded`);

    // "Choose file" for a photo nobody knows the type of: the same rules, without the preview.
    await choose('task.attachment-add', 'Choose file', [
      { name: 'download', mimeType: 'application/octet-stream', buffer: photo },
    ]);
    await uploaded(3);
    const unknown = await stored(2);
    assert.deepEqual([unknown.width, unknown.height], [1200, 1600]);
    assert.ok(!unknown.bytes.includes('Exif'), 'the place was uploaded');

    // On a comment: into the strip, and gone with it.
    await id('task.activity-comments').click();
    await choose('composer.attach', 'Choose photos', [jpg('one.jpg')]);
    await id('media-preview.add').click();
    await id('composer.attachment-0').waitFor();
    await id('composer.attachment-remove-0').click();
    await page.getByTestId('composer.attachment-0').waitFor({ state: 'detached' });

    // Back where the other steps are.
    await page.goBack();
    await card('Beta renamed').click();
    await id('task.attachments-header').waitFor();
  });
  await step(
    'marks on a photo: draw, arrow, box, text, hide, by mouse and by keys (KD-87)',
    async () => {
      await page.goBack();
      // On a task without files: the grid of a task shows six.
      await card('Alpha').click();
      await id('task.screen').waitFor();
      const before = await tiles.count();
      await id('task.add-details').click();
      await dialog().getByText('Attachment', { exact: true }).click();
      await choose(null, 'Choose photos', [jpg('marks.jpg'), jpg('turned.jpg')]);
      await label('Photo 1 of 2').waitFor();
      const tool = (name) => id(`media-preview.tool-${name}`).click();
      const mark = (n) => page.getByTestId(`mark-bar.mark-${n}`);
      const marked = (n, name) =>
        page
          .locator(`[data-testid="mark-bar.mark-${n}"][aria-label=${JSON.stringify(name)}]`)
          .waitFor();
      // Parts of the upright 3:4 photo, which has 24 px around it while a tool is on.
      const at = async (x, y) => {
        await page.waitForTimeout(150);
        const box = await id('media-preview.stage').boundingBox();
        const width = Math.min(box.width - 48, (box.height - 48) * 0.75);
        const height = width / 0.75;
        return [
          box.x + (box.width - width) / 2 + x * width,
          box.y + (box.height - height) / 2 + y * height,
        ];
      };
      const drag = async (from, to) => {
        const [a, b] = [await at(...from), await at(...to)];
        await page.mouse.move(...a);
        await page.mouse.down();
        await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 6 });
        await page.mouse.move(...b, { steps: 6 });
        await page.mouse.up();
      };
      const shots = async (name) => {
        for (const colorScheme of ['dark', 'light']) {
          await page.emulateMedia({ colorScheme });
          for (const size of ['zoomed', 'narrow', 'wide']) {
            await page.setViewportSize(VIEWPORTS[size]);
            await page.waitForTimeout(400);
            await shot(`${name}-${size}-${colorScheme}`);
          }
        }
      };

      // The photo is grey-blue, with red and green in the top corners, blue and yellow in the bottom
      // ones (each a third by a quarter) and a white label with words in the middle.
      await tool('draw');
      await id('mark-bar.ink-blue').click();
      await drag([0.1, 0.15], [0.4, 0.15]);
      await marked(0, 'Drawing, 1 of 1');
      await shots('marks-draw');
      await tool('arrow');
      await id('mark-bar.ink-white').click();
      await drag([0.6, 0.4], [0.9, 0.1]);
      await marked(1, 'Arrow, 2 of 2');
      await shots('marks-arrow');
      await tool('box');
      await id('mark-bar.ink-black').click();
      await drag([0.1, 0.6], [0.4, 0.9]);
      await marked(2, 'Box, 3 of 3');
      await shots('marks-box');
      await tool('text');
      await id('mark-text.input').fill('Torn here');
      await shots('marks-text-editor');
      await id('mark-text.done').click();
      await marked(3, 'Text "Torn here", 4 of 4');
      await id('mark-bar.ink-red').click();
      await drag([0.5, 0.5], [0.75, 0.7]);
      await tool('hide');
      await drag([0.55, 0.85], [0.95, 0.95]);
      await marked(4, 'Block, 5 of 5');
      await shots('marks-hide');
      await shot('marks-all');
      // One press of Undo for each, and back.
      for (let k = 0; k < 2; k += 1) await page.keyboard.press('Control+z');
      await page.getByTestId('mark-bar.mark-4').waitFor({ state: 'detached' });
      for (let k = 0; k < 2; k += 1) await page.keyboard.press('Control+y');
      await marked(4, 'Block, 5 of 5');
      // A tap chooses a mark; Esc leaves it, then the tool, and doesn't ask yet.
      await page.mouse.click(...(await at(0.25, 0.15)));
      await id('mark-bar.delete').waitFor();
      for (let k = 0; k < 2; k += 1) await page.keyboard.press('Escape');
      await page.getByTestId('mark-bar.delete').waitFor({ state: 'detached' });
      assert.equal(await text('Discard changes?').count(), 0);

      // The second photo with the keyboard only: a block over the words, then crop a quarter off
      // the left and turn, then an arrow on the turned photo.
      const press = async (testId, key = 'Enter') => {
        await id(testId).focus();
        await page.keyboard.press(key);
      };
      await press('media-preview.item-1');
      await label('Photo 2 of 2').waitFor();
      await press('media-preview.tool-hide');
      await press('mark-bar.add');
      await marked(0, 'Block, 1 of 1');
      await id('media-preview.crop').click();
      for (let k = 0; k < 5; k += 1) await id('crop-editor.more-left').click();
      await id('crop-editor.rotate').click();
      await shot('marks-crop');
      await id('crop-editor.done').click();
      await label('Photo 2 of 2, edited').waitFor();
      await press('media-preview.tool-arrow');
      await press('mark-bar.add');
      await marked(1, 'Arrow, 2 of 2');
      for (let k = 0; k < 5; k += 1) await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+y');
      await shot('marks-turned');
      // Choose the block with Enter, change it, and take that back again.
      await mark(0).focus();
      await page.keyboard.press('Enter');
      await id('mark-bar.size-wider').waitFor();
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Delete');
      await page.getByTestId('mark-bar.mark-1').waitFor({ state: 'detached' });
      for (let k = 0; k < 2; k += 1) await page.keyboard.press('Control+z');
      await marked(0, 'Block, 1 of 2');
      await id('media-preview.add').click();
      await gone();
      await uploaded(before + 2);

      /** Of a file: the colour at points (parts of it), and the lightest value inside a rectangle. */
      const look = (bytes, points, [x, y, w, h], inset) =>
        page.evaluate(
          async ([list, spots, rect, edge]) => {
            const bitmap = await createImageBitmap(new Blob([new Uint8Array(list)]));
            const { width, height } = bitmap;
            const c = Object.assign(document.createElement('canvas'), { width, height });
            const g = c.getContext('2d');
            g.drawImage(bitmap, 0, 0);
            const left = Math.ceil(rect[0] * width) + edge;
            const top = Math.ceil(rect[1] * height) + edge;
            const right = Math.floor((rect[0] + rect[2]) * width) - edge;
            const bottom = Math.floor((rect[1] + rect[3]) * height) - edge;
            const { data } = g.getImageData(left, top, right - left, bottom - top);
            let lightest = 0;
            for (let k = 0; k < data.length; k += 1)
              if (k % 4 !== 3) lightest = Math.max(lightest, data[k]);
            return {
              size: [width, height],
              pixels: data.length / 4,
              lightest,
              colors: spots.map(([px, py]) => [
                ...g.getImageData(Math.round(px * width), Math.round(py * height), 1, 1).data,
              ]),
            };
          },
          [Array.from(bytes), points, [x, y, w, h], inset],
        );
      const same = (color, hex, what) => {
        const wanted = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
        assert.ok(
          wanted.every((v, k) => Math.abs(v - color[k]) < 30),
          `${what}: ${color.slice(0, 3)}, not ${wanted}`,
        );
      };
      // The thumbnails on the server: after a reload the page has no copies of its own.
      await page.reload();
      await id('task.attachments-header').waitFor();
      const thumb = async (n) => {
        const src = await tiles
          .nth(n)
          .locator('img[src^="http"]')
          .first()
          .getAttribute('src', { timeout: 60_000 });
        return (await context.request.get(src)).body();
      };
      const POINTS = [
        [0.25, 0.15],
        [0.75, 0.25],
        [0.1, 0.75],
        [0.25, 0.85],
        [0.05, 0.05],
      ];
      const HIDDEN = [0.55, 0.85, 0.4, 0.1];
      // JPEG keeps colour in squares of 16 pixels, so the edge of the block shines that far into it.
      // What was under it can't: the picture was made without it.
      const file = await look((await stored(before)).bytes, POINTS, HIDDEN, 16);
      assert.deepEqual(file.size, [1200, 1600]);
      const little = await look(await thumb(before), POINTS, HIDDEN, 16);
      console.log(
        `     under Hide: lightest ${file.lightest} of ${file.pixels} px, thumbnail ${little.lightest} of ${little.pixels} px`,
      );
      for (const [name, got] of Object.entries({ file, little })) {
        same(got.colors[0], '#0062c4', `${name}: the drawn line`);
        same(got.colors[1], '#ffffff', `${name}: the arrow`);
        // One or two pixels wide in the thumbnail, mixed with its edge.
        if (name === 'file') same(got.colors[2], '#000000', `${name}: the box`);
        same(got.colors[3], '#145ac8', `${name}: inside the box`);
        same(got.colors[4], '#c8281e', `${name}: beside the marks`);
        assert.ok(got.lightest <= 6, `${name}: ${got.lightest} under the block`);
      }
      // The words: the edge of the letters is white, and nothing else there is.
      const letters = await look((await stored(before)).bytes, [], [0.6, 0.65, 0.3, 0.1], 0);
      assert.ok(letters.lightest > 240, 'the edge of the letters is white');

      // Turned: the block is on the label, and nothing of its words is left under it.
      const MET = [0.455, 0.0667, 0.09, 0.5333];
      // The arrow: five steps of 3% to the right, and as the second mark 5% of the height lower.
      const turned = await look((await stored(before + 1)).bytes, [[0.678, 0.55]], MET, 16);
      assert.deepEqual(turned.size, [1600, 900]);
      assert.ok(turned.lightest <= 6, `turned: ${turned.lightest} under the block`);
      same(turned.colors[0], '#e0281a', 'the arrow put on the turned photo');
      const small = await look(await thumb(before + 1), [], MET, 16);
      console.log(
        `     turned: lightest ${turned.lightest} of ${turned.pixels} px, thumbnail ${small.lightest} of ${small.pixels} px`,
      );
      assert.ok(small.lightest <= 6, `turned thumbnail: ${small.lightest} under the block`);
      await shot('marks-in-task');
      writeFileSync(path.join(out, 'marks-file.jpg'), (await stored(before)).bytes);
      writeFileSync(path.join(out, 'marks-file-turned.jpg'), (await stored(before + 1)).bytes);
      writeFileSync(path.join(out, 'marks-thumb.jpg'), await thumb(before));

      await page.goBack();
      await card('Beta renamed').click();
      await id('task.attachments-header').waitFor();
    },
  );
  await step('files pasted and dragged in: photos open the preview (KD-87)', async () => {
    const TILES =
      '[data-testid^="task.attachment-"]:not([data-testid$="-add"], [data-testid$="-error"])';
    const tiles = page.locator(TILES);
    const photo = path.join(mobileRoot, 'maestro/fixtures/located-photo.jpg');
    const doc = path.join(out, 'plan.pdf');
    const clip = path.join(out, 'clip.mp4');
    writeFileSync(doc, samplePdf());
    writeFileSync(clip, 'not really a video');
    const jpg = {
      name: 'image.jpg',
      type: 'image/jpeg',
      base64: readFileSync(photo).toString('base64'),
    };
    const preview = page.getByTestId('media-preview.screen');
    const gone = () => preview.waitFor({ state: 'detached' });
    const count = (n) =>
      page.waitForFunction(
        ([selector, expected]) => document.querySelectorAll(selector).length === expected,
        [TILES, n],
      );
    await page.goBack();
    await card('Gamma').click();
    await id('task.attachments-header').waitFor();
    const before = await tiles.count();

    // Pasted with the focus nowhere, and in the title: the preview; Escape adds nothing.
    const body = page.locator('body');
    const title = async () => {
      await id('task.title').click();
      return id('task.title-input');
    };
    for (const open of [() => body, title]) {
      const place = await open();
      assert.ok(await pasteInto(place, { files: [jpg] }), 'the picture was not taken');
      await preview.waitFor();
      await page.keyboard.press('Escape');
      await gone();
    }
    assert.equal(await tiles.count(), before);
    // Text, also with a picture of it, is the browser's own paste.
    await id('task.activity-comments').click();
    for (const open of [() => body, () => id('composer.field'), title]) {
      const place = await open();
      assert.equal(await pasteInto(place, { text: 'Milk' }), false);
      assert.equal(await pasteInto(place, { text: 'A\tB', files: [jpg] }), false);
    }
    assert.equal(await preview.count(), 0);

    if (!process.env.KV_BROWSER) {
      const url = page.url();
      const task = id('task.attachments-drop');
      const comment = id('composer.attach-drop');
      const field = id('composer.field');
      const notes = id('task.description');
      // Let go beside the task: the browser would open the file instead of the app.
      let drag = await dragFiles(page, [photo]);
      await drag.over(id('task.more'));
      await task.getByText('Drop to add to the task').waitFor();
      await comment.getByText('Drop to add to the comment').waitFor();
      await drag.drop();
      await page.waitForTimeout(500);
      assert.equal(page.url(), url);
      await task.waitFor({ state: 'detached' });
      assert.equal(await preview.count(), 0);

      // What it looks like, over the task and over the comment.
      drag = await dragFiles(page, [photo]);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        for (const size of ['zoomed', 'narrow', 'wide']) {
          await page.setViewportSize(VIEWPORTS[size]);
          for (const [name, place] of [
            ['task', id('task.screen')],
            ['comment', field],
          ]) {
            await drag.over(place);
            await page.waitForTimeout(400);
            await shot(`drop-${name}-${size}-${colorScheme}`);
          }
        }
      }
      await drag.cancel();
      await task.waitFor({ state: 'detached' });

      // A photo, a document and a video: the document is there before "Add", the video is refused.
      await notes.scrollIntoViewIfNeeded();
      drag = await dragFiles(page, [photo, doc, clip]);
      await drag.over(id('task.screen'));
      await drag.drop();
      await preview.waitFor();
      await count(before + 1);
      await id('media-preview.add').getByText('Add', { exact: true }).click();
      await gone();
      await count(before + 2);
      await id('task.attachment-error').getByText("Videos can't be attached.").waitFor();
      await shot('drop-added');

      // On the comment: at most four, with the line for it.
      drag = await dragFiles(page, [doc, doc, doc, photo, photo]);
      await drag.over(field);
      await drag.drop();
      await id('composer.attachment-2').waitFor();
      await id('composer.attachment-0').getByText('plan.pdf').waitFor();
      await id('media-preview.add').getByText('Add', { exact: true }).click();
      await id('composer.attachment-3').waitFor();
      await text('Up to 4 files per comment.').waitFor();
      await shot('drop-comment');
      for (let k = 3; k >= 0; k -= 1) await id(`composer.attachment-remove-${k}`).click();
      await page.getByTestId('composer.attachment-0').waitFor({ state: 'detached' });
      assert.equal(await tiles.count(), before + 2);

      // An archived task takes nothing.
      await id('task.more').click();
      await id('task.menu-archive').click();
      await page.getByTestId('task-menu.archive-confirm').click();
      await id('project.screen').waitFor();
      await page.goto(url);
      await id('task.archived-banner').waitFor();
      drag = await dragFiles(page, [doc]);
      await drag.over(id('task.screen'));
      await page.waitForTimeout(300);
      assert.equal(await task.count(), 0, 'an archived task offers to take files');
      await drag.drop();
      await pasteInto(body, { files: [jpg] });
      await page.waitForTimeout(500);
      assert.equal(await preview.count(), 0);
      await id('task.unarchive').click();
      await id('task.archived-banner').waitFor({ state: 'detached' });
      assert.equal(await tiles.count(), before + 2);
    }

    // Pasted into a comment: the strip, and on with typing.
    await id('task.activity-comments').click();
    await id('composer.field').click();
    assert.ok(await pasteInto(id('composer.field'), { files: [jpg] }));
    await id('media-preview.add').click();
    await id('composer.attachment-0').waitFor();
    await page.keyboard.type('See photo');
    assert.equal(await id('composer.field').inputValue(), 'See photo');
    await id('composer.field').fill('');
    await id('composer.attachment-remove-0').click();

    // The dropped photo on the server has no place in it.
    if (!process.env.KV_BROWSER) {
      await page.waitForFunction(() => {
        const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
        return !Object.keys(outbox.state?.entries ?? {}).length;
      });
      await tiles.last().click();
      const src = await page.waitForFunction(
        () =>
          [...document.querySelectorAll('[data-testid="viewer.screen"] img')].find(
            (e) => e.complete && e.naturalWidth > 512 && e.src.startsWith('http'),
          )?.src,
      );
      const answer = await context.request.get(await src.jsonValue());
      assert.ok(answer.ok(), `the file on the server: HTTP ${answer.status()}`);
      const bytes = await answer.body();
      for (const word of ['Exif', 'Greenwich'])
        assert.ok(!bytes.includes(word), `${word} was uploaded`);
      await page.keyboard.press('Escape');
      await page.getByTestId('viewer.screen').waitFor({ state: 'detached' });
    }

    await page.goBack();
    await card('Beta renamed').click();
    await id('task.attachments-header').waitFor();
  });
  // Chrome's fake microphone; Playwright's Firefox and WebKit have none.
  if (!process.env.KV_OLD_VOICE_RULES && !process.env.KV_BROWSER) {
    const rows = page.locator('[data-testid^="voice.row-"]').filter(visible);
    const voiceIn = (row, part) => row.locator(`[data-testid^="voice.${part}-"]`);
    const sent = () =>
      page.waitForFunction(
        () => {
          const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
          return !Object.keys(outbox.state?.entries ?? {}).length;
        },
        null,
        { timeout: 90_000 },
      );
    /** Presses play and waits until it has moved. */
    const play = async (row) => {
      await voiceIn(row, 'play').click();
      await row.getByText(/^0:0[1-9] of/).waitFor();
    };
    const inAllSizes = async (name) => {
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        for (const size of ['zoomed', 'narrow', 'wide']) {
          await page.setViewportSize(VIEWPORTS[size]);
          await page.waitForTimeout(400);
          await shot(`${name}-${size}-${colorScheme}`);
        }
      }
    };

    await step(
      'record a voice note: ask, pause, leave the page, hear it, add (KD-87)',
      async () => {
        // On a task of its own: the steps around this one count what is on theirs.
        await page.goBack();
        await id('project.screen').waitFor();
        await newTask('Voice');
        await card('Voice').click();
        await id('task.screen').waitFor();
        let explained = false;
        // The clipboard given further up refuses everything that is not in the list.
        await context.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone']);
        await firstUse(page);
        await id('task.add-details').click();
        await dialog().getByText('Attachment', { exact: true }).click();
        await id('task.attachment-add-voice').click();
        await startRecording(page, {
          onAsk: async () => {
            explained = true;
            await text(
              'Karyavali uses the microphone only while you record a voice note.',
            ).waitFor();
            await shot('voice-ask');
          },
        });
        assert.ok(explained, 'the first use says what the microphone is for');
        await id('voice.title').getByText('Recording').waitFor();
        await recordFor(page, 2);
        await inAllSizes('voice-recording');

        // Paused: the time stands still.
        await pressVoice(page, 'pause');
        await id('voice.title').getByText('Paused').waitFor();
        const stood = await recorded(page);
        await page.waitForTimeout(1500);
        assert.equal(await recorded(page), stood);
        await pressVoice(page, 'resume');
        await recordFor(page, stood + 1);

        // The page is left: paused by itself, kept, and it does not go on by itself.
        await leaveAndComeBack(page);
        await text('Paused because you left the app or had a call. Nothing is lost.').waitFor();
        await shot('voice-interrupted');
        await pressVoice(page, 'resume');

        // Escape and Back ask first; "Keep" keeps it, paused.
        await page.keyboard.press('Escape');
        await text('Delete this recording?').waitFor();
        await page.getByRole('button', { name: 'Keep', exact: true }).click();
        await page.goBack();
        await text('Delete this recording?').waitFor();
        await page.getByRole('button', { name: 'Keep', exact: true }).click();
        await id('voice.title').getByText('Paused').waitFor();
        const length = await recorded(page);
        await pressVoice(page, 'stop');
        await text('Only you can hear it until you add it.').waitFor();
        assert.equal(await rows.count(), 0, 'nothing is added before "Add"');
        await play(id('voice.sheet'));
        await inAllSizes('voice-ready');
        await pressVoice(page, 'add');
        await page.getByTestId('voice.sheet').waitFor({ state: 'detached' });
        await rows.first().getByText('Your voice note').waitFor();
        await sent();

        // What is on the server, not this browser's copy.
        const asked = page.waitForRequest(
          (r) => /firebasestorage/.test(r.url()) && r.resourceType() === 'media',
        );
        await play(rows.first());
        const answer = await context.request.get((await asked).url());
        const file = await inspectVoice(await answer.body());
        console.log(
          `     the file: ${JSON.stringify(file)}, ${(await answer.body()).length} bytes`,
        );
        assert.equal(answer.headers()['content-type'], 'audio/mp4');
        assert.equal(file.channels, 1);
        assert.ok(Math.abs(file.duration - length) < 1.6, `${file.duration} s, shown ${length}`);
        assert.ok(file.indexFirst && !file.inPieces, 'an ordinary MP4');
      },
    );

    await step('play a voice note with the keyboard; one plays at a time (KD-87)', async () => {
      const first = rows.first();
      const button = voiceIn(first, 'play');
      if (/^Pause/.test(await button.getAttribute('aria-label'))) await button.click();
      const bar = voiceIn(first, 'position');
      await bar.focus();
      await page.keyboard.press('Home');
      await first.getByText(/^0:00 of/).waitFor();
      await page.keyboard.press('Space');
      await page.waitForFunction(
        (e) => /^Pause/.test(e.getAttribute('aria-label')),
        await button.elementHandle(),
      );
      await page.keyboard.press('Space');
      await page.waitForFunction(
        (e) => /^Play/.test(e.getAttribute('aria-label')),
        await button.elementHandle(),
      );

      // A comment that is only a voice note.
      await id('task.activity-comments').click();
      await id('composer.record').click();
      await startRecording(page);
      await recordFor(page, 3);
      await pressVoice(page, 'stop');
      await pressVoice(page, 'add');
      await id('composer.attachment-0')
        .getByText(/^Voice note · 0:0\d$/)
        .waitFor();
      await shot('voice-composer');
      await id('composer.send').click();
      const inComment = page.locator('[data-testid^="voice.comment-"]').filter(visible);
      await inComment.first().waitFor();
      await sent();
      assert.equal(await rows.count(), 2);
      await play(first);
      await play(inComment.first());
      assert.match(await button.getAttribute('aria-label'), /^Play/);
      await shot('voice-in-comment');
    });

    await step(
      'a voice note without a connection, its menu, and a refused microphone (KD-87)',
      async () => {
        await context.setOffline(true);
        try {
          await id('task.attachment-add').click();
          await id('task.attachment-add-voice').click();
          await startRecording(page);
          await recordFor(page, 2);
          await pressVoice(page, 'stop');
          await pressVoice(page, 'add');
          await rows.nth(2).getByText('Waiting to upload').waitFor();
          await play(rows.nth(2));
          await inAllSizes('voice-in-task');
        } finally {
          await context.setOffline(false);
        }
        await sent();
        await page.reload();
        await rows.nth(2).waitFor();
        await voiceIn(rows.nth(2), 'more').click();
        assert.equal(await dialog().getByText('Open', { exact: true }).count(), 0);
        await id('task.attachment-delete').click();
        await id('task.attachment-delete-confirm').click();
        await page.waitForFunction(
          () => document.querySelectorAll('[data-testid^="voice.row-"]').length === 2,
        );

        // Refused in the browser.
        await page.evaluate(() => {
          navigator.permissions.query = async () => ({ state: 'prompt' });
          navigator.mediaDevices.getUserMedia = async () => {
            throw new DOMException('denied', 'NotAllowedError');
          };
        });
        await id('task.attachment-add').click();
        await id('task.attachment-add-voice').click();
        await id('voice.allow').click();
        await id('voice.title').getByText('Microphone is off').waitFor();
        await shot('voice-refused');
        await id('voice.close').click();
        await page.getByTestId('voice.sheet').waitFor({ state: 'detached' });
        await page.reload();
        await id('task.screen').waitFor();

        await page.goto(projectUrl);
        await card('Beta renamed').click();
        await id('task.attachments-header').waitFor();
      },
    );
  }
  await step('a PDF opens in the viewer and leaves it the keyboard (KD-33)', async () => {
    const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
    const count = await tiles.count();
    const chooser = page.waitForEvent('filechooser');
    await id('task.attachment-add').click();
    await page.getByText('Choose file', { exact: true }).click();
    const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });
    await (
      await chooser
    ).setFiles([
      pdf('invoice.pdf', samplePdf()),
      { name: 'list.txt', mimeType: 'text/plain', buffer: Buffer.from('Milk') },
      // A web page that says it is a PDF.
      pdf('page.pdf', Buffer.from('<script>top.document.title = "broken in"</script>')),
    ]);
    await page.waitForFunction(
      (n) => {
        const all = document.querySelectorAll(
          '[data-testid^="task.attachment-"]:not([data-testid$="-add"])',
        );
        const outbox = JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}');
        return all.length === n && !Object.keys(outbox.state?.entries ?? {}).length;
      },
      count + 3,
      { timeout: 90_000 },
    );
    const total = count + 3;
    const at = async (n) => id('viewer.counter').getByText(`${n} of ${total}`).waitFor();
    const frame = id('viewer.pdf');
    const opened = async (settle = 300) => {
      await at(count + 1);
      await frame.waitFor();
      await page.getByRole('progressbar', { name: 'Opening' }).waitFor({ state: 'detached' });
      await page.waitForTimeout(settle);
    };
    const clickPdf = async () => {
      const box = await frame.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(150);
    };
    const closed = () => page.getByTestId('viewer.screen').waitFor({ state: 'detached' });
    const tile = page.getByRole('button', { name: /^invoice\.pdf/ }).filter(visible);
    try {
      for (const colorScheme of ['light', 'dark']) {
        for (const size of ['wide', 'narrow']) {
          await page.emulateMedia({ colorScheme });
          await page.setViewportSize(VIEWPORTS[size]);
          await tile.click();
          await opened(1000);
          assert.match(await frame.getAttribute('title'), /^invoice\.pdf, .*added by You on /);
          await shot(`viewer-pdf-${size}-${colorScheme}`);
          const { violations } = await new AxeBuilder({ page })
            .include('[data-testid="viewer.screen"]')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
            .analyze();
          // A longer target is inside the frame: the browser's own PDF page, not ours.
          const ours = violations.flatMap((v) =>
            v.nodes.filter((node) => node.target.length === 1).map((n) => `${v.id}: ${n.html}`),
          );
          assert.equal(ours.join(' | '), '');
          // Every key and button, before a click in the PDF and after one. Colours do not matter
          // to keys, so each size does this in one theme; the others get the short round below.
          const full = (size === 'wide') === (colorScheme === 'light');
          for (const click of full ? [false, true] : []) {
            const go = async (act, n) => {
              if (click) await clickPdf();
              await act();
              await at(n);
            };
            await go(() => page.keyboard.press('ArrowLeft'), count);
            await page.keyboard.press('ArrowRight');
            await opened();
            await go(() => page.keyboard.press('ArrowRight'), count + 2);
            await id('viewer.file').getByText('list.txt').waitFor();
            await page.keyboard.press('ArrowLeft');
            await opened();
            await go(() => id('viewer.next').click(), count + 2);
            await id('viewer.previous').click();
            await opened();
            await go(() => id('viewer.previous').click(), count);
            await id('viewer.next').click();
            await opened();
            if (click) await clickPdf();
            await page.keyboard.press('Escape');
            await closed();
            await tile.click();
            await opened();
          }
          await clickPdf();
          await page.keyboard.press('ArrowRight');
          await at(count + 2);
          await page.keyboard.press('ArrowLeft');
          await opened();
          await clickPdf();
          await id('viewer.close').click();
          await closed();
        }
      }
      // Tab goes into the PDF, stays there to scroll it, and leads out to the next button.
      await tile.click();
      await opened();
      const focused = () => page.evaluate(() => document.activeElement?.dataset.testid);
      await id('viewer.previous').focus();
      await page.keyboard.press('Tab');
      await page.waitForTimeout(700);
      assert.equal(await focused(), 'viewer.pdf');
      for (let k = 0; k < 8 && (await focused()) === 'viewer.pdf'; k += 1) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(100);
      }
      assert.equal(await focused(), 'viewer.next');
      // The menu opens above the PDF; its Open downloads the file.
      await id('viewer.more').click();
      await id('viewer.menu-open').waitFor();
      await page.waitForTimeout(500);
      await shot('viewer-pdf-menu');
      const download = page.waitForEvent('download');
      await id('viewer.menu-open').click();
      assert.equal((await download).suggestedFilename(), 'invoice.pdf');
      await id('viewer.close').click();
      await closed();
      // The disguised web page is never given to the browser: it keeps the card.
      const title = await page.title();
      await page
        .getByRole('button', { name: /^page\.pdf/ })
        .filter(visible)
        .click();
      await id('viewer.file').getByText('page.pdf').waitFor();
      assert.equal(await page.getByTestId('viewer.pdf').count(), 0);
      assert.equal(await page.title(), title);
      await shot('viewer-pdf-disguised');
      await id('viewer.close').click();
      await closed();
    } finally {
      await page.emulateMedia({ colorScheme: null });
      await page.setViewportSize(VIEWPORTS.wide);
    }
  });
  await step('reload keeps the page and the data', async () => {
    const url = page.url();
    await page.reload();
    await id('task.screen').waitFor();
    assert.equal(page.url(), url);
    await text('Beta renamed').waitFor();
  });
  await step(
    'make a copy of a task with a subtask and a field value; all still there after a reload (KD-65)',
    async () => {
      const original = page.url();
      await page.goto(`${projectUrl}/fields`);
      await id('fields.empty-add').click();
      await id('edit-field.name-input').fill('Cost');
      await id('edit-field.type-number').click();
      await id('edit-field.save').click();
      await id(/^fields\.row-/).waitFor();
      await page.goto(original);
      const cost = id(/^task\.field-row-/);
      await cost.click();
      await id(/^task\.field-input-/).fill('12');
      await page.keyboard.press('Enter');
      await cost.getByText('12', { exact: true }).waitFor();
      await id('task.add-details').click();
      await dialog().getByText('Subtask', { exact: true }).click();
      await id('task.add-subtask-input').fill('Step one');
      await page.keyboard.press('Enter');
      await text('Step one').waitFor();
      await id('task.more').click();
      await id('task.menu-copy').click();
      await id('copy.title-input').fill('Copied with steps');
      await id('copy.create').click();
      await id('copy.sheet').waitFor({ state: 'detached' });
      await page.waitForFunction((from) => location.href !== from, original);
      // The server used to refuse the save, and the copy went away again a moment later.
      await page.waitForTimeout(3000);
      await page.reload();
      await text('Copied with steps').waitFor();
      await text('Step one').waitFor();
      await cost.getByText('12', { exact: true }).waitFor();
      await shot('copy-with-subtask');
      await page.goto(original);
      await text('Beta renamed').waitFor();
    },
  );
  await step(
    'the relation to a deleted copy goes, and is back when it is restored (KD-85)',
    async () => {
      const original = page.url();
      const row = id(/^task\.relation-(?!hidden|remove|menu)/).filter({
        hasText: 'Copied with steps',
      });
      const nothing = async () => {
        await id('task.relations-header').waitFor({ state: 'hidden' });
        assert.equal(await page.getByTestId(/^task\.relation-hidden-/).count(), 0);
      };
      await row.click();
      await page.waitForFunction((from) => location.href !== from, original);
      await id('task.more').click();
      await id('task.menu-delete').click();
      await id('task.delete-confirm').click();
      await page.waitForTimeout(500);
      await page.goto(original);
      await text('Beta renamed').waitFor();
      await page.waitForTimeout(1500);
      await nothing();
      // The server has switched it off as well.
      await page.waitForTimeout(3000);
      await page.reload();
      await text('Beta renamed').waitFor();
      await page.waitForTimeout(1500);
      await nothing();
      // The project is on Board by now: the relation shows that the task is back.
      await restoreFrom('deleted', ['Copied with steps'], { inList: false });
      await page.goto(original);
      await row.waitFor();
      await shot('relation-restored');
    },
  );
  await step('make a copy waits until all subtasks are loaded (KD-65)', async () => {
    const original = page.url();
    await text('Step one').click();
    await page.waitForFunction((from) => location.href !== from, original);
    await id('task.add-details').click();
    await dialog().getByText('Subtask', { exact: true }).click();
    await id('task.add-subtask-input').fill('Deep step');
    await page.keyboard.press('Enter');
    await text('Deep step').waitFor();
    await page.waitForTimeout(2000);
    // A new browser, so nothing is stored in it, where task lists get no answer: the task page
    // shows "Step one" (its own query), but nobody has said that there is a "Deep step".
    const other = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
    other.setDefaultTimeout(15_000);
    try {
      const lists = await holdTaskLists(other);
      const slow = await signIn(other, server.url, 1);
      const on = (testId) => slow.getByTestId(testId).filter(visible);
      const openCopy = async () => {
        await slow.goto(original);
        await slow.getByText('Step one', { exact: true }).filter(visible).waitFor();
        await on('task.more').click();
        await on('task.menu-copy').click();
        await on('copy.create').waitFor();
      };
      await openCopy();
      assert.ok(await on('copy.create').isDisabled(), 'Copy is on before the tasks are loaded');
      await on('copy.loading-subtasks').waitFor();
      await slow.waitForTimeout(400);
      await slow.screenshot({ path: path.join(out, 'copy-loading.png') });
      // It does not wait forever, and then says that some may be missing.
      await on('copy.subtasks-note').waitFor();
      assert.ok(await on('copy.create').isEnabled(), 'Copy stays off without an answer');
      await slow.screenshot({ path: path.join(out, 'copy-incomplete.png') });

      await lists.release();
      await openCopy();
      await on('copy.include-subtasks').getByText('Subtasks (2)').waitFor();
      assert.equal(await on('copy.subtasks-note').count(), 0);
      await on('copy.create').click();
      await on('copy.sheet').waitFor({ state: 'detached' });
      await slow.waitForFunction((from) => location.href !== from, original);
      await slow.getByText('Step one', { exact: true }).filter(visible).click();
      await slow.getByText('Deep step', { exact: true }).filter(visible).waitFor();
      await slow.waitForTimeout(1500);
    } finally {
      await other.close();
    }
    await page.goto(original);
    await text('Beta renamed').waitFor();
  });
  await step('Projects in the sidebar, pressed again, opens the list (KD-31)', async () => {
    const tab = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true });
    const onList = async () => {
      await id('projects.list').waitFor();
      assert.equal(new URL(page.url()).pathname, '/projects');
    };
    // A project opened from task detail's project link: its Projects tab starts at the project.
    await id('task.breadcrumb-project').click();
    await id('project.screen').waitFor();
    await tab('Projects').click();
    await onList();
    // Back from another tab: Projects shows the project again; a second press shows the list.
    await page.getByRole('button', { name: new RegExp(`^${project}`) }).click();
    await id('project.screen').waitFor();
    await tab('My Tasks').click();
    await id('project.screen').waitFor({ state: 'hidden' });
    await tab('Projects').click();
    await id('project.screen').waitFor();
    await tab('Projects').click();
    await onList();
  });
  await step('search finds the task', async () => {
    await page.goto(`${server.url}/search`);
    await page.getByRole('textbox').first().fill('Beta renamed');
    // Test user 1 has many projects on karyavali-dev; the newest is found last.
    await page.getByText(project).filter(visible).first().waitFor({ timeout: 60_000 });
    await shot('search');
  });
  const chooseMyTasksView = async (name) => {
    await id('my-tasks.more').click();
    await dialog().getByText(name, { exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
  };
  // My Tasks with one project, so its tasks are on screen however many this test user has.
  const showOnlyThisProject = async () => {
    await id('my-tasks.filter-button').click();
    await id('filters.projects').click();
    const search = id('filters.projects-search');
    const option = page
      .locator('[data-testid^="filters.project-"]')
      .filter({ hasText: project })
      .filter(visible);
    await option.or(search).first().waitFor();
    if (await search.count()) await search.fill(project);
    await option.click();
    await id('filters.show').click();
    await dialog().waitFor({ state: 'detached' });
  };
  const resetMyTasks = async () => {
    await id('my-tasks.filter-button').click();
    await id('filters.reset').click();
    await id('filters.show').click();
    await dialog().waitFor({ state: 'detached' });
    await chooseMyTasksView('List');
    await id('my-tasks.list').waitFor();
  };
  // "Zeta" is assigned to me and has the subtask "Zeta part", which is too.
  await step('My Tasks as a Board: a column per project (KD-68)', async () => {
    const mine = page.locator('[data-testid^="my-tasks.column-"]').filter({
      has: page.getByRole('heading', { name: new RegExp(`^${project}`) }),
    });
    const zeta = mine
      .locator('[data-testid^="my-tasks.card-"]')
      .filter({ has: page.getByText('Zeta', { exact: true }) });
    await page.goto(server.url);
    await page.getByRole('navigation').getByRole('link', { name: 'My Tasks', exact: true }).click();
    await id('my-tasks.list').waitFor();
    await id('my-tasks.more').click();
    await dialog().getByText('Board', { exact: true }).waitFor();
    await dialog().getByText('Table', { exact: true }).waitFor();
    await dialog().getByText('Calendar', { exact: true }).waitFor();
    assert.equal(await dialog().getByText('Swimlanes', { exact: true }).count(), 0);
    await shot('my-tasks-view-menu');
    await dialog().getByText('Board', { exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
    await id('my-tasks.board').waitFor();
    await shot('my-tasks-board');
    await showOnlyThisProject();
    await zeta.waitFor();
    assert.match(await zeta.getAttribute('aria-label'), new RegExp(`^Zeta\\. .*${project}$`));
    // KD-99: the subtask is seen in its parent, as in List; searching finds it.
    if (!process.env.KV_OLD_RULES) {
      const part = mine.getByText('Zeta part', { exact: true });
      assert.equal(await part.count(), 0, 'the subtask has a card of its own');
      await id('my-tasks.search-input').fill('Zeta part');
      await part.waitFor();
      await id('my-tasks.search-input').fill('');
      await part.waitFor({ state: 'detached' });
    }
    // The view stays after a reload; the keyboard opens a card, right-click its menu.
    await page.reload();
    await zeta.waitFor();
    await zeta.focus();
    await page.keyboard.press('Enter');
    await id('task.screen').waitFor();
    await page.goBack();
    await zeta.click({ button: 'right' });
    await id('task-menu.select').click();
    await selected(1);
    assert.equal(await zeta.getAttribute('aria-pressed'), 'true');
    await shot('my-tasks-board-select');
    await bulk('stop').click();
    // "Add task" opens New task in this project; leaving it empty writes nothing.
    await mine.getByRole('button', { name: `Add task to ${project}` }).click();
    await id('new-task.screen').waitFor();
    await id('new-task.screen').getByText(project).first().waitFor();
    await page.goBack();
    await zeta.waitFor();
    await page.setViewportSize(VIEWPORTS.narrow);
    await page.locator('[data-testid^="my-tasks.strip-"]', { hasText: project }).waitFor();
    await zeta.waitFor();
    await shot('my-tasks-board-narrow');
    await page.setViewportSize(VIEWPORTS.wide);
    // Leave My Tasks as it was.
    await resetMyTasks();
  });
  await step('My Tasks as a Table: a Project column, its own sort (KD-68)', async () => {
    const row = page
      .locator('[data-testid^="table.row-"]')
      .filter({ has: page.getByText('Zeta', { exact: true }) })
      .filter(visible);
    const header = (key) => id(`table.header-${key}`);
    const sorted = (key, words) =>
      header(key)
        .and(page.locator(`[aria-label$="Sorted ${words}."]`))
        .waitFor();
    await chooseMyTasksView('Table');
    await id('my-tasks.table').waitFor();
    await shot('my-tasks-table');
    await showOnlyThisProject();
    await row.waitFor();
    const taskId = (await row.getAttribute('data-testid')).replace('table.row-', '');
    const cell = (key) => id(`table.cell-${taskId}-${key}`);
    const title = row.getByText('Zeta', { exact: true });
    await cell('project').getByText(project, { exact: true }).waitFor();
    await row.locator(`[aria-label^="Zeta. Project ${project}. Status "]`).waitFor();
    // KD-99: the subtask is seen in its parent.
    if (!process.env.KV_OLD_RULES)
      assert.equal(await page.getByText('Zeta part', { exact: true }).filter(visible).count(), 0);
    // A header sorts, and the Sort sheet shows the same.
    await sorted('due', 'ascending');
    await header('project').click();
    await sorted('project', 'ascending');
    await header('project').click();
    await sorted('project', 'descending');
    await id('my-tasks.sort-button').click();
    await dialog().getByRole('radio', { name: 'Project', exact: true, checked: true }).waitFor();
    await dialog().getByRole('radio', { name: 'Descending', checked: true }).waitFor();
    await shot('my-tasks-table-sort');
    await id('sort.done').click();
    await dialog().waitFor({ state: 'detached' });
    // The Statuses of this project are offered; the priority changes in its cell, and back.
    const status = (await cell('status').innerText()).trim();
    await cell('status').click();
    await id('task.status-menu').getByText(status, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    const before = (await cell('priority').innerText()).trim();
    const other = before === 'Urgent' ? 'Low' : 'Urgent';
    const setPriority = async (level, shown) => {
      await cell('priority').click();
      await id(`task.priority-option-${level}`).click();
      await cell('priority').getByText(shown, { exact: true }).waitFor();
      await dialog().waitFor({ state: 'detached' });
    };
    await setPriority(other.toLowerCase(), other);
    await setPriority(before === '\u2014' ? 'none' : before.toLowerCase(), before);
    // Columns: the built-in ones, no custom fields.
    await id('table.columns-button').click();
    await id('table-columns.toggle-id').click();
    assert.equal(await page.locator('[data-testid^="table-columns.toggle-field-"]').count(), 0);
    await id('table-columns.done').click();
    await dialog().waitFor({ state: 'detached' });
    await header('id').waitFor();
    // View, sort and columns stay after a reload; the title opens the task.
    await page.reload();
    await row.waitFor();
    await sorted('project', 'descending');
    await header('id').waitFor();
    await title.click();
    await id('task.screen').waitFor();
    await page.goBack();
    await title.click({ button: 'right' });
    await id('task-menu.select').click();
    await selected(1);
    // While selecting, a cell ticks its row and opens nothing.
    await cell('priority').click();
    await selected(0);
    await cell('project').click();
    await selected(1);
    await shot('my-tasks-table-select');
    await bulk('stop').click();
    await page.setViewportSize(VIEWPORTS.narrow);
    await row.waitFor();
    await shot('my-tasks-table-narrow');
    await page.setViewportSize(VIEWPORTS.wide);
    // Leave My Tasks as it was.
    await id('table.columns-button').click();
    await id('table-columns.reset').click();
    await id('table-columns.done').click();
    await dialog().waitFor({ state: 'detached' });
    await header('due').click();
    await sorted('due', 'ascending');
    await resetMyTasks();
  });
  await step('My Tasks as a Calendar: drag to a day, "Add task" on a day (KD-68)', async () => {
    const zeta = (kind) =>
      page
        .locator(`[data-testid^="calendar.${kind}-"]`)
        .filter({ has: page.getByText('Zeta', { exact: true }) })
        .filter(visible);
    const row = zeta('row');
    const dayKey = (d) =>
      [d.getFullYear(), d.getMonth() + 1, d.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-');
    const now = new Date();
    const today = dayKey(now);
    // In the middle of this month, and not today.
    const other = dayKey(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() === 15 ? 16 : 15),
    );
    const day = (key) => id(`calendar.day-${key}`);
    const changeDue = async (from, preset) => {
      await from.click({ button: 'right' });
      await id('task-menu.change-due').waitFor();
      assert.equal(await id('task-menu.select').count(), 0, 'no selecting in the Calendar');
      await shot('my-tasks-calendar-menu');
      await id('task-menu.change-due').click();
      await id(`date-picker.${preset}`).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    };
    await showOnlyThisProject();
    // Due today, whatever the steps before did with it.
    await id('my-tasks.list').getByText('Zeta', { exact: true }).filter(visible).click();
    await id('task.screen').waitFor();
    await id('task.due-row').click();
    await id('date-picker.today').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await id('task.due-row').getByText('Today').waitFor();
    await page.goBack();
    await chooseMyTasksView('Calendar');
    await id('my-tasks.calendar').waitFor();
    await row.waitFor();
    assert.match(await row.getAttribute('aria-label'), new RegExp(`^Zeta\\. .*${project}$`));
    assert.equal(await id('my-tasks.sort-button').count(), 0, 'the Calendar has no sort');
    // KD-99: the subtask is seen in its parent.
    if (!process.env.KV_OLD_RULES)
      assert.equal(await page.getByText('Zeta part', { exact: true }).filter(visible).count(), 0);
    await shot('my-tasks-calendar');
    // Alone on its day, so it is in reach of the mouse without scrolling.
    await id('my-tasks.search-input').fill('Zeta');
    const from = await row.boundingBox();
    const to = await day(other).boundingBox();
    await page.mouse.move(from.x + 100, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 30 });
    await page.waitForTimeout(300);
    await shot('my-tasks-calendar-dragging');
    await page.mouse.up();
    await row.waitFor({ state: 'detached' });
    await day(other).click();
    await row.waitFor();
    // Without dragging: "Change due date" in its menu.
    await changeDue(row, 'today');
    await row.waitFor({ state: 'detached' });
    await id('calendar.today').click();
    await row.waitFor();
    // "Add task" on an empty day: New task in Personal with that day. Leaving it empty writes nothing.
    const far = new Date(now.getFullYear(), now.getMonth() + 2, 10);
    await id('calendar.next').click();
    await id('calendar.next').click();
    await day(dayKey(far)).click();
    await id('calendar.nothing-due').waitFor();
    await id('calendar.add-task').click();
    await id('new-task.screen').waitFor();
    await id('new-task.screen').getByText('Personal').first().waitFor();
    await id('task.due-row')
      .getByText(`10 ${far.toLocaleString('en-US', { month: 'short' })}`)
      .waitFor();
    await page.goBack();
    // A search that finds nothing keeps the month.
    await id('my-tasks.search-input').fill('nothing like this');
    await id('my-tasks.none-filtered').waitFor();
    await day(dayKey(far)).waitFor();
    await id('my-tasks.search-input').fill('');
    // The view stays after a reload, and opens on today; a click opens the task.
    await page.reload();
    await row.waitFor();
    await row.click();
    await id('task.screen').waitFor();
    await page.goBack();
    await page.setViewportSize(VIEWPORTS.narrow);
    await day(today).waitFor();
    await shot('my-tasks-calendar-narrow');
    await page.setViewportSize(VIEWPORTS.wide);
    // Leave My Tasks as it was.
    await resetMyTasks();
  });
  await step('a repeating task: no due date, and the next one on its day (KD-86)', async () => {
    const zeta = (kind) =>
      page
        .locator(`[data-testid^="${kind}-"]`)
        .filter({ has: page.getByText('Zeta', { exact: true }) })
        .filter(visible);
    const themes = async (name) => {
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        await page.waitForTimeout(300);
        await shot(`${name}-${colorScheme}`);
      }
      await page.emulateMedia({ colorScheme: null });
    };
    const chooseRepeat = async (option) => {
      await id('task.repeat-row').click();
      await id(`repeat.option-${option}`).click();
      await dialog().waitFor({ state: 'detached' });
    };
    const list = id('my-tasks.list');
    const title = list.getByText('Zeta', { exact: true }).filter(visible);
    await showOnlyThisProject();
    await title.click();
    await id('task.screen').waitFor();
    // The Calendar step left it due today.
    await id('task.due-row').getByText('Today').waitFor();
    await chooseRepeat('weekly');
    await id('task.repeat-row')
      .getByText(/^Every week on /)
      .waitFor();
    await id('task.due-row').waitFor({ state: 'detached' });
    await themes('repeating-task');
    await page.goBack();
    // My Tasks: under "No due date", with how often it repeats.
    await id('my-tasks.section-no-date').waitFor();
    await list
      .getByText(/^Every week on /)
      .filter(visible)
      .waitFor();
    await themes('my-tasks-repeating');
    await chooseMyTasksView('Table');
    const taskId = (await zeta('table.row').getAttribute('data-testid')).replace('table.row-', '');
    await id(`table.cell-${taskId}-due`)
      .getByText(/^Every week on /)
      .waitFor();
    await shot('my-tasks-table-repeating');
    await chooseMyTasksView('Calendar');
    await id('calendar.no-date').click();
    await zeta('calendar.no-date-row').click({ button: 'right' });
    await id('task-menu.open').waitFor();
    assert.equal(await id('task-menu.change-due').count(), 0, 'it has no due date to change');
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await chooseMyTasksView('List');
    // Finished: it says when the next one appears, and there is none before that.
    await title.click();
    await id('task.screen').waitFor();
    await chooseRepeat('daily');
    await id('task.repeat-row').getByText('Every day').waitFor();
    await id('task.circle').click();
    await id('task.next-repeat')
      .getByText('Next one appears tomorrow')
      .waitFor({ timeout: 60_000 });
    await id('task.repeat-row').getByText('Every day').waitFor();
    assert.equal(await id('task.next-occurrence').count(), 0, 'the next one is there at once');
    await themes('repeating-task-done');
    // Stopped there, nothing is to come.
    await chooseRepeat('never');
    await id('task.next-repeat').waitFor({ state: 'detached' });
    await id('task.repeat-row').waitFor({ state: 'detached' });
    await id('task.circle').click();
    await id('task.repeat-row').getByText('Never').waitFor();
    await page.goBack();
    await resetMyTasks();
  });
  if (!process.env.KV_OLD_PREFS_RULES)
    await step('Default project: a new task from My Tasks starts there (KD-101)', async () => {
      const row = id('profile.default-project-row');
      const pick = async (name) => {
        await page.goto(`${server.url}/profile`);
        await row.click();
        await id('profile.default-project-sheet').getByRole('radio', { name, exact: true }).click();
        await dialog().waitFor({ state: 'detached' });
        await row.getByText(name, { exact: true }).waitFor();
        // Saved with the account, not only on this screen.
        await page.waitForTimeout(1500);
        await page.reload();
        await row.getByText(name, { exact: true }).waitFor();
      };
      const newFromMyTasks = async () => {
        await page.getByRole('link', { name: 'My Tasks' }).filter(visible).first().click();
        await id('my-tasks.fab').click();
        await id('task.title-input').waitFor();
      };
      const startsIn = (name) =>
        id('task.project-row')
          .and(page.locator(`[aria-label="Project: ${name}"]`))
          .waitFor();
      await pick(project);
      await shot('default-project');
      await newFromMyTasks();
      await startsIn(project);
      await shot('default-project-new-task');
      await id('task.title-input').fill('Theta');
      await id('task.title-input').press('Enter');
      await id('task.breadcrumb-project').getByText(project).waitFor();
      // A page load straight after Enter would come before the browser has stored the task.
      await page.waitForTimeout(6000);
      await page.goto(projectUrl);
      await id('project.screen').waitFor();
      await text('Theta').waitFor();
      await pick('Personal');
      await newFromMyTasks();
      await startsIn('Personal');
      await page.goBack();
    });
  await step('a WhatsApp message names the open subtasks, also offline (KD-98)', async () => {
    const links = [];
    await context.route(/wa\.me|whatsapp\.com/, (route) => {
      links.push(new URL(route.request().url()));
      return route.fulfill({ contentType: 'text/html', body: 'stopped by the test' });
    });
    const line = 'Subtasks: Iota one, Iota three';
    await page.goto(projectUrl);
    await id('project.screen').waitFor();
    await newTask('Iota');
    await newTask('Kappa');
    await text('Iota').click();
    await id('task.screen').waitFor();
    await id('task.add-details').click();
    await id('task.add-details-menu').getByText('Subtask', { exact: true }).click();
    for (const title of ['Iota one', 'Iota two', 'Iota three']) {
      await id('task.add-subtask-input').fill(title);
      await id('task.add-subtask-input').press('Enter');
      await text(title).waitFor();
    }
    await id(/^task\.subtask-circle-/)
      .nth(1)
      .click();
    await id('task.subtasks-header')
      .getByText(/1 of 3/i)
      .waitFor();
    // The page is loaded again below: let the browser store and send them first.
    await page.waitForTimeout(2500);
    // One task, from its own page: nobody is assigned, so WhatsApp asks for the chat.
    await id('task.share').click();
    await id('share.preview').getByText(line).waitFor();
    await shot('share-subtasks');
    await id('share.send').click();
    await page.waitForTimeout(1500);
    assert.equal(links.length, 1, `${links.length} chats opened`);
    assert.ok(links[0].searchParams.get('text').split('\n').includes(line), String(links[0]));
    for (const p of context.pages()) if (p !== page) await p.close();
    await context.unroute(/wa\.me|whatsapp\.com/);
    // Several tasks, from the list, where their subtasks have not been opened.
    await page.goto(projectUrl);
    await showView('List');
    await tick(['Iota', 'Kappa']);
    await context.setOffline(true);
    try {
      await act('share');
      await dialog().getByRole('button', { name: 'Template, Simple list' }).click();
      await id('share.template-builtin-detailed').click();
      await id('share.preview').getByText(line).waitFor();
      const said = await id('share.preview').innerText();
      assert.equal(said.match(/Subtasks: /g)?.length, 1, 'a line for a task without subtasks');
      assert.equal(
        await id('share.note')
          .getByText(/couldn't be loaded/)
          .count(),
        0,
      );
      await page.waitForTimeout(300);
      await shot('share-subtasks-many');
    } finally {
      await context.setOffline(false);
    }
    await id('share.cancel').click();
    await dialog().waitFor({ state: 'detached' });
    // The template editor offers the field.
    await page.goto(`${server.url}/profile/share-templates/new`);
    await id('share-template.body-input').fill('Parts: ');
    await page.getByRole('button', { name: 'Insert Open subtasks' }).click();
    assert.equal(await id('share-template.body-input').inputValue(), 'Parts: {subtasks}');
    await id('share-template.preview')
      .getByText(/^Parts: \S/)
      .waitFor();
    await page.goto(projectUrl);
    await id('project.screen').waitFor();
    await showView('Board');
  });
  if (!process.env.KV_OLD_TIME_RULES)
    await step('Show times as: time passed or date and time (KD-98)', async () => {
      const row = id('profile.time-style-row');
      const pick = async (style, name) => {
        await page.goto(`${server.url}/profile`);
        await row.click();
        await id(`profile.time-style-${style}`).click();
        await dialog().waitFor({ state: 'detached' });
        await row.getByText(name, { exact: true }).waitFor();
        await page.waitForTimeout(1500);
      };
      const updated = (time) =>
        page
          .getByRole('button', { name: new RegExp(`^${project}.*updated ${time}`) })
          .filter(visible)
          .first()
          .waitFor();
      const AGO = '(just now|\\d+ min ago)';
      const DATE = '\\d+ \\w+ \\d+:\\d\\d';
      await page.goto(`${server.url}/projects`);
      await updated(AGO);
      await pick('date', 'Date and time');
      await shot('time-style');
      // At once, without loading the page again.
      await page.getByRole('link', { name: 'Projects' }).filter(visible).first().click();
      await updated(DATE);
      // From the account, not from this browser's own copy.
      await page.evaluate(() => localStorage.removeItem('karyavali.time-style'));
      await page.reload();
      await updated(DATE);
      await shot('time-style-projects');
      await pick('ago', 'Time passed');
      await page.goto(`${server.url}/projects`);
      await updated(AGO);
    });
  await step('the Inbox of someone else: groups, menus, read, offline (KD-104)', async () => {
    const theirs = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
    theirs.setDefaultTimeout(20_000);
    const ravi = await signIn(theirs, server.url, 2);
    ravi.on('pageerror', (e) => errors.push(e.message));
    const see = (testId) => ravi.getByTestId(testId).filter(visible);
    const snap = (name) => ravi.screenshot({ path: path.join(out, `${name}.png`) });
    try {
      // What this run did to Ravi: assigned, nudged, unassigned.
      await ravi.goto(`${server.url}/inbox`);
      await see('inbox.screen').getByText(project).first().waitFor();
      await ravi
        .getByRole('heading', { name: /^For you · \d/ })
        .filter(visible)
        .waitFor();
      await ravi.waitForTimeout(500);
      await snap('inbox-wide');
      const rows = see(/^inbox\.row-(?!unread|menu)/);
      const first = rows.filter({ hasText: project }).first();
      // The same gutter and group as My Tasks; the filter does not stretch.
      const filter = await see('inbox.filter-all').locator('..').boundingBox();
      assert.ok(filter.width <= 420, `the filter is ${filter.width} px wide`);
      const row = await first.boundingBox();
      assert.ok(Math.abs(row.x - filter.x) <= 1, `row at ${row.x}, filter at ${filter.x}`);
      // The project has its own column.
      const column = await first.getByText(project, { exact: true }).last().boundingBox();
      assert.ok(column.x > row.x + row.width / 2, `project at ${column.x}`);

      const unread = async () => (await first.getAttribute('aria-label')).startsWith('Unread');
      assert.ok(await unread(), 'what this run did to Ravi is unread');
      // Twice: the row stays where it is, and is unread again for what follows.
      for (const now of [false, true]) {
        await first.click({ button: 'right' });
        await see('inbox.menu-read').click();
        await ravi.getByRole('dialog').waitFor({ state: 'detached' });
        await ravi.waitForTimeout(500);
        assert.equal(await unread(), now, 'the row menu changes read and unread');
      }

      await see('inbox.more').click();
      await see('inbox.mark-all-read').waitFor();
      await ravi.waitForTimeout(300);
      await snap('inbox-menu');
      await see('inbox.settings').click();
      await see('notifications.screen').waitFor();
      await ravi.goto(`${server.url}/inbox`);
      await first.waitFor();

      await see('inbox.filter-mentions').click();
      await first.waitFor({ state: 'detached' });
      await see('inbox.filter-all').click();
      await first.waitFor();

      await theirs.setOffline(true);
      await ravi.getByText('Offline · Changes are saved on this phone').filter(visible).waitFor();
      assert.ok(await first.isVisible(), 'the saved rows stay');
      const dots = see(/^inbox\.row-unread-/);
      assert.ok((await dots.count()) > 0, 'something is unread');
      const readAll = see('inbox.mark-all-read-button');
      await readAll.click();
      await readAll.and(ravi.locator('[aria-disabled="true"], :disabled')).waitFor();
      // At once, without waiting for the connection.
      await dots.first().waitFor({ state: 'detached' });
      await snap('inbox-offline');
      await theirs.setOffline(false);
      // Another browser has it from the server.
      const other = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
      try {
        await ravi.waitForTimeout(5000);
        const elsewhere = await signIn(other, server.url, 2);
        await elsewhere.goto(`${server.url}/inbox`);
        await elsewhere.getByText(project).filter(visible).first().waitFor({ timeout: 20_000 });
        assert.equal(
          await elsewhere.getByTestId(/^inbox\.row-unread-/).count(),
          0,
          'saved as read',
        );
      } finally {
        await other.close();
      }

      await ravi.setViewportSize(VIEWPORTS.narrow);
      await ravi.waitForTimeout(500);
      assert.equal(await see('inbox.mark-all-read-button').count(), 0);
      await snap('inbox-narrow');
    } catch (error) {
      await snap('FAILED-inbox');
      throw error;
    } finally {
      await theirs.close();
    }
  });
  await step('"For you", one row per task, Unread and the number on the tab (KD-104)', async () => {
    const other = await browser.newContext({ viewport: VIEWPORTS.narrow, locale: 'en-GB' });
    other.setDefaultTimeout(20_000);
    const clear = await fillInbox(2);
    try {
      const ravi = await signIn(other, server.url, 2);
      const see = (testId) => ravi.getByTestId(testId).filter(visible);
      const open = async () => {
        await ravi.goto(`${server.url}/inbox`);
        await see('inbox.filter-all').click();
        await see(MERGED_SAMPLE_ROW).waitFor();
      };
      const label = () => see(MERGED_SAMPLE_ROW).getAttribute('aria-label');
      await open();
      await ravi.screenshot({ path: path.join(out, 'inbox-merged.png') });
      assert.match(
        await label(),
        /^Unread\. Order the name badges\. .+ nudged you · 2 times\. .+ mentioned you\. “.+” and 1 more\. School trip\./,
      );
      assert.equal(await see('inbox.screen').getByText('Order the name badges').count(), 1);
      // What waits for him is on top, five rows first; the tab counts the same.
      const forYou = (n) =>
        ravi
          .getByRole('heading', { name: `For you · ${n}`, exact: true })
          .filter(visible)
          .waitFor();
      const onTab = (n) =>
        ravi.getByLabel(`Inbox, ${n} for you`, { exact: true }).filter(visible).first().waitFor();
      await forYou(6);
      await onTab(6);
      assert.equal(await see(SIXTH_SAMPLE_ROW).count(), 0);
      await ravi.getByText('Show 1 more', { exact: true }).filter(visible).click();
      await see(SIXTH_SAMPLE_ROW).waitFor();
      // A sample row leads nowhere: it is only marked as read, and stays until the next visit.
      await see(MERGED_SAMPLE_ROW).click();
      await onTab(5);
      await forYou(6);
      await ravi.waitForTimeout(3000);
      await open();
      await forYou(5);
      assert.match(await label(), /^Order the name badges/, 'all of it is saved as read');
      await see('inbox.filter-mentions').click();
      const mention = see('inbox.screen').getByLabel(/^(Unread\. )?Order the name badges/);
      await mention.waitFor();
      assert.match(await mention.getAttribute('aria-label'), /^Order/, 'the mention in it as well');
      // Unread: without what he has read; then nothing is left.
      await see('inbox.filter-unread').click();
      await see(SIXTH_SAMPLE_ROW).or(see('inbox.show-more')).first().waitFor();
      assert.equal(await see('inbox.screen').getByText('Order the name badges').count(), 0);
      await ravi.screenshot({ path: path.join(out, 'inbox-unread.png') });
      await see('inbox.more').click();
      await see('inbox.mark-all-read').click();
      await ravi.getByText("You're all caught up").filter(visible).waitFor();
      assert.equal(await ravi.getByLabel(/^Inbox, \d+ for you/).count(), 0, 'no number on the tab');
      await ravi.waitForTimeout(500);
      await ravi.screenshot({ path: path.join(out, 'inbox-caught-up.png') });
      await see('inbox.show-all').click();
      await ravi.getByRole('heading', { name: 'Today' }).filter(visible).first().waitFor();
      assert.equal(await ravi.getByText(/^For you/).count(), 0);
    } catch (error) {
      await other
        .pages()[0]
        ?.screenshot({ path: path.join(out, 'FAILED-inbox-merged.png') })
        .catch(() => {});
      throw error;
    } finally {
      await clear();
      await other.close();
    }
  });
  await step('an Inbox that cannot load says so; Try again brings it (KD-104)', async () => {
    const other = await browser.newContext({ viewport: VIEWPORTS.narrow, locale: 'en-GB' });
    other.setDefaultTimeout(20_000);
    const fail = await failInbox(other);
    const ravi = await signIn(other, server.url, 2);
    const see = (testId) => ravi.getByTestId(testId).filter(visible);
    try {
      await ravi.goto(`${server.url}/inbox`);
      await see('inbox.skeleton').waitFor();
      await see('inbox.cant-load').waitFor({ timeout: 45_000 });
      await ravi.screenshot({ path: path.join(out, 'inbox-failed.png') });
      for (const words of [/caught up/, /Nothing here yet/, /That's everything/])
        assert.equal(await ravi.getByText(words).count(), 0, `${words} after a failed load`);
      await fail.release();
      await see('inbox.retry').click();
      await see(/^inbox\.row-(?!unread|menu)/)
        .first()
        .waitFor();
    } catch (error) {
      await ravi.screenshot({ path: path.join(out, 'FAILED-inbox-failed.png') });
      throw error;
    } finally {
      await other.close();
    }
  });
  await step('narrow window: bottom bar and sheet', async () => {
    await page.setViewportSize(VIEWPORTS.narrow);
    await page.waitForTimeout(500);
    const bar = await page.getByRole('navigation').boundingBox();
    assert.ok(bar.y > 700, `navigation at y=${bar.y}`);
    await shot('narrow');
    await page.setViewportSize(VIEWPORTS.wide);
  });
  await step('list screens create from the floating "+", not the header (KD-30)', async () => {
    const screens = [
      ['/profile/share-templates', 'share-templates.new', 'share-template.name-input'],
      ['/profile/people', 'people.add-button', 'add-person.screen'],
      ['/profile/groups', 'groups.new', 'people-picker.sheet'],
    ];
    for (const size of ['wide', 'narrow']) {
      const viewport = VIEWPORTS[size];
      await page.setViewportSize(viewport);
      for (const [route, fabId, opens] of screens) {
        await page.goto(`${server.url}${route}`);
        const fab = id(fabId);
        await fab.waitFor();
        // One control: nothing left in the header with the same id.
        assert.equal(await fab.count(), 1, `${route}: one ${fabId}`);
        // Bottom-right of the content (a wide window centres the content column; the FAB stays
        // at the column's right edge, next to the list).
        const box = await fab.boundingBox();
        const bottom = viewport.height - (box.y + box.height);
        assert.ok(box.x > viewport.width / 2, `${route} (${size}): FAB at x=${box.x}`);
        assert.ok(box.y > viewport.height / 2, `${route} (${size}): FAB at y=${box.y}`);
        if (size === 'narrow') {
          const bar = await page.getByRole('navigation').boundingBox();
          assert.ok(box.y + box.height <= bar.y, `${route}: FAB over the bottom bar`);
        } else assert.ok(bottom <= 24, `${route} (wide): FAB ${bottom} px from the bottom`);
        if (route === '/profile/share-templates') await shot(`fab-templates-${size}`);
        await fab.click();
        await id(opens).waitFor();
        await page.keyboard.press('Escape');
      }
    }
    await page.setViewportSize(VIEWPORTS.wide);
  });
} catch {
  failed = true;
} finally {
  if (page)
    await step('archive the project', async () => {
      await page.goto(`${server.url}/projects`);
      await page
        .getByRole('button', { name: new RegExp(`^${project}`) })
        .click({ button: 'right' });
      await id('projects.menu-archive').click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: /archive/i })
        .click();
      await page
        .getByRole('button', { name: new RegExp(`^${project}`) })
        .waitFor({ state: 'detached' });
    }).catch(() => (failed = true));
  if (page && !failed)
    await step('a slow start keeps the person signed in (KD-95)', async () => {
      // Firebase gives up on the browser's storage after two tries of 2.5 seconds; here it takes 7, once.
      const slow = await page.context().newPage();
      await slow.addInitScript(() => {
        if (sessionStorage.getItem('test.slow')) return;
        sessionStorage.setItem('test.slow', '1');
        let until = 0;
        const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess');
        const add = EventTarget.prototype.addEventListener;
        const late = (fn) => {
          until ||= Date.now() + 7000;
          return function (event) {
            setTimeout(() => fn.call(this, event), Math.max(0, until - Date.now()));
          };
        };
        IDBOpenDBRequest.prototype.addEventListener = function (type, fn, options) {
          return add.call(this, type, type === 'success' ? late(fn) : fn, options);
        };
        Object.defineProperty(IDBOpenDBRequest.prototype, 'onsuccess', {
          configurable: true,
          get: success.get,
          set(fn) {
            success.set.call(this, fn && late(fn));
          },
        });
      });
      let welcome = false;
      slow.on('framenavigated', (f) => (welcome ||= f.url().endsWith('/welcome')));
      await slow.goto(`${server.url}/projects`);
      await slow.getByTestId('projects.new-project').filter({ visible: true }).first().waitFor();
      assert.equal(welcome, false, 'the Welcome page came first');
      assert.equal(await slow.evaluate(() => performance.navigation.type), 1, 'loaded again');
      await slow.close();
    }).catch(() => (failed = true));
  if (page && !failed)
    await step('sign out clears the data in this browser', async () => {
      await page.goto(`${server.url}/profile`);
      await id('profile.sign-out').click();
      await id('profile.sign-out-confirm').click();
      await id('onboarding-welcome.continue').waitFor();
      await page.goto(`${server.url}/projects`);
      await id('onboarding-welcome.continue').waitFor();
      await page.waitForTimeout(1500);
      const rows = await page.evaluate(async () => {
        const name = (await indexedDB.databases()).find((d) =>
          d.name?.startsWith('firestore/'),
        )?.name;
        if (!name) return 0;
        const db = await new Promise((resolve, reject) => {
          const open = indexedDB.open(name);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        const store = [...db.objectStoreNames].find((s) => s.startsWith('remoteDocuments'));
        if (!store) return 0;
        return new Promise((resolve) => {
          const count = db.transaction(store).objectStore(store).count();
          count.onsuccess = () => resolve(count.result);
        });
      });
      assert.equal(rows, 0, `${rows} cached documents left after sign-out`);
    }).catch(() => (failed = true));
  await browser.close();
  server.close();
}
if (errors.length) console.log(`\nPage errors:\n${[...new Set(errors)].join('\n')}`);
console.log(failed || errors.length ? '\n[e2e-web] FAILED' : `\n[e2e-web] ${n} steps passed`);
process.exit(failed || errors.length ? 1 : 0);
