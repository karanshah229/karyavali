#!/usr/bin/env node
/**
 * Google Play store graphics (.ai/process/play-store.md), so they can be redone after a redesign.
 *
 *   npm run build:web && npm run store:graphics -- --capture   capture fresh screens, then render
 *   npm run store:graphics                                      render from what is in raw/
 *
 * --capture signs in to the dev web app (dist/dev, karyavali-dev) as test user 3 at a Pixel-sized
 * phone viewport, adds the demo projects below the first time (found by name afterwards, so reruns
 * reuse them) and saves the screens to .ai/process/store/raw/. It never opens Settings, People,
 * Members or a profile, so no phone number is ever on screen. Only the demo project is captured:
 * the test account also holds other test projects, so Projects, My Tasks, Search and Inbox are not.
 *
 * Writes to .ai/process/store/:
 *   icon-512.png          the app icon at 512×512 (assets/images/icon.png)
 *   feature-graphic.png   1024×500
 *   screenshot-<n>.png    1080×1920 (9:16) phone screenshots with a caption, one per raw/NN-name.png
 */
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

import { launch, mobileRoot, serveDist, signIn } from './test-tools/web.mjs';

const out = path.resolve(mobileRoot, '..', '..', '.ai', 'process', 'store');
const rawDir = path.join(out, 'raw');
const log = (message) => console.log(`[store-graphics] ${message}`);

/** Test user 3 ("spare" in maestro/README.md) owns the demo data. */
const USER = 3;
const PROFILE_NAME = 'Meera';

/** Demo data. `due` is days from today, so the calendar always has dates this month and next. */
const PROJECTS = [
  {
    name: 'Moving house',
    description: 'Everything for the move on the 15th',
    tasks: [
      {
        title: 'Book the movers',
        status: 'In progress',
        due: 2,
        priority: 'high',
        checklist: ['Get three quotes', 'Confirm the date', 'Pay the deposit'],
        comment: 'Two quotes in. Waiting for the third one before we book.',
      },
      { title: 'Pack the kitchen', due: 5, priority: 'medium' },
      { title: 'Order curtains for the bedroom', status: 'In progress', due: 7 },
      { title: 'Update the address at the bank', due: 9 },
      { title: 'Move the electricity connection', due: 12, priority: 'urgent' },
      { title: 'Return the old house keys', due: 20, priority: 'low' },
      { title: 'Measure the living room', status: 'Done' },
    ],
  },
  {
    name: 'Family trip',
    description: 'Goa in February',
    tasks: [
      { title: 'Book the train tickets', due: 3, priority: 'high' },
      { title: 'Find a homestay near the beach', due: 6 },
      { title: 'Make a packing list', status: 'Done' },
    ],
  },
];

/** Raw capture name → caption (two lines). Glossary words only (.ai/product/glossary.md). */
const CAPTIONS = {
  board: ['Plan together', 'on a board'],
  task: ['Checklists, comments and', 'History on every task'],
  list: ['Every task by status,', 'due date and priority'],
  calendar: ['See what’s due', 'and when'],
  table: ['Board, List, Table,', 'Calendar or Swimlanes'],
};

// ---------------------------------------------------------------- capture

/** The date `days` from today in India, as YYYY-MM-DD (the browser below runs in that zone). */
const ymdIn = (days) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });

