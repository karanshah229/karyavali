#!/usr/bin/env node
/**
 * Checks that the web app behaves like the phone where browsers differ (.ai/engineering/web-gaps.md):
 * Back, Escape, offline, uploads, crop, webcam, viewer, week start, titles, contacts, push.
 * karyavali-dev, test user 1; `npm run build:web` first, or --url for a deployed site.
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { launch, mobileRoot, serveDist, signIn, VIEWPORTS } from './test-tools/web.mjs';

const i = process.argv.indexOf('--url');
const only = process.argv.includes('--only')
  ? process.argv[process.argv.indexOf('--only') + 1].split(',')
  : null;
const server = i > 0 ? { url: process.argv[i + 1], close() {} } : await serveDist();
const out = path.join(mobileRoot, 'web-artifacts', 'gaps');
mkdirSync(out, { recursive: true });
const asset = (name) => path.join(mobileRoot, 'assets/images', name);
const run = `g${Date.now().toString(36).slice(-4)}`;
const project = `Flow ${run}`;

const browser = await launch([
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  // Without this, Chrome on Windows can end the fake camera at once.
  '--disable-features=RunVideoCaptureServiceInBrowserProcess,MediaFoundationD3D11VideoCapture',
]);
const context = await browser.newContext({
  viewport: VIEWPORTS.wide,
  locale: 'en-IN',
  permissions: ['camera', 'notifications'],
});
context.setDefaultTimeout(12_000);
let page = await signIn(context, server.url, 1);
const errors = [];
const watch = (p) => p.on('pageerror', (e) => errors.push(e.message));
watch(page);
const visible = { visible: true };
const id = (testId) => page.getByTestId(testId).filter(visible);
const text = (value) => page.getByText(value, { exact: true }).filter(visible).first();
const dialogs = () => page.getByRole('dialog');
const goto = async (route, testId) => {
  await page.goto(server.url + route);
  await id(testId).first().waitFor();
  await page.waitForTimeout(900);
};
const gone = (locator) => locator.waitFor({ state: 'detached' });
let projectPath = '';
let taskPath = '';
let failed = 0;

async function check(name, fn) {
  const key = name.split(' ')[0];
  if (only && key !== 'setup' && key !== 'tidy' && !only.includes(key)) return;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    const shot = path.join(out, `FAILED-${key}.png`);
    await page.screenshot({ path: shot }).catch(() => undefined);
    console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 3).join('\n     ')}`);
  }
}

await check('setup project and task', async () => {
  await goto('/projects', 'projects.new-project');
  await id('projects.new-project').click();
  await id('new-project.name-input').fill(project);
  await id('new-project.create').click();
  await id('project.screen').waitFor();
  await page.getByRole('button', { name: 'New task' }).click();
  await id('task.title-input').fill('Gap task');
  await page.waitForTimeout(1800);
  await page.goBack();
  await page
    .getByRole('button', { name: /^Gap task/ })
    .filter(visible)
    .first()
    .click();
  await id('task.screen').waitFor();
  taskPath = new URL(page.url()).pathname;
  projectPath = taskPath.split('/task/')[0];
});

await check('W6 Back asks before dropping an unsaved project', async () => {
  await goto('/projects', 'projects.new-project');
  await id('projects.new-project').click();
  await id('new-project.name-input').fill('Unsaved');
  await page.goBack();
  await id('new-project.discard-confirm').waitFor();
  await id('new-project.discard-cancel').click();
  assert.equal(await id('new-project.name-input').inputValue(), 'Unsaved');
  await page.waitForTimeout(200);
  await page.goBack();
  await id('new-project.discard-confirm').click();
  await id('projects.new-project').waitFor();
});

await check('W7 Back closes a menu, then leaves the page', async () => {
  await goto('/projects', 'projects.new-project');
  await page.getByRole('button', { name: new RegExp(`^${project}`) }).click();
  await id('project.screen').waitFor();
  for (let n = 0; n < 2; n += 1) {
    await page.getByRole('button', { name: 'More', exact: true }).filter({ visible: true }).click();
    await dialogs().waitFor();
    if (n === 0) await page.goBack();
    else await page.keyboard.press('Escape');
    await gone(dialogs());
    assert.equal(new URL(page.url()).pathname, projectPath);
  }
  await page.goBack();
  await id('projects.new-project').waitFor();
});

await check('W9 week starts on Sunday in India', async () => {
  await goto(projectPath, 'project.screen');
  await page.getByRole('button', { name: 'More', exact: true }).filter({ visible: true }).click();
  await dialogs().getByText('Calendar', { exact: true }).click();
  const first = page
    .getByText(/^(Sun|Mon)$/)
    .filter(visible)
    .first();
  await first.waitFor();
  assert.equal(await first.innerText(), 'Sun');
});

await check('W14 Escape in the time box keeps the sheet open', async () => {
  await goto(taskPath, 'task.screen');
  await id('task.due-row').click();
  await id('date-picker.calendar').click();
  await page.locator('#karyavali-date-time-input').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#karyavali-date-time-input').count(), 0);
  assert.equal(await id('date-picker.sheet').count(), 1);
  // And Back closes only the date box.
  await id('date-picker.calendar').click();
  await page.locator('#karyavali-date-time-input').waitFor();
  await page.goBack();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#karyavali-date-time-input').count(), 0);
  assert.equal(await id('date-picker.sheet').count(), 1);
});

await check('W13 photo viewer: wheel, keys, fading bar', async () => {
  await goto(taskPath, 'task.screen');
  await id('task.add-details').click();
  await dialogs().getByText('Attachment', { exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await text('Choose photos').click();
  await (await chooser).setFiles([asset('splash-icon.png'), asset('icon.png')]);
  await id('media-preview.add').click();
  const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
  await tiles.nth(1).waitFor();
  await page.waitForTimeout(5000);
  await tiles.first().click();
  await id('viewer.screen').waitFor();
  await page.waitForTimeout(800);
  const width = () =>
    page
      .locator('[data-testid="viewer.screen"] img')
      .last()
      .evaluate((e) => e.getBoundingClientRect().width);
  const before = await width();
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(500);
  assert.ok((await width()) > before * 1.5, 'wheel zooms');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  assert.equal(await id('viewer.counter').innerText(), '2 of 2');
  await page.waitForTimeout(3600);
  assert.equal(await id('viewer.counter').count(), 0, 'bar fades');
  await page.mouse.move(620, 420);
  await id('viewer.counter').waitFor();
  await page.goBack();
  await gone(page.getByTestId('viewer.screen'));
  assert.equal(new URL(page.url()).pathname, taskPath);
});

await check('W13b slideshow of photos and files: arrows, keys, file card (KD-33)', async () => {
  await goto(taskPath, 'task.screen');
  const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
  const count = await tiles.count();
  await id('task.attachment-add').click();
  const chooser = page.waitForEvent('filechooser');
  await text('Choose file').click();
  await (
    await chooser
  ).setFiles({ name: 'kd33-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('KD-33') });
  await tiles.nth(count).waitFor();
  await page.waitForTimeout(4000);
  // A file tile opens the viewer at its card, last of the slideshow.
  await tiles.nth(count).click();
  await id('viewer.file').waitFor();
  const total = count + 1;
  assert.equal(await id('viewer.counter').innerText(), `${total} of ${total}`);
  assert.equal(await id('viewer.next').getAttribute('aria-disabled'), 'true', 'next dimmed at end');
  await page.screenshot({ path: path.join(out, 'slideshow-file.png') });
  // The bars stay over a file.
  await page.waitForTimeout(3600);
  await id('viewer.counter').waitFor();
  await id('viewer.previous').click();
  assert.equal(await id('viewer.counter').innerText(), `${count} of ${total}`);
  assert.equal(await id('viewer.file').count(), 0, 'a photo before the file');
  await page.keyboard.press('ArrowRight');
  await id('viewer.file').waitFor();
  for (let n = 1; n < total; n += 1) await page.keyboard.press('ArrowLeft');
  assert.equal(await id('viewer.counter').innerText(), `1 of ${total}`);
  assert.equal(await id('viewer.previous').getAttribute('aria-disabled'), 'true');
  await id('viewer.next').click();
  assert.equal(await id('viewer.counter').innerText(), `2 of ${total}`);
  await page.goBack();
  await gone(page.getByTestId('viewer.screen'));
});

await check('W12 webcam photo', async () => {
  await goto(taskPath, 'task.screen');
  const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
  const count = await tiles.count();
  await id('task.attachment-add').click();
  await text('Take photo').click();
  const shoot = page.locator('dialog button', { hasText: 'Take photo' });
  await page.locator('dialog video').waitFor();
  await page.waitForTimeout(1200);
  const width = await page.locator('dialog video').evaluate((v) => v.videoWidth);
  assert.ok(width >= 320, `camera picture is ${width} px wide`);
  await page.screenshot({ path: path.join(out, 'webcam.png') });
  await shoot.click();
  await id('media-preview.add').click();
  await tiles.nth(count).waitFor();
});

await check('W8 profile photo is cropped, not squashed', async () => {
  await goto('/profile/edit', 'edit-profile.screen');
  // A wide test picture: left half red, right half blue.
  const wide = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 800, height: 200 });
    const g = c.getContext('2d');
    g.fillStyle = '#f00';
    g.fillRect(0, 0, 400, 200);
    g.fillStyle = '#00f';
    g.fillRect(400, 0, 400, 200);
    return c.toDataURL('image/png').split(',')[1];
  });
  await id('edit-profile.photo-button').click();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByText(/library|choose/i)
    .filter(visible)
    .first()
    .click();
  await (
    await chooser
  ).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide, 'base64') });
  const frame = page.locator('dialog [role=application]');
  await frame.waitFor();
  const box = await frame.boundingBox();
  assert.ok(Math.abs(box.width - box.height) < 1, 'square frame');
  const img = await frame.locator('img').boundingBox();
  assert.ok(Math.abs(img.width / img.height - 4) < 0.05, 'photo keeps its shape');
  await page.screenshot({ path: path.join(out, 'crop.png') });
  await page.locator('dialog button', { hasText: 'Cancel' }).click();
});

await check('W11 swiping an Inbox row marks it, without opening it', async () => {
  await goto('/inbox', 'inbox.screen');
  const row = page.locator('[data-testid^="inbox.row"]').filter(visible).first();
  await row.waitFor();
  const label = await row.getAttribute('aria-label');
  const box = await row.boundingBox();
  await page.mouse.move(box.x + 200, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 620, box.y + 22, { steps: 25 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  assert.equal(new URL(page.url()).pathname, '/inbox');
  const after = await row.getAttribute('aria-label');
  assert.notEqual(after.startsWith('Unread'), label.startsWith('Unread'));
});

await check('W4 a mobile browser offers its contact picker', async () => {
  await goto('/profile/people', 'people.add-by-phone');
  assert.equal(await id('people.pick-contacts').count(), 0, 'hidden where not supported');
  const phone = await context.newPage();
  await phone.addInitScript(() => {
    window.ContactsManager = class {};
    const select = async () => [{ name: ['Picked Person'], tel: ['90000 00009'] }];
    Object.defineProperty(navigator, 'contacts', { value: { select } });
  });
  await phone.goto(`${server.url}/profile/people`);
  await phone.getByTestId('people.pick-contacts').filter(visible).click();
  await phone
    .getByText(/^Picked/)
    .filter(visible)
    .first()
    .waitFor();
  await phone.close();
});

await check('W15 moves and counts are announced', async () => {
  await goto('/search', 'search.screen');
  await page.getByRole('textbox').first().fill('Gap task');
  await page.waitForFunction(() =>
    /\d/.test(document.querySelector('body > [role=status]')?.textContent ?? ''),
  );
});

await check('W21 tab titles name the screen', async () => {
  await goto(projectPath, 'project.screen');
  assert.equal(await page.title(), `${project} · Karyavali`);
  await goto(taskPath, 'task.screen');
  assert.equal(await page.title(), 'Gap task · Karyavali');
  await goto('/profile/language', 'language.screen').catch(() => page.waitForTimeout(1500));
  assert.match(await page.title(), /^Language · /);
});

await check('W19 "/" opens the last tab used', async () => {
  await goto('/projects', 'projects.new-project');
  await page.goto(server.url);
  await id('projects.new-project').waitFor();
});

await check('W17 task links are https', async () => {
  await goto(taskPath, 'task.screen');
  await page.getByRole('button', { name: /share/i }).filter(visible).first().click();
  await id('share.sheet').waitFor();
  await page
    .getByText(/show full/i)
    .filter(visible)
    .click({ timeout: 1500 })
    .catch(() => undefined);
  assert.match(
    await id('share.preview').innerText(),
    /https:\/\/karyavali-dev\.web\.app\/project\//,
  );
});

await check('W5 an upload continues after the tab was closed', async () => {
  await goto(taskPath, 'task.screen');
  const tiles = page.locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])');
  const count = await tiles.count();
  await context.route('https://firebasestorage.googleapis.com/**', (r) => r.abort());
  await id('task.attachment-add').click();
  const chooser = page.waitForEvent('filechooser');
  await text('Choose photos').click();
  await (await chooser).setFiles(asset('adaptive-icon.png'));
  await id('media-preview.add').click();
  await tiles.nth(count).waitFor();
  await page.waitForTimeout(2000);
  await page.close();
  await context.unroute('https://firebasestorage.googleapis.com/**');
  page = await context.newPage();
  watch(page);
  await goto(taskPath, 'task.screen');
  await page.waitForFunction(
    () =>
      Object.keys(
        JSON.parse(localStorage.getItem('karyavali.attachment-outbox') ?? '{}').state?.entries ??
          {},
      ).length === 0,
    undefined,
    { timeout: 25_000 },
  );
  await page
    .locator('[data-testid^="task.attachment-"]:not([data-testid$="-add"])')
    .nth(count)
    .locator('img')
    .waitFor();
});

await check('W2 W3 opens offline, and a task made offline arrives', async () => {
  await goto(projectPath, 'project.screen');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForTimeout(1500);
  await page.close();
  await context.setOffline(true);
  page = await context.newPage();
  watch(page);
  await page.goto(server.url + projectPath);
  await id('project.screen').waitFor();
  await page.getByRole('button', { name: 'New task' }).click();
  await id('task.title-input').fill('Made offline');
  await page.waitForTimeout(2000);
  await page.goBack();
  await page
    .getByRole('button', { name: /^Made offline/ })
    .filter(visible)
    .first()
    .waitFor();
  await page.close();
  await context.setOffline(false);
  page = await context.newPage();
  watch(page);
  await goto(projectPath, 'project.screen');
  // The server numbers it once the write arrives.
  await page
    .getByRole('button', { name: /^Made offline\. [A-Z0-9]+-\d+/ })
    .filter(visible)
    .first()
    .waitFor({ timeout: 25_000 });
});

await check('tidy up', async () => {
  await goto('/projects', 'projects.new-project');
  await page.getByRole('button', { name: new RegExp(`^${project}`) }).click({ button: 'right' });
  await id('projects.menu-archive').click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /archive/i })
    .click();
  await gone(page.getByRole('button', { name: new RegExp(`^${project}`) }));
});

await browser.close();
server.close();
if (errors.length) console.log(`Page errors:\n${[...new Set(errors)].join('\n')}`);
console.log(failed || errors.length ? `[gaps-web] ${failed} failed` : '[gaps-web] all passed');
process.exit(failed || errors.length ? 1 : 0);
