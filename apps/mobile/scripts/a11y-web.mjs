#!/usr/bin/env node
/**
 * Accessibility check of the web app: axe-core (WCAG 2.2 A and AA) on every main screen and open
 * sheet, in light and dark, wide and narrow (also --sizes tablet,zoomed). No page may
 * scroll sideways. karyavali-dev only, test user 4 (the screen tour's
 * account, with the "Tour board" fixture). The Inbox screens get sample rows, which are deleted
 * again (test-tools/inbox.mjs: needs Application Default Credentials and `npm ci` in functions).
 *
 *   npm run build:web && npm run a11y:web
 *   npm run a11y:web -- --url https://karyavali-dev.web.app     a deployed site
 *   npm run a11y:web -- --only task,board --themes dark --sizes wide
 *
 * Exit 1 on any violation that is not in scripts/a11y-web-allowlist.json (each entry: rule,
 * optional screen, reason). Report and screenshots: web-artifacts/a11y/.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';

import { dragFiles } from './test-tools/drag.mjs';
import { fillInbox, FIRST_SAMPLE_ROW, SIXTH_SAMPLE_ROW } from './test-tools/inbox.mjs';
import { FAKE_MICROPHONE, firstUse, recordFor, startRecording } from './test-tools/voice.mjs';
import {
  failInbox,
  launch,
  mobileRoot,
  passSetup,
  resetSetup,
  serveDist,
  signIn,
  VIEWPORTS,
} from './test-tools/web.mjs';

const opt = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const only = opt('only')?.split(',');
const themes = (opt('themes') ?? 'light,dark').split(',');
const sizes = (opt('sizes') ?? 'wide,narrow').split(',');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const { allow } = JSON.parse(
  readFileSync(path.join(mobileRoot, 'scripts/a11y-web-allowlist.json'), 'utf8'),
);

const openTask = async (page) => {
  await page.goto(page.kv.project);
  await setView(page, 'List');
  await page.getByRole('button', { name: page.kv.task }).filter({ visible: true }).first().click();
  await page.getByTestId('task.screen').waitFor();
};
const setView = async (page, name) => {
  await page.getByRole('button', { name: 'More', exact: true }).filter({ visible: true }).click();
  await page.getByRole('dialog').getByText(name, { exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
};
const view = (name) => async (page) => {
  await page.goto(page.kv.project);
  await setView(page, name);
};
const route = (pathname) => (page) => page.goto(`${page.kv.url}${pathname}`);
const sub = (pathname) => (page) => page.goto(`${page.kv.project}${pathname}`);
/** Opens a sheet on top of another screen. */
const then = (open, name) => async (page) => {
  await open(page);
  // Visible: a tab that was open before keeps its own Filter in the page.
  await page.getByRole('button', { name }).filter({ visible: true }).first().click();
  await page.getByRole('dialog').first().waitFor();
};

/** "/" opens the tab used last, so My Tasks is chosen in the tab bar. */
const myTasks = async (page) => {
  await page.goto(page.kv.url);
  await page.getByRole('link', { name: 'My Tasks' }).filter({ visible: true }).first().click(); // The tab from before is gone, with its own Filter and Sort.
  await page.getByTestId('my-tasks.filter-button').filter({ visible: true }).waitFor();
};

