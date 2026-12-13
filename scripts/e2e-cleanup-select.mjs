/**
 * Selection rules for scripts/e2e-cleanup.mjs (pure, unit-tested in e2e-cleanup.test.mjs).
 *
 * A project is e2e clutter only when ALL of these hold:
 * - it is not a Personal project;
 * - its owner and every member are e2e test users (pids resolved from the test phone numbers);
 * - its name is "<prefix> <RUN>", where <prefix> is a name the Maestro flows type before ${RUN}
 *   and <RUN> is the runner's 5-character base-36 run id (apps/mobile/scripts/test-tools/maestro.mjs);
 * - it was last updated at least `minAgeMs` ago (never touch a run that may still be going).
 */

export const RUN_ID = '[0-9a-z]{5}';

/** Prefixes typed before `${RUN}` in the Maestro yaml sources ("Offline ${RUN}" → "Offline"). */
export function runPrefixes(yamlSources) {
  const out = new Set();
  const re = /'([A-Z][A-Za-z ]*?) \$\{RUN\}'/g;
  for (const src of yamlSources) for (const m of src.matchAll(re)) out.add(m[1]);
  return [...out].sort();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Regex for "<prefix> <RUN>" names. */
export function runNamePattern(prefixes) {
  if (prefixes.length === 0) return /^(?!)$/;
  return new RegExp(`^(?:${prefixes.map(escapeRe).join('|')}) ${RUN_ID}$`);
}

/** Milliseconds of a Firestore Timestamp, a Date, a number or null. */
export function millisOf(t) {
  if (t == null) return null;
  if (typeof t === 'number') return t;
  if (t instanceof Date) return t.getTime();
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000;
  return null;
}

/**
 * Splits projects into `remove` and `keep` (each kept one with its reason).
 * `projects`: [{ id, name, personal, ownerId, memberIds, updatedAt }].
 */
export function selectProjects(projects, { testPids, prefixes, now, minAgeMs }) {
  const pids = new Set(testPids);
  const named = runNamePattern(prefixes);
  const remove = [];
  const keep = [];
  for (const p of projects) {
    const members = p.memberIds ?? [];
    const updated = millisOf(p.updatedAt);
    let reason = null;
    if (p.personal) reason = 'personal project';
    else if (!pids.has(p.ownerId)) reason = 'owner is not an e2e test user';
    else if (members.length === 0 || members.some((m) => !pids.has(m)))
      reason = 'has a member who is not an e2e test user';
    else if (typeof p.name !== 'string' || !named.test(p.name))
      reason = 'name is not "<flow prefix> <run id>"';
    else if (updated == null || now - updated < minAgeMs) reason = 'updated too recently';
    if (reason) keep.push({ id: p.id, name: p.name, reason });
    else remove.push({ id: p.id, name: p.name });
  }
  return { remove, keep };
}

/** User-owned rows (inbox, pins, saved filters) that point at a removed project. */
export function selectUserDocs(docs, removedProjectIds) {
  const ids = new Set(removedProjectIds);
  return docs.filter((d) => typeof d.projectId === 'string' && ids.has(d.projectId));
}

/** Parses argv; throws unless the project is exactly karyavali-dev. */
export function parseArgs(argv) {
  const opts = { project: null, delete: false, minAgeHours: 3 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--project') opts.project = argv[++i] ?? null;
    else if (a.startsWith('--project=')) opts.project = a.slice('--project='.length);
    else if (a === '--delete') opts.delete = true;
    else if (a === '--min-age-hours') opts.minAgeHours = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (opts.project !== 'karyavali-dev') {
    throw new Error('Refusing to run: pass --project karyavali-dev (the only allowed project).');
  }
  if (!Number.isFinite(opts.minAgeHours) || opts.minAgeHours < 1) {
    throw new Error('--min-age-hours must be at least 1.');
  }
  return opts;
}
