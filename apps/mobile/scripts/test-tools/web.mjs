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

/** Opens `url` signed in as a dev test user; returns the page once My Tasks shows. */
export async function signIn(context, url, user = 1, { prompts = false } = {}) {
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
  await page.getByRole('link', { name: 'My Tasks' }).waitFor({ timeout: 45_000 });
  return page;
}