/** KD-68: My Tasks in the view with this name; the browser remembers it for the next screens. */
const myTasksView = (name) => async (page) => {
  await myTasks(page);
  await page.getByTestId('my-tasks.more').filter({ visible: true }).click();
  await page.getByRole('dialog').getByText(name, { exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
};

/** KD-90: a Filter sheet with its Project choices open. */
const projectChoices = (open) => async (page) => {
  await then(open, /^Filter/)(page);
  await page.getByTestId('filters.projects').filter({ visible: true }).click();
  await page.locator('[data-testid^="filters.project-"]').first().waitFor();
};

/** O6 as a new account sees it; kept last in the list and answered after the round. */
const setup = (slide) => async (page) => {
  await resetSetup(page, { newAccount: true });
  await page.goto(page.kv.url);
  if (slide !== 'language') await page.getByTestId('setup.next').click();
  await page.getByTestId(`setup.${slide}`).waitFor();
};

/** Selecting (KD-57): narrow windows have no Select button, so the right-click menu starts it. */
const selecting = (name, count) => async (page) => {
  await view(name)(page);
  const tasks = page
    .locator(
      '[data-testid^="list-view.row-"], [data-testid^="board.card-"], [data-testid^="table.row-"]',
    )
    .filter({ visible: true });
  await tasks.first().click({ button: 'right' });
  await page.getByTestId('task-menu.select').click();
  await page.getByRole('dialog').first().waitFor({ state: 'detached' });
  if (count > 1 && (await tasks.count()) > 1) await tasks.nth(1).click();
  await page.getByTestId('bulk.count').filter({ visible: true }).waitFor();
};

/** Two tasks ticked in List, then an action of the bar or, where it has no place, of More. */
const selectingThen = async (page, action) => {
  await selecting('List', 2)(page);
  // The bar has more places once it knows its width.
  await page.waitForTimeout(300);
  const button = page.getByTestId(action).filter({ visible: true });
  if ((await button.count()) === 0)
    await page.getByTestId('bulk.more').filter({ visible: true }).click();
  await button.click();
};

/** Selecting in Archived or Deleted tasks (KD-58). */
const selectingIn = (list) => async (page) => {
  await sub(`/${list}`)(page);
  const rows = page.locator(`[data-testid^="${list}-tasks.row-"]`).filter({ visible: true });
  const empty = page.getByTestId(`${list}-tasks.empty-title`);
  await rows.first().or(empty).first().waitFor();
  if ((await rows.count()) === 0) return;
  await rows.first().click({ button: 'right' });
  await page.getByTestId(`${list}-tasks.menu-select`).click();
  await page.getByRole('dialog').first().waitFor({ state: 'detached' });
  await page.getByTestId('bulk.restore').filter({ visible: true }).waitFor();
};

/** KD-87: two photos chosen for a comment, in the preview. */
const previewPhoto = (more) => async (page) => {
  await openTask(page);
  const visible = (id) => page.getByTestId(id).filter({ visible: true });
  await visible('task.activity-comments').click();
  await visible('composer.attach').click();
  const chooser = page.waitForEvent('filechooser');
  await visible('composer.attach-photos').click();
  const photo = path.join(mobileRoot, 'maestro/fixtures/located-photo.jpg');
  await (await chooser).setFiles([photo, path.join(mobileRoot, 'assets/images/icon.png')]);
  await page.getByTestId('media-preview.photo').waitFor();
  await page.locator('[data-testid="media-preview.crop"]:not([aria-disabled="true"])').waitFor();
  await more?.(page);
};

/** KD-87: the voice recorder, from the comment field, with Chrome's fake microphone. */
const voiceRecorder =
  (more, { refused, first } = {}) =>
  async (page) => {
    await openTask(page);
    const visible = (id) => page.getByTestId(id).filter({ visible: true });
    await visible('task.activity-comments').click();
    if (refused)
      await page.evaluate(() => {
        navigator.permissions.query = async () => ({ state: 'denied' });
      });
    if (first) await firstUse(page);
    await visible('composer.record').click();
    await page.getByTestId('voice.sheet').waitFor();
    await more(page);
  };
const recordTwoSeconds = async (page) => {
  await startRecording(page);
  await recordFor(page, 2);
  await page.getByTestId('voice.stop').click();
  await page.getByTestId('voice.add').waitFor();
};

/** KD-104: the Inbox with the sample rows. */
const filledInbox = async (page) => {
  await route('/inbox')(page);
  // The browser remembers the filter of the screen before.
  await page.getByTestId('inbox.filter-all').filter({ visible: true }).click();
  await page.getByTestId(FIRST_SAMPLE_ROW).filter({ visible: true }).waitFor();
};

/** KD-87: a file dragged over the task or its comment field. It leaves again before the next screen. */
const dragging = (testId) => async (page) => {
  await openTask(page);
  const visible = (id) => page.getByTestId(id).filter({ visible: true });
  await visible('task.activity-comments').click();
  const drag = await dragFiles(page, [path.join(mobileRoot, 'assets/images/icon.png')]);
  await drag.over(visible(testId));
  await visible('task.attachments-drop').waitFor();
  page.kv.after = () => drag.cancel();
};

const SCREENS = {
  'my-tasks': myTasksView('List'),
  'my-tasks-filter': then(myTasks, /^Filter/),
  'my-tasks-filter-project': projectChoices(myTasks),
  'my-tasks-sort': then(myTasks, /^Sort/),
  // KD-68: the View menu, the Board, and selecting on it.
  'my-tasks-view-menu': then(myTasks, 'More'),
  'my-tasks-board': myTasksView('Board'),
  'my-tasks-board-select': async (page) => {
    await myTasksView('Board')(page);
    const cards = page.locator('[data-testid^="my-tasks.card-"]').filter({ visible: true });
    await cards.first().click({ button: 'right' });
    await page.getByTestId('task-menu.select').click();
    await page.getByRole('dialog').first().waitFor({ state: 'detached' });
    await page.getByTestId('bulk.count').filter({ visible: true }).waitFor();
  },
  // KD-68: the Table, its Sort sheet and its columns.
  'my-tasks-table': myTasksView('Table'),
  'my-tasks-table-sort': then(myTasksView('Table'), /^Sort/),
  'my-tasks-table-columns': then(myTasksView('Table'), 'Columns'),
  // KD-68: the Calendar, with the tasks without a date open under the day.
  'my-tasks-calendar': async (page) => {
    await myTasksView('Calendar')(page);
    await page.getByTestId('calendar.no-date').filter({ visible: true }).click();
  },
  projects: route('/projects'),
  'projects-filter': then(route('/projects'), /^Filter/),
  'projects-sort': then(route('/projects'), /^Sort/),
  'new-project': route('/new-project'),
  'archived-projects': route('/archived-projects'),
  search: route('/search'),
  'search-filter': then(route('/search'), /^Filter/),
  'search-filter-project': projectChoices(route('/search')),
  'search-sort': then(route('/search'), /^Sort/),
  // KD-104: filled; further down (older summaries, a long name); its menu; the other filter.
  inbox: filledInbox,
  'inbox-older': async (page) => {
    await filledInbox(page);
    await page.mouse.move(page.viewportSize().width / 2, page.viewportSize().height / 2);
    // Further down, rows are only made when they are near.
    const older = page.getByTestId('inbox.row-sample-10').filter({ visible: true });
    for (let i = 0; i < 30 && !(await older.count()); i += 1) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(150);
    }
    await older.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 250);
  },
  'inbox-menu': then(filledInbox, 'More'),
  // All of "For you", down to the first day.
  'inbox-for-you': async (page) => {
    await filledInbox(page);
    await page.getByTestId('inbox.show-more').filter({ visible: true }).click();
    await page.getByTestId(SIXTH_SAMPLE_ROW).filter({ visible: true }).scrollIntoViewIfNeeded();
  },
  'inbox-unread': async (page) => {
    await filledInbox(page);
    await page.getByTestId('inbox.filter-unread').filter({ visible: true }).click();
    await page.getByTestId(FIRST_SAMPLE_ROW).filter({ visible: true }).waitFor();
  },
  'inbox-mentions': async (page) => {
    await filledInbox(page);
    await page.getByTestId('inbox.filter-mentions').filter({ visible: true }).click();
    await page.getByTestId('inbox.row-sample-01').filter({ visible: true }).waitFor();
  },
  settings: route('/profile'),
  // KD-94: who approves in everything you own.
  'account-approver': then(route('/profile'), /^Approver/),
  // KD-101: where new tasks start.
  'default-project': then(route('/profile'), /^Default project/),
  // KD-98: "9 h ago" or "31 Dec 08:20".
  'time-style': then(route('/profile'), /^Show times as/),
  'edit-profile': route('/profile/edit'),
  appearance: route('/profile/appearance'),
  language: route('/profile/language'),
  people: route('/profile/people'),
  'add-person': route('/profile/add-person'),
  groups: route('/profile/groups'),
  notifications: route('/profile/notifications'),
  'import-export': route('/profile/import-export'),
  export: route('/profile/export'),
  import: route('/profile/import'),
  templates: route('/profile/share-templates'),
  about: route('/profile/about'),
  // KD-67: Android only; the dev web app shows its preview, with no real update.
  'update-ready': async (page) => {
    await route('/profile/about?preview=update-ready')(page);
    await page.getByTestId('update-ready.sheet').waitFor();
  },
  // KD-36 P17: the plan only (preview), and the typed confirmation; nothing is deleted.
  'delete-account': async (page) => {
    await route('/profile/delete-account')(page);
    await page.getByTestId('delete-account.stays').filter({ visible: true }).first().waitFor();
  },
  'delete-account-confirm': async (page) => {
    await route('/profile/delete-account')(page);
    await page.getByTestId('delete-account.stays').filter({ visible: true }).first().waitFor();
    await page.getByTestId('delete-account.continue').filter({ visible: true }).first().click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).first().waitFor();
  },
  list: view('List'),
  board: view('Board'),
  table: view('Table'),
  calendar: view('Calendar'),
  swimlanes: view('Swimlanes'),
  // KD-57 selecting: one per view, and the sheet with one ticked.
  'select-list': selecting('List', 2),
  'select-board': selecting('Board', 2),
  'select-table': selecting('Table', 2),
  'select-more': async (page) => {
    await selecting('List', 1)(page);
    await page.getByTestId('bulk.more').filter({ visible: true }).click();
    await page.getByRole('dialog').first().waitFor();
  },
  // KD-58: the Delete question.
  'select-delete': async (page) => {
    await selecting('List', 2)(page);
    await page.getByTestId('bulk.more').filter({ visible: true }).click();
    // With a single task on the board this is that task's own question.
    await page
      .getByTestId(/^(bulk|task-menu)\.delete$/)
      .filter({ visible: true })
      .click();
    await page.getByTestId(/^(bulk\.confirm|task-menu\.delete-confirm)$/).waitFor();
  },
  // KD-59: who to add to several tasks (with a single task on the board, its own picker).
  'select-assign': async (page) => {
    await selectingThen(page, 'bulk.assign');
    await page.getByTestId('people-picker.sheet').waitFor();
  },
  // KD-60: with a single task on the board these are its own pickers.
  'select-due': async (page) => {
    await selectingThen(page, 'bulk.due');
    await page.getByTestId('date-picker.sheet').waitFor();
  },
  'select-tags': async (page) => {
    await selectingThen(page, 'bulk.tags');
    await page.getByTestId('tag-picker.sheet').waitFor();
  },
  // KD-64: the file of the ticked tasks.
  'select-export': async (page) => {
    await selectingThen(page, 'bulk.export');
    await page.getByTestId('export.sheet').waitFor();
  },
  // KD-89: one WhatsApp message for the ticked tasks.
  'select-share': async (page) => {
    await selectingThen(page, 'bulk.share');
    await page.getByTestId('share.sheet').waitFor();
  },
  // KD-98: its templates (with a single task on the board, that task's own sheet).
  'select-share-template': async (page) => {
    await selectingThen(page, 'bulk.share');
    await page.getByTestId('share.template-row').click();
    await page.getByTestId('share.template-builtin-detailed').click();
  },
  'project-menu': then(view('List'), 'More'),
  'project-filter': then(view('List'), 'Filter'),
  'project-sort': then(view('List'), /^Sort/),
  'project-settings': sub('/settings'),
  // KD-41 J5a: the Default assignee menu.
  'project-default-assignee': then(sub('/settings'), /^Default assignee/),
  // KD-94: the Approver menu.
  'project-approver': then(sub('/settings'), /^Approver/),
  statuses: sub('/statuses'),
  tags: sub('/tags'),
  fields: sub('/fields'),
  rules: sub('/rules'),
  members: sub('/members'),
  'archived-tasks': sub('/archived'),
  'deleted-tasks': sub('/deleted'),
  // KD-58: selecting there (left as they are when the list is empty).
  'select-archived': selectingIn('archived'),
  'select-deleted': selectingIn('deleted'),
  'new-task': route('/project/new-task'),
  'new-task-project': then(route('/project/new-task'), /^Project:/),
  'new-task-add-details': then(route('/project/new-task'), 'Add details'),
  task: openTask,
  // Comments selected: the composer pinned at the bottom of the task page (KD-38).
  'task-comments': async (page) => {
    await openTask(page);
    await page.getByTestId('task.activity-comments').filter({ visible: true }).click();
    await page.getByTestId('composer.dock').filter({ visible: true }).waitFor();
  },
  'task-add-details': then(openTask, 'Add details'),
  'task-due': then(openTask, /^Due/),
  'task-repeat': then(openTask, /^Repeat/),
  'task-move': then(openTask, /^Project:/),
  // T9 notes editor with the Heading row (H1–H4) open (KD-11).
  'task-notes': async (page) => {
    await openTask(page);
    await page.getByTestId('task.description').filter({ visible: true }).click();
    await page.getByTestId('editor.heading').filter({ visible: true }).click();
    await page.getByTestId('editor.heading-levels').filter({ visible: true }).waitFor();
  },
  // KD-91: "Add a photo to finish". The task keeps "Needs a photo" for the next round.
  'task-photo': async (page) => {
    await openTask(page);
    const visible = (id) => page.getByTestId(id).filter({ visible: true });
    if ((await visible('photo.row').count()) === 0) {
      await visible('task.add-details').click();
      await visible('task.add-details-photo').click();
      await visible('photo.row').waitFor();
    }
    await visible('task.circle').click();
    await visible('photo.sheet').waitFor();
  },
  // KD-87: a photo in the preview before it is added, and its crop editor. Nothing is added.
  'photo-preview': previewPhoto(),
  'photo-crop': previewPhoto(async (page) => {
    await page.getByTestId('media-preview.crop').click();
    await page.getByTestId('crop-editor.screen').waitFor();
  }),
  // KD-87 slice 3: the drawing tools, with a mark of the kind chosen.
  'photo-draw': previewPhoto((page) => page.getByTestId('media-preview.tool-draw').click()),
  'photo-arrow': previewPhoto(async (page) => {
    await page.getByTestId('media-preview.tool-arrow').click();
    await page.getByTestId('mark-bar.add').click();
    await page.getByTestId('mark-bar.turn').waitFor();
  }),
  'photo-hide': previewPhoto(async (page) => {
    await page.getByTestId('media-preview.tool-hide').click();
    await page.getByTestId('mark-bar.add').click();
    await page.getByTestId('mark-bar.size-wider').waitFor();
  }),
  'photo-text': previewPhoto(async (page) => {
    await page.getByTestId('media-preview.tool-text').click();
    await page.getByTestId('mark-text.input').fill('Torn here');
  }),
  'photo-text-added': previewPhoto(async (page) => {
    await page.getByTestId('media-preview.tool-text').click();
    await page.getByTestId('mark-text.input').fill('Torn here');
    await page.getByTestId('mark-text.done').click();
    await page.getByTestId('mark-bar.edit-text').waitFor();
  }),
  // KD-87 slice 4: recording a voice note; on the task it is deleted again.
  'voice-ask': voiceRecorder((page) => page.getByTestId('voice.allow').waitFor(), { first: true }),
  'voice-refused': voiceRecorder(
    (page) =>
      page.getByTestId('voice.settings').or(page.getByText('Microphone is off')).first().waitFor(),
    { refused: true },
  ),
  'voice-recording': voiceRecorder(async (page) => {
    await startRecording(page);
    await recordFor(page, 2);
  }),
  'voice-delete': voiceRecorder(async (page) => {
    await startRecording(page);
    await recordFor(page, 1);
    await page.getByTestId('voice.delete').click();
    await page.getByTestId('voice.discard').waitFor();
  }),
  'voice-ready': voiceRecorder(recordTwoSeconds),
  'voice-composer': voiceRecorder(async (page) => {
    await recordTwoSeconds(page);
    await page.getByTestId('voice.add').click();
    await page.getByTestId('composer.attachment-0').filter({ visible: true }).waitFor();
  }),
  'voice-task': async (page) => {
    await openTask(page);
    const visible = (id) => page.getByTestId(id).filter({ visible: true });
    const rows = page.locator('[data-testid^="voice.row-"]').filter({ visible: true });
    if (await visible('task.attachment-add').count()) await visible('task.attachment-add').click();
    else {
      await visible('task.add-details').click();
      await page.getByRole('dialog').getByText('Attachment', { exact: true }).click();
    }
    await visible('task.attachment-add-voice').click();
    await recordTwoSeconds(page);
    await page.getByTestId('voice.add').click();
    await rows.first().waitFor();
    await rows.first().evaluate((row) => row.scrollIntoView({ block: 'center' }));
    page.kv.after = async () => {
      await rows.first().locator('[data-testid^="voice.more-"]').click();
      await visible('task.attachment-delete').click();
      await visible('task.attachment-delete-confirm').click();
      await rows.first().waitFor({ state: 'detached' });
    };
  },
  // KD-87: where a dragged file can be dropped.
  'drop-task': dragging('task.screen'),
  'drop-comment': dragging('composer.field'),
  // Last: these put the account back into first-time setup until the round ends.
  'setup-language': setup('language'),
  'setup-notifications': setup('notifications'),
};

