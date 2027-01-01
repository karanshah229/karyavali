/**
 * The screen tour: maestro/tour/steps/NN-<screen>.yaml run one by one. Each step leaves the app
 * on one key screen; after it Maestro has exited, so the screen can be captured with screencap
 * and uiautomator (uiautomator cannot dump while Maestro's driver is running).
 *
 * Steps depend on each other; the tour stops at the first failed step.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { adbBin, maestroDir } from './adb.mjs';
import { fillInbox } from './inbox.mjs';
import { runMaestro } from './maestro.mjs';

export const STEPS_DIR = join(maestroDir, 'tour', 'steps');

/** Step name → testID of the screen it must end on. */
export const SCREEN_IDS = {
  welcome: 'onboarding-welcome.screen',
  phone: 'onboarding-phone.screen',
  code: 'onboarding-code.screen',
  'profile-setup': 'onboarding-profile.screen',
  'setup-language': 'setup.language',
  'setup-contacts': 'setup.contacts',
  'setup-notifications': 'setup.notifications',
  'my-tasks': 'my-tasks.screen',
  projects: 'projects.screen',
  search: 'search.screen',
  profile: 'profile.screen',
  'edit-profile': 'edit-profile.screen',
  appearance: 'appearance.screen',
  people: 'people.screen',
  'add-person': 'add-person.screen',
  about: 'about.screen',
  // KD-36
  'delete-account': 'delete-account.screen',
  'delete-account-confirm': 'delete-account.input',
  // M1
  board: 'board.view',
  // KD-57: selecting tasks.
  'select-board': 'bulk.bar',
  'select-list': 'bulk.bar',
  'select-more': 'bulk.more-sheet',
  // KD-58: the question before deleting several.
  'select-delete': 'bulk.confirm',
  // KD-59: who to add to several tasks.
  'select-assign': 'people-picker.sheet',
  // KD-60: the date of several tasks.
  'select-due': 'date-picker.sheet',
  // KD-63: copies of several tasks.
  'select-copy': 'bulk.copy-sheet',
  // KD-64: a file of several tasks.
  'select-export': 'export.sheet',
  // KD-89: one WhatsApp message for several tasks.
  'select-share': 'share.sheet',
  // KD-98: its templates.
  'select-share-template': 'share.sheet',
  list: 'list-view.view',
  filters: 'filters.sheet',
  'new-task-draft': 'new-task.screen',
  'project-settings': 'project-settings.screen',
  statuses: 'statuses.screen',
  'edit-status': 'edit-status.sheet',
  tags: 'tags.screen',
  'archived-tasks': 'archived-tasks.screen',
  'deleted-tasks': 'deleted-tasks.screen',
  // KD-58: selecting there, the bar with Restore.
  'select-deleted': 'bulk.bar',
  'new-project': 'new-project.screen',
  task: 'task.screen',
  // KD-4: the Add details menu, Tags first.
  'task-add-details': 'task.add-details-menu',
  // KD-86: the choices of the Repeat row.
  'task-repeat': 'repeat.screen',
  // KD-86: done, and when the next one appears.
  'task-next-repeat': 'task.next-repeat',
  'search-results': 'search.tasks-section',
  'my-tasks-list': 'my-tasks.list',
  // KD-77: a subtask seen through the task above it.
  'shared-subtask': 'task.parent-link',
  // KD-79: its project, for someone who only has tasks there.
  'shared-project': 'project.shared-list',
  // M2a
  members: 'members.screen',
  'people-picker': 'people-picker.sheet',
  'task-collab': 'task.screen',
  'add-relation': 'add-relation.sheet',
  // M2b, M3, M4
  'time-spent': 'time.sheet',
  table: 'table.view',
  calendar: 'calendar.view',
  swimlanes: 'project.screen',
  fields: 'fields.screen',
  rules: 'rules.screen',
  'edit-rule': 'edit-rule.screen',
  // KD-104: with sample rows (test-tools/inbox.mjs); its menu; older rows; Unread.
  inbox: 'inbox.screen',
  'inbox-menu': 'inbox.settings',
  'inbox-older': 'inbox.screen',
  'inbox-unread': 'inbox.screen',
  notifications: 'notifications.screen',
  'import-export': 'import-export.screen',
  groups: 'groups.screen',
  templates: 'templates.screen',
  // Wave 2 (D7/D8, D12/D13, F-4b, F-5d/e/f/k, F-6): bar sheets, project menu, new-task draft.
  'project-sort': 'sort.sheet',
  'project-menu': 'project.view-list',
  'saved-filters': 'filters.sheet',
  'new-task-created': 'new-task.screen',
  // KD-2: the Project row of a written task.
  'new-task-project': 'project-picker.sheet',
  'new-task-archived': 'new-task.archived-notice',
  'my-tasks-filters': 'my-tasks.filter-sheet',
  // KD-90: the Project choices, open.
  'my-tasks-filter-project': 'my-tasks.filter-sheet',
  'my-tasks-sort': 'sort.sheet',
  // KD-68: ⋯ "View", the Board with a column per project, the Table and the Calendar.
  'my-tasks-view-menu': 'my-tasks.menu',
  'my-tasks-board': 'my-tasks.board',
  'my-tasks-table': 'my-tasks.table',
  'my-tasks-calendar': 'my-tasks.calendar',
  'projects-filters': 'filters.sheet',
  'search-filters': 'filters.sheet',
  'search-filter-project': 'filters.sheet',
  // KD-67
  'update-ready': 'update-ready.sheet',
  // KD-87: voice notes.
  'voice-recorder': 'voice.sheet',
  'voice-ready': 'voice.add',
};

