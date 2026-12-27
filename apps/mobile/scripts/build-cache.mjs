// Reuses results between local Android release builds (KD-69), for this project's builds only.
//
//   Gradle build cache   <cache folder>/gradle   compiled Kotlin/Java, resources, dex
//   ccache (optional)    <cache folder>/ccache   compiled C++ of the native libraries
//
// The cache folder is ~/.karyavali/build-cache (KARYAVALI_BUILD_CACHE_DIR), shared by all worktrees.
// It is safe to delete at any time. ccache is used when ~/.karyavali/tools/ccache/ccache(.exe)
// exists (or KARYAVALI_CCACHE points at one); without it the C++ code is compiled as before.
// KARYAVALI_BUILD_CACHE=off|gradle|ccache turns the caches off or keeps only one.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAX_GRADLE_BYTES = 5 * 2 ** 30;
const MAX_CCACHE_SIZE = '5G';

/**
 * Deletes the oldest files of a flat folder until it holds at most `maxBytes`. Gradle drops entries
 * it has not used for 7 days by itself, but has no size limit.
 */
export function pruneOldest(dir, maxBytes) {
  const files = readdirSync(dir, { withFileTypes: true })
    // Entries are named by their hash; leave Gradle's own lock and marker files alone.
    .filter((entry) => entry.isFile() && /^[0-9a-f]{32,}$/.test(entry.name))
    .map((entry) => {
      const file = path.join(dir, entry.name);
      const { size, mtimeMs } = statSync(file);
      return { file, size, mtimeMs };
    })
    .sort((a, b) => a.mtimeMs - b.mtimeMs);
  let total = files.reduce((sum, { size }) => sum + size, 0);
  let deleted = 0;
  for (const { file, size } of files) {
    if (total <= maxBytes) break;
    rmSync(file, { force: true });
    total -= size;
    deleted += 1;
  }
  return { bytes: total, deleted };
}

/**
 * Which caches this build uses: Gradle arguments, extra environment variables and a `report()` to
 * call after the build. Changes nothing outside the cache folder.
 */
export function buildCache({ repoRoot, env = process.env, log = () => {} }) {
  const mode = env.KARYAVALI_BUILD_CACHE || 'on';
  if (!['on', 'off', 'gradle', 'ccache'].includes(mode))
    throw new Error(`KARYAVALI_BUILD_CACHE=${mode}: use off, gradle or ccache, or leave it out.`);
  const home = path.join(os.homedir(), '.karyavali');
  const cacheDir = env.KARYAVALI_BUILD_CACHE_DIR || path.join(home, 'build-cache');
  const gradleArgs = [];
  const extraEnv = {};
  const reports = [];

  if (mode === 'on' || mode === 'gradle') {
    const dir = path.join(cacheDir, 'gradle');
    mkdirSync(dir, { recursive: true });
    const { deleted } = pruneOldest(dir, MAX_GRADLE_BYTES);
    if (deleted) log(`Gradle build cache was full: deleted the ${deleted} oldest results.`);
    gradleArgs.push('--build-cache');
    extraEnv.KARYAVALI_GRADLE_CACHE_DIR = dir;
    log(`Gradle build cache: ${dir}`);
  }

  if (mode === 'on' || mode === 'ccache') {
    const exe = process.platform === 'win32' ? 'ccache.exe' : 'ccache';
    const ccache = env.KARYAVALI_CCACHE || path.join(home, 'tools', 'ccache', exe);
    if (existsSync(ccache)) {
      const dir = path.join(cacheDir, 'ccache');
      mkdirSync(dir, { recursive: true });
      const statsLog = path.join(dir, `stats-${process.pid}.log`);
      const launcher = ccache.replace(/\\/g, '/');
      Object.assign(extraEnv, {
        // build-cache.init.gradle puts it in front of the compiler, per library.
        KARYAVALI_CCACHE_LAUNCHER: launcher,
        CCACHE_DIR: dir,
        CCACHE_MAXSIZE: MAX_CCACHE_SIZE,
        CCACHE_STATSLOG: statsLog,
        // Finds the included files in the compiler's own list: a miss costs less.
        CCACHE_DEPEND: '1',
        // Hits from another worktree: paths inside the repository count as relative.
        CCACHE_BASEDIR: repoRoot,
        CCACHE_NOHASHDIR: '1',
        // Precompiled headers (expo-modules-core); ccache manual,
        // "Precompiled headers", and expo-modules-core/android/cmake/pch-ccache.cmake.
        CCACHE_PCH_EXTSUM: '1',
        CCACHE_SLOPPINESS: 'pch_defines,time_macros,include_file_mtime,include_file_ctime',
      });
      log(`ccache: ${ccache}, results in ${dir}`);
      reports.push(() => {
        if (!existsSync(statsLog)) return log('ccache: no C++ files compiled.');
        const { stdout } = spawnSync(ccache, ['--show-log-stats'], {
          env: { ...env, ...extraEnv },
          encoding: 'utf8',
        });
        for (const line of (stdout ?? '').split(/\r?\n/).filter(Boolean)) log(`ccache: ${line}`);
        rmSync(statsLog, { force: true });
      });
    } else {
      log(`ccache not found at ${ccache}; C++ is compiled without it (apps/mobile/README.md).`);
    }
  }
  if (Object.keys(extraEnv).length)
    gradleArgs.push('--init-script', path.join(here, 'build-cache.init.gradle'));
  return { gradleArgs, env: extraEnv, report: () => reports.forEach((run) => run()) };
}

/** Parts of an Android build, first match wins. */
const PARTS = [
  ['cpp', /CMake|externalNative|[Pp]refab|Ndk/],
  ['js', /JsAndAssets/],
  ['shrink', /R8|[Ss]hrink|optimize\w*Resources|[Pp]roguard/i],
  [
    'package',
    /^:app:(package|sign|bundle|build\w*PreBundle|merge\w*NativeLibs|strip\w*|assemble|produce)/,
  ],
  ['dex', /[Dd]ex|desugar/],
  ['compile', /:(compile|kapt|ksp)\w*/],
];

/**
 * Per part: wall seconds (overlapping tasks counted once), work seconds (sum) and task results.
 * Input: the lines task-times.init.gradle writes.
 */
export function summarizeTasks(tsv) {
  const tasks = tsv
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [start, end, result, name] = line.split('\t');
      return { start: Number(start), end: Number(end), result, name };
    });
  const parts = {};
  const results = {};
  for (const task of tasks) {
    results[task.result] = (results[task.result] ?? 0) + 1;
    const part = PARTS.find(([, pattern]) => pattern.test(task.name))?.[0] ?? 'other';
    (parts[part] ??= []).push(task);
  }
  const summary = {};
  for (const [part, list] of Object.entries(parts)) {
    list.sort((a, b) => a.start - b.start);
    let wall = 0;
    let until = 0;
    for (const { start, end } of list) {
      wall += Math.max(0, end - Math.max(start, until));
      until = Math.max(until, end);
    }
    summary[part] = {
      wall: Math.round(wall / 1000),
      work: Math.round(list.reduce((sum, t) => sum + t.end - t.start, 0) / 1000),
    };
  }
  return { count: tasks.length, results, parts: summary };
}