/** KD-104: the Inbox of someone whose first load fails, in a browser that has nothing saved. */
const FAILING = {
  'inbox-loading': async (page) => {
    await route('/inbox')(page);
    await page.getByTestId('inbox.skeleton').filter({ visible: true }).waitFor();
  },
  'inbox-failed': async (page) => {
    await route('/inbox')(page);
    await page
      .getByTestId('inbox.cant-load')
      .filter({ visible: true })
      .waitFor({ timeout: 45_000 });
  },
};

const server = opt('url') ? { url: opt('url'), close() {} } : await serveDist();
const out = path.join(mobileRoot, 'web-artifacts', 'a11y');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const browser = await launch(FAKE_MICROPHONE);
const findings = [];
const failures = [];
let checked = 0;
let clearInbox;

async function check(page, screen, theme, size) {
  // A page just loaded is empty until the session is known, which can take longer than the wait below.
  await page.waitForFunction(() => document.body.innerText.trim() !== '');
  // Let data, fonts and the open animation settle.
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${screen}-${theme}-${size}.png`) });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 1)
    failures.push(`${screen} (${theme}, ${size}): ${overflow} px wider than the window`);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  checked += 1;
  for (const v of violations) {
    const reason = allow.find((a) => a.rule === v.id && (!a.screen || a.screen === screen))?.reason;
    findings.push({
      screen,
      theme,
      size,
      rule: v.id,
      impact: v.impact,
      help: v.help,
      allowed: reason ?? null,
      nodes: v.nodes.map((n) => ({
        html: n.html.slice(0, 220),
        target: n.target.join(' '),
        why: n.any.concat(n.all, n.none).map((c) => c.message)[0],
      })),
    });
  }
}

try {
  const context = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
  context.setDefaultTimeout(20_000);

  // Signed-out screens first.
  const guest = await context.newPage();
  for (const theme of themes)
    for (const size of sizes) {
      await guest.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await guest.setViewportSize(VIEWPORTS[size]);
      for (const [screen, pathname] of [
        ['welcome', '/'],
        ['phone', '/phone'],
      ]) {
        if (only && !only.includes(screen)) continue;
        await guest.goto(`${server.url}${pathname}`);
        await guest.getByRole('button').first().waitFor();
        await check(guest, screen, theme, size);
      }
    }
  await guest.close();

  const wants = (screen) => !only || only.includes(screen);
  if (Object.keys(SCREENS).some((s) => /^inbox/.test(s) && wants(s)))
    clearInbox = await fillInbox(4);
  const visit = async (page, screen, open, theme, size) => {
    try {
      await open(page);
      await check(page, screen, theme, size);
    } catch (error) {
      failures.push(`${screen} (${theme}, ${size}): ${error.message.split('\n')[0]}`);
      await page.screenshot({ path: path.join(out, `FAILED-${screen}-${theme}-${size}.png`) });
    }
    await page.kv?.after?.();
    if (page.kv) page.kv.after = undefined;
  };
  if (Object.keys(FAILING).some(wants)) {
    const other = await browser.newContext({ viewport: VIEWPORTS.wide, locale: 'en-GB' });
    other.setDefaultTimeout(20_000);
    await failInbox(other);
    const failing = await signIn(other, server.url, 4);
    failing.kv = { url: server.url };
    for (const theme of themes)
      for (const size of sizes) {
        await failing.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await failing.setViewportSize(VIEWPORTS[size]);
        for (const [screen, open] of Object.entries(FAILING))
          if (wants(screen)) await visit(failing, screen, open, theme, size);
      }
    await other.close();
  }

  const page = await signIn(context, server.url, 4);
  await page.getByRole('link', { name: 'Projects' }).click();
  // The newest: every full run of the tour's data steps leaves one.
  await page
    .getByRole('button', { name: /^Tour board/ })
    .first()
    .click();
  await page.waitForURL(/\/project\//);
  page.kv = {
    url: server.url,
    project: page.url().split('?')[0],
    task: opt('task') ?? /^Water the plants/,
  };

  for (const theme of themes)
    for (const size of sizes) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize(VIEWPORTS[size]);
      for (const [screen, open] of Object.entries(SCREENS)) {
        if (wants(screen)) await visit(page, screen, open, theme, size);
      }
      if (await page.getByTestId('setup.screen').isVisible()) await passSetup(page);
    }
} finally {
  await clearInbox?.();
  await browser.close();
  server.close();
}

writeFileSync(
  path.join(out, 'report.json'),
  JSON.stringify({ checked, failures, findings }, null, 2),
);
const open = findings.filter((f) => !f.allowed);
const byRule = {};
for (const f of open) (byRule[`${f.rule} (${f.impact})`] ??= []).push(f);
for (const [rule, list] of Object.entries(byRule)) {
  const nodes = list.reduce((n, f) => n + f.nodes.length, 0);
  console.log(
    `\n${rule}: ${nodes} element(s) on ${list.length} screen variant(s). ${list[0].help}`,
  );
  console.log(`  ${[...new Set(list.map((f) => f.screen))].join(', ')}`);
  const seen = new Set();
  for (const n of list.flatMap((f) => f.nodes)) {
    const key = n.html.replace(/r-[\w-]+|\s+/g, '').slice(0, 90);
    if (seen.has(key) || seen.size >= 4) continue;
    seen.add(key);
    console.log(`  - ${n.html}\n    ${n.why}`);
  }
}
for (const f of failures) console.log(`\nProblem: ${f}`);
console.log(
  `\n[a11y-web] ${checked} screen variants checked, ${open.length} violation(s), ${
    findings.length - open.length
  } allowed, ${failures.length} other problem(s). Report: ${path.join(out, 'report.json')}`,
);
process.exit(open.length || failures.length ? 1 : 0);
