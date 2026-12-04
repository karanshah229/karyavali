/**
 * Hybrid flows: Maestro steps mixed with adb actions Maestro cannot do (long-press drag, network
 * off/on). Each lives in maestro/hybrid/<name>/ with a hybrid.mjs:
 *
 *   export default {
 *     name: 'Board drag',            // shown in the summary
 *     tags: ['m1', 'board'],
 *     emulatorOnly: false,           // true: reported as skipped on a physical phone
 *     async run(ctx) { ... throw to fail ... },
 *   };
 *
 * ctx: { adb, device, isEmulator, dir, maestro(file, extraVars), dump(), find(pred), center(node),
 *        waitFor(pred, ms), sleep(ms), log(...) }. Maestro steps are run with the same -e variables
 * as the flows (RUN, PHONE_1 …).
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { maestroDir, sleep } from './adb.mjs';
import { parseHierarchy, walk } from './a11y-checks.mjs';
import { flowVars, runMaestro } from './maestro.mjs';

export const HYBRID_DIR = join(maestroDir, 'hybrid');

export async function loadHybrids() {
  if (!existsSync(HYBRID_DIR)) return [];
  const out = [];
  for (const d of readdirSync(HYBRID_DIR, { withFileTypes: true })) {
    const file = join(HYBRID_DIR, d.name, 'hybrid.mjs');
    if (!d.isDirectory() || !existsSync(file)) continue;
    const mod = (await import(pathToFileURL(file).href)).default;
    out.push({ ...mod, id: d.name, dir: join(HYBRID_DIR, d.name) });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

const attr = (n, k) => n.attrs[k] ?? '';

export function makeCtx({ adb, device, isEmulator, dir, outDir }) {
  const ctx = {
    adb,
    device,
    isEmulator,
    dir,
    sleep,
    log: (...a) => console.log('   ', ...a),
    async maestro(file, extraVars = {}) {
      const r = await runMaestro({
        device,
        targets: [join(dir, file)],
        vars: flowVars(extraVars),
        outDir: join(outDir, file.replace(/\.ya?ml$/, '')),
        quiet: true,
      });
      if (r.status !== 0) {
        // State at the moment of failure: screenshot + uiautomator dump next to the Maestro output.
        const failDir = join(outDir, file.replace(/.ya?ml$/, ''));
        mkdirSync(failDir, { recursive: true });
        try {
          writeFileSync(join(failDir, 'failure.xml'), adb.dumpUi());
          writeFileSync(join(failDir, 'failure.png'), adb.screencap());
        } catch {
          /* best effort */
        }
        const why = r.out
          .split(/\r?\n/)
          .filter((l) => /FAILED|Assertion|not found|Error|\[guard\]/i.test(l))
          .slice(0, 4)
          .join(' | ');
        throw new Error(`${file} failed: ${why}`);
      }
    },
    /** All nodes of the current screen (uiautomator; only valid while Maestro is not running). */
    dump() {
      const xml = adb.dumpUi();
      return [...walk(parseHierarchy(xml))];
    },
    find(pred) {
      return ctx.dump().find(pred) ?? null;
    },
    byId: (re) => (n) => new RegExp(`^(?:${re})$`).test(attr(n, 'resource-id')),
    byText: (re) => (n) =>
      new RegExp(`^(?:${re})$`).test(attr(n, 'text')) ||
      new RegExp(`^(?:${re})$`).test(attr(n, 'content-desc')),
    center: (n) => ({
      x: Math.round((n.bounds.x0 + n.bounds.x1) / 2),
      y: Math.round((n.bounds.y0 + n.bounds.y1) / 2),
    }),
    async waitFor(pred, ms = 15000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const n = ctx.find(pred);
        if (n) return n;
        await sleep(1000);
      }
      return null;
    },
    /** Nearest ancestor (or self) matching pred. */
    ancestor(n, pred) {
      for (let p = n; p; p = p.parent) if (p.attrs && pred(p)) return p;
      return null;
    },
  };
  return ctx;
}