async function capture() {
  const server = await serveDist();
  const browser = await launch();
  // Pixel 6a: 1080×2400 px at 2.625 (411×914 dp).
  const context = await browser.newContext({
    viewport: { width: 411, height: 914 },
    deviceScaleFactor: 2.625,
    isMobile: true,
    hasTouch: true,
    locale: 'en-GB',
    timezoneId: 'Asia/Kolkata',
    colorScheme: 'light',
  });
  context.setDefaultTimeout(20_000);
  rmSync(rawDir, { recursive: true, force: true });
  mkdirSync(rawDir, { recursive: true });

  const visible = { visible: true };
  let page;
  const id = (testId) => page.getByTestId(testId).filter(visible);
  const text = (value) => page.getByText(value, { exact: true }).filter(visible).first();
  const dialog = () => page.getByRole('dialog').last();
  const closeDialog = async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  };
  const shot = async (name) => {
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(rawDir, `${name}.png`) });
    log(`raw/${name}.png`);
  };
  const tab = (name) => page.getByRole('link', { name, exact: true }).click();
  const view = async (name) => {
    await id('project.more-button').click();
    await dialog().getByText(name, { exact: true }).click();
    await dialog().waitFor({ state: 'detached' });
  };

  try {
    page = await signIn(context, server.url, USER, { setup: true });
    // A first sign-in asks for a name, then first-time setup (O6).
    const app = page.getByRole('link', { name: 'My Tasks' });
    const name = page.getByTestId('onboarding-profile.name-input');
    const onward = page.getByTestId(/^setup\.(next|not-now)$/);
    for (;;) {
      await app.or(name).or(onward).first().waitFor({ timeout: 45_000 });
      if (await app.isVisible()) break;
      if (await name.isVisible()) {
        await name.fill(PROFILE_NAME);
        await page.getByTestId('onboarding-profile.done').click();
        await name.waitFor({ state: 'detached' });
      } else await onward.first().click();
    }

    for (const project of PROJECTS) {
      await tab('Projects');
      // Personal is always there: once it shows, the list has loaded.
      await text('Personal').waitFor();
      if (await text(project.name).isVisible()) {
        log(`${project.name}: already there`);
        continue;
      }
      log(`${project.name}: adding`);
      await id('projects.new-project').click();
      await id('new-project.name-input').fill(project.name);
      await id('new-project.description-input').fill(project.description);
      await id('new-project.create').click();
      await id('project.screen').waitFor();
      for (const task of project.tasks) await addTask(task);
    }

    // Screens, all in the first demo project.
    const [{ name: projectName, tasks }] = PROJECTS;
    const [first] = tasks;
    await tab('Projects');
    await text(projectName).click();
    await id('project.screen').waitFor();
    await view('List');
    await text(first.title).waitFor();
    await shot('03-list');
    await view('Board');
    await page.locator('[data-testid^="board.card-"]').first().waitFor();
    await shot('01-board');
    await view('Table');
    await text(first.title).waitFor();
    await shot('05-table');
    await view('Calendar');
    // Select the first day that has something due, so the agenda under the month is not empty.
    for (let d = 0; d <= first.due + 1; d++) {
      await id(`calendar.day-${ymdIn(d)}`).click();
      await page.waitForTimeout(500);
      if (await page.locator('[data-testid^="calendar.row-"]').filter(visible).count()) break;
    }
    await shot('04-calendar');
    await view('List');
    await text(first.title).click();
    await id('task.screen').waitFor();
    await id('task.activity-comments').click();
    await page.waitForTimeout(2000);
    if (!(await text(first.comment).isVisible())) await addComment(first.comment);
    // Just far enough down that the comment shows, so the title stays in view as far as it can.
    await text(first.comment).evaluate((e) => e.scrollIntoView({ block: 'end' }));
    await shot('02-task');
  } finally {
    await browser.close();
    server.close();
  }

  // On a touch screen Enter is a new line in the comment box (KD-3), so this taps Send.
  async function addComment(comment) {
    await id('task.activity-comments').click();
    await id('composer.field').fill(comment);
    await id('composer.send').click();
    await page.locator('[data-testid^="comments.row-"]', { hasText: comment }).first().waitFor();
  }

  async function addTask(task) {
    await page.getByRole('button', { name: 'New task' }).click();
    await id('task.title-input').fill(task.title);
    // D8: the draft is written after a short pause.
    await page.waitForTimeout(1800);
    if (task.status) {
      await id('task.status-pill').click();
      await dialog().getByText(task.status, { exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    if (task.due !== undefined) {
      await id('task.due-row').click();
      await id('date-picker.calendar').click();
      await page.locator('#karyavali-date-time-input').fill(ymdIn(task.due));
      await page.locator('dialog button[type=submit]').click();
      await id('date-picker.done').click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    if (task.priority) {
      await id('task.priority-row').click();
      await id(`task.priority-option-${task.priority}`).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    if (task.checklist) {
      await id('task.add-details').click();
      await dialog().getByText('Checklist', { exact: true }).click();
      for (const item of task.checklist) {
        await id('task.add-item-input').fill(item);
        await id('task.add-item-input').press('Enter');
        await text(item).waitFor();
      }
      await page.keyboard.press('Escape');
    }
    if (task.comment) await addComment(task.comment);
    await page.waitForTimeout(800);
    await page.goBack();
    await id('project.screen').waitFor();
    if (await page.getByRole('dialog').count()) await closeDialog();
  }
}

// ---------------------------------------------------------------- render

const C = { primary: '#0062C4', tint: '#E6F0FB', text: '#0B1220', muted: '#5B6472' };
const font = `'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

async function render() {
  mkdirSync(out, { recursive: true });
  const icon = dataUrl(path.join(mobileRoot, 'assets', 'images', 'icon.png'));
  const browser = await launch();
  const draw = async (html, width, height, file) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0">${html}</body></html>`);
    await page.waitForLoadState('load');
    await page.screenshot({ path: path.join(out, file), clip: { x: 0, y: 0, width, height } });
    await page.close();
    log(file);
  };
  // A small board for the feature graphic: three statuses with cards.
  const card = (title, done = false) =>
    `<div style="background:#fff;border-radius:12px;padding:12px 14px;margin-top:10px;font-size:17px;
      color:${C.text};box-shadow:0 1px 2px rgba(11,18,32,.12);${done ? 'opacity:.55;text-decoration:line-through' : ''}">${title}</div>`;
  const column = (name, cards) =>
    `<div style="width:180px;box-sizing:border-box;background:rgba(255,255,255,.16);border-radius:16px;padding:14px 12px 16px">
      <div style="font-size:17px;font-weight:600;color:#fff">${name}</div>${cards}</div>`;

  try {
    await draw(
      `<img src="${icon}" style="width:512px;height:512px;display:block">`,
      512,
      512,
      'icon-512.png',
    );

    await draw(
      `<div style="width:1024px;height:500px;background:${C.primary};display:flex;align-items:center;
        gap:28px;padding:0 52px;box-sizing:border-box;font-family:${font};color:#fff">
        <div style="flex:none;width:320px">
          <img src="${icon}" style="width:120px;height:120px;border-radius:28px;display:block">
          <div style="font-size:64px;font-weight:700;letter-spacing:-1px;line-height:1;margin-top:28px">Karyavali</div>
          <div style="font-size:30px;line-height:1.3;margin-top:18px">Plan tasks with the people you know</div>
        </div>
        <div style="display:flex;gap:12px;align-items:flex-start">
          ${column('To do', card('Pack the kitchen') + card('Call the bank'))}
          ${column('In progress', card('Book the movers') + card('Order curtains'))}
          ${column('Done', card('Measure rooms', true))}
        </div>
      </div>`,
      1024,
      500,
      'feature-graphic.png',
    );

    const raws = readdirSync(rawDir)
      .filter((f) => /^\d+-.+\.png$/.test(f))
      .sort();
    if (!raws.length) log('No raw screenshots: run with --capture first.');
    for (const [i, f] of raws.entries()) {
      const [l1, l2] = CAPTIONS[f.replace(/^\d+-/, '').replace(/\.png$/, '')] ?? [f, ''];
      // Captures are 20:9; Play wants at most 2:1, so each sits under a caption on a 9:16 card.
      await draw(
        `<div style="width:1080px;height:1920px;background:${C.tint};font-family:${font};color:${C.text};
          display:flex;flex-direction:column;align-items:center;box-sizing:border-box;padding-top:96px">
          <div style="font-size:64px;font-weight:700;line-height:1.2;text-align:center;letter-spacing:-0.5px">
            ${l1}<br>${l2}</div>
          <img src="${dataUrl(path.join(rawDir, f))}" style="margin-top:72px;height:1500px;border-radius:44px;
            border:10px solid ${C.text};box-sizing:content-box">
        </div>`,
        1080,
        1920,
        `screenshot-${i + 1}.png`,
      );
    }
  } finally {
    await browser.close();
  }
}

if (process.argv.includes('--capture')) await capture();
await render();