export function listSteps(only) {
  return readdirSync(STEPS_DIR)
    .filter((f) => /^\d+-.+\.ya?ml$/.test(f))
    .sort()
    .map((f) => ({
      file: join(STEPS_DIR, f),
      name: f.replace(/^\d+-/, '').replace(/\.ya?ml$/, ''),
    }))
    .filter((s) => !only || only.includes(s.name));
}

/**
 * Runs the tour. For each step that ends on its screen, saves <outDir>/<name>.png and .xml and
 * calls onScreen({ name, png, xml, file }). Returns { results: [{ name, status }], ok }.
 */
export async function runTour({ adb, device, outDir, label = '', onScreen, only }) {
  mkdirSync(outDir, { recursive: true });
  // App log while the tour runs (crashes, app deaths, JS errors), streamed because the phone's
  // log buffer only holds about a minute.
  const logcat = spawn(
    adbBin(),
    [
      '-s',
      device,
      'logcat',
      '-T',
      '1',
      '-v',
      'time',
      'ReactNativeJS:V',
      'ReactNative:V',
      'AndroidRuntime:E',
      'ActivityManager:I',
      'ActivityTaskManager:W',
      '*:S',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  logcat.stdout.pipe(createWriteStream(join(outDir, 'logcat.txt')));
  const inbox = { clear: null };
  try {
    return await tourSteps({ adb, device, outDir, label, onScreen, only, inbox });
  } finally {
    await inbox
      .clear?.()
      .catch((e) => console.warn(`[tour] sample Inbox not cleared: ${e.message}`));
    await new Promise((r) => setTimeout(r, 1000));
    logcat.kill();
  }
}

async function tourSteps({ adb, device, outDir, label, onScreen, only, inbox }) {
  const results = [];
  // KV_TOUR_STEPS=a,b runs only those steps (each must start from any screen, e.g. a new step).
  const steps = listSteps(
    process.env.KV_TOUR_STEPS?.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  let failed = false;
  for (const step of steps) {
    if (failed) {
      results.push({ name: step.name, status: 'not run' });
      continue;
    }
    // Without credentials the tour goes on with the rows that are there.
    if (/^inbox/.test(step.name) && !inbox.clear)
      inbox.clear = await fillInbox(4).catch((e) => {
        console.warn(`[tour] Inbox not filled: ${e.message}`);
        return null;
      });
    process.stdout.write(`[tour${label ? ` ${label}` : ''}] ${step.name} … `);
    const r = await runMaestro({
      device,
      targets: [step.file],
      outDir: join(outDir, 'maestro', step.name),
      quiet: true,
    });
    if (r.status !== 0) {
      failed = true;
      console.log('FAILED');
      writeFileSync(join(outDir, `${step.name}.maestro.log`), r.out);
      console.log(
        r.out
          .split(/\r?\n/)
          .filter((l) => /FAILED|Error|not found|Assertion/i.test(l))
          .slice(0, 6)
          .join('\n'),
      );
      results.push({ name: step.name, status: 'failed' });
      continue;
    }
    const xml = adb.dumpUi();
    const screenId = SCREEN_IDS[step.name];
    const onScreen_ = !screenId || !xml || xml.includes(`resource-id="${screenId}"`);
    if (!onScreen_) {
      console.log(`skipped (not on ${screenId})`);
      results.push({ name: step.name, status: 'skipped' });
      continue;
    }
    if (only && !only.includes(step.name)) {
      console.log('ok');
      results.push({ name: step.name, status: 'passed' });
      continue;
    }
    const png = adb.screencap();
    writeFileSync(join(outDir, `${step.name}.png`), png);
    if (xml) writeFileSync(join(outDir, `${step.name}.xml`), xml);
    if (!xml) console.log('(no uiautomator dump) ');
    await onScreen?.({ name: step.name, png, xml });
    console.log('ok');
    results.push({ name: step.name, status: 'passed' });
  }
  return { results, ok: !failed };
}
