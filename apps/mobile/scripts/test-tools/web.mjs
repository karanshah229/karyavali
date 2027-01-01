/**
 * Browser test helpers: serves dist/dev like Firebase Hosting does and drives the installed Chrome
 * (or Edge) with Playwright. karyavali-dev test numbers only (same variables as maestro.mjs).
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, firefox, webkit } from 'playwright-core';

export const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

/** Static server with the single-page fallback, on the port storage-cors/dev.json allows. */
export async function serveDist() {
  const root = path.join(mobileRoot, 'dist', 'dev');
  const index = path.join(root, 'index.html');
  if (!existsSync(index)) throw new Error('dist/dev is missing: run `npm run build:web` first.');
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.join(root, pathname);
    const found = file.startsWith(root) && existsSync(file) && statSync(file).isFile();
    const target = found ? file : index;
    res.setHeader('Content-Type', TYPES[path.extname(target)] ?? 'application/octet-stream');
    createReadStream(target).pipe(res);
  });
  await new Promise((resolve) =>
    server.listen(Number(process.env.KV_WEB_PORT ?? 8098), '127.0.0.1', resolve),
  );
  // `localhost`, not 127.0.0.1: Firebase Auth accepts only authorised domains.
  return { url: `http://localhost:${server.address().port}`, close: () => server.close() };
}

/**
 * KV_BROWSER=firefox or webkit (Safari's engine) runs the same checks there; install them once with
 * `npx playwright-core install firefox webkit`.
 */
export async function launch(args = []) {
  const other = { firefox, webkit }[process.env.KV_BROWSER];
  if (other) return other.launch({ headless: !process.env.KV_HEADED });
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args, headless: !process.env.KV_HEADED });
    } catch (error) {
      if (channel === 'msedge') throw error;
    }
  }
}

export const VIEWPORTS = {
  wide: { width: 1280, height: 800 },
  narrow: { width: 390, height: 844 },
  tablet: { width: 900, height: 700 },
  /** WCAG 1.4.10: 1280 px wide at 400 % zoom. */
  zoomed: { width: 320, height: 568 },
};

/** Goes past first-time setup (O6) with "Next" / "Not now", when it shows, to the app. */
export async function passSetup(page) {
  const app = page.getByRole('link', { name: 'My Tasks' });
  const onward = page.getByTestId(/^setup\.(next|not-now)$/);
  for (;;) {
    await app.or(onward).first().waitFor({ timeout: 45_000 });
    if (await app.isVisible()) return;
    await onward.click();
  }
}

/**
 * Makes this browser a new device for the signed-in person, or the first device of a new account:
 * the next page load starts with first-time setup.
 */
export async function resetSetup(page, { newAccount = false } = {}) {
  await page.evaluate(async (isNew) => {
    const request = (r) =>
      new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    const db = await request(indexedDB.open('firebaseLocalStorageDb'));
    const rows = await request(
      db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(),
    );
    db.close();
    const token = rows.map((r) => r.value?.stsTokenManager?.accessToken).find(Boolean);
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { pid } = JSON.parse(atob(payload));
    const state = { pendingFor: isNew ? pid : null, seen: [] };
    localStorage.setItem('karyavali.intro', JSON.stringify({ state, version: 0 }));
  }, newAccount);
}

/**
 * Opens `url` signed in as a dev test user; returns the page once My Tasks shows, or with
 * `setup: true` as soon as the code is accepted (first-time setup may be showing).
 */
export async function signIn(context, url, user = 1, { prompts = false, setup = false } = {}) {
  const config = JSON.parse(
    readFileSync(path.join(mobileRoot, 'firebase-config/dev/web.json'), 'utf8'),
  );
  if (config.projectId !== 'karyavali-dev') throw new Error('Browser tests run on dev only.');
  const phone = process.env[`KV_PHONE_${user}`] ?? `900000000${user}`;
  const code = process.env[`KV_CODE_${user}`] ?? process.env.KV_CODE ?? '123456';
  const page = await context.newPage();
  // The "Get notified?" card may come up at any time; tests about it pass `prompts: true`.
  if (!prompts)
    await page.addLocatorHandler(page.getByTestId('notify.priming-card'), () =>
      page.getByTestId('notify.priming-not-now').click(),
    );
  await page.goto(`${url}/phone`);
  await page.getByTestId('onboarding-phone.number-input').fill(phone);
  await page.getByTestId('onboarding-phone.continue').click();
  await page.getByTestId('onboarding-code.code-input').waitFor({ timeout: 30_000 });
  await page.getByTestId('onboarding-code.code-input').pressSequentially(code);
  if (!setup) await passSetup(page);
  return page;
}

/** Every message the page sends on Firestore's listen channel goes through `swap`. */
async function swapListens(context, swap) {
  const pattern = /Listen\/channel/;
  await context.route(pattern, (route) => {
    const body = route.request().method() === 'POST' ? route.request().postData() : null;
    if (!body) return route.continue();
    const form = new URLSearchParams(body);
    for (const [key, value] of [...form])
      if (key.endsWith('___data__')) form.set(key, JSON.stringify(swap(JSON.parse(value))));
    return route.continue({ postData: form.toString() });
  });
  return { release: () => context.unroute(pattern) };
}

/**
 * The Inbox cannot be loaded in this context (KD-104): its queries ask for an Inbox that is nobody's,
 * which the rules refuse. Call it before `signIn`; after `release()` a new try works.
 */
export function failInbox(context) {
  return swapListens(context, (m) => {
    const target = m.addTarget;
    if (target?.query?.structuredQuery?.from?.[0]?.collectionId !== 'inbox') return m;
    const parent = target.query.parent.replace(/people\/[^/]+$/, 'people/none');
    return { ...m, addTarget: { ...target, query: { ...target.query, parent } } };
  });
}

/**
 * Firestore never answers the lists of tasks (My Tasks, a project's tasks) in this context, as on a
 * very slow connection; everything else loads. Each of those queries is swapped for a document that
 * does not exist, under another target id. Call it before `signIn`. `release()` ends it for pages
 * loaded afterwards.
 */
export function holdTaskLists(context) {
  const OTHER = 1_000_000;
  const held = new Set();
  const isTaskList = (target) => {
    const q = target?.query?.structuredQuery;
    return q?.from?.[0]?.collectionId === 'tasks' && JSON.stringify(q).includes('"archived"');
  };
  const swap = (m) => {
    const t = m.addTarget;
    if (isTaskList(t)) {
      held.add(t.targetId);
      const documents = [`${m.database}/documents/none/none`];
      return { ...m, addTarget: { documents: { documents }, targetId: t.targetId + OTHER } };
    }
    return held.has(m.removeTarget) ? { ...m, removeTarget: m.removeTarget + OTHER } : m;
  };
  return swapListens(context, swap);
}
