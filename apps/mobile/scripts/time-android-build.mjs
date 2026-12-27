// Times one local Android build and saves the result as JSON (KD-69). It measures only: it never
// changes the build or uploads anything.
//
//   node scripts/time-android-build.mjs --label repeat-1 --out <dir> [--app <apps/mobile of another
//     worktree>] [--script build:android:prod:aab] [--gradle-home <dir>] [--temp <dir>] [--lock <file>]
//
// Writes <out>/<label>.json (updated every 10 s, so an interruption loses nothing), <label>.log
// (each line with its second) and <label>.tasks.tsv (every Gradle task with start, end, result).
// --lock: wait for this file to be free, hold it during the build, remove it afterwards.
// --gradle-home / --temp: empty folders for a build without caches (the shared ones stay as they are).
import { execFileSync, spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { summarizeTasks } from './build-cache.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { values: opt } = parseArgs({
  options: {
    label: { type: 'string' },
    out: { type: 'string' },
    app: { type: 'string', default: path.resolve(here, '..') },
    script: { type: 'string', default: 'build:android:prod:aab' },
    'gradle-home': { type: 'string' },
    temp: { type: 'string' },
    lock: { type: 'string' },
  },
});
if (!opt.label || !opt.out) {
  console.error('Usage: time-android-build.mjs --label <name> --out <dir> [...]');
  process.exit(1);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isWindows = process.platform === 'win32';
const outDir = path.resolve(opt.out);
mkdirSync(outDir, { recursive: true });
const file = (ext) => path.join(outDir, `${opt.label}.${ext}`);

/** Processor load in percent since the previous call. */
let lastCpu;
function cpuLoad() {
  const now = os.cpus().reduce(
    (sum, { times }) => {
      const total = times.user + times.nice + times.sys + times.idle + times.irq;
      return { idle: sum.idle + times.idle, total: sum.total + total };
    },
    { idle: 0, total: 0 },
  );
  const load = lastCpu
    ? Math.round(100 * (1 - (now.idle - lastCpu.idle) / Math.max(1, now.total - lastCpu.total)))
    : 0;
  lastCpu = now;
  return load;
}

/** Running java, node and compiler processes that are not ours. Command lines are never saved. */
function otherProcesses(ownPid) {
  if (!isWindows) return { gradle: 0, java: 0, node: 0, native: 0 };
  const script =
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|' +
    '$($_.Name)|$($_.CommandLine -match "Gradle(Wrapper)?Main|gradle-wrapper")" }';
  let rows;
  try {
    rows = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.split('|'));
  } catch {
    return null;
  }
  const parents = new Map(rows.map(([pid, parent]) => [pid, parent]));
  const isOwn = (pid) => {
    for (let at = pid, depth = 0; at && depth < 40; at = parents.get(at), depth += 1)
      if (at === String(ownPid)) return true;
    return false;
  };
  const count = { gradle: 0, java: 0, node: 0, native: 0 };
  for (const [pid, , name, gradle] of rows) {
    if (isOwn(pid)) continue;
    if (/^java/.test(name)) count[gradle === 'True' ? 'gradle' : 'java'] += 1;
    else if (/^node/.test(name)) count.node += 1;
    else if (/^(clang|ninja|cl\.)/.test(name)) count.native += 1;
  }
  return count;
}

async function takeLock(lock) {
  for (;;) {
    try {
      const text = `kd-69-fast-builds ${new Date().toISOString()} Android build ${opt.label}\n`;
      writeFileSync(lock, text, { flag: 'wx' });
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      console.log(`waiting for ${lock}`);
      await sleep(60_000);
    }
  }
}

/** Wait until no other Gradle build runs and the processor is mostly idle. */
async function waitForQuiet() {
  for (;;) {
    cpuLoad();
    await sleep(20_000);
    const load = cpuLoad();
    const others = otherProcesses(process.pid);
    if (load < 30 && !others?.native) return { load, others };
    console.log(`busy: processor ${load}%, others ${JSON.stringify(others)}`);
    await sleep(40_000);
  }
}

if (opt.lock) await takeLock(opt.lock);
const release = () => {
  if (opt.lock && existsSync(opt.lock) && /^kd-69/.test(readFileSync(opt.lock, 'utf8')))
    rmSync(opt.lock);
};
process.on('exit', release);

const before = await waitForQuiet();
const tasksFile = file('tasks.tsv');
writeFileSync(tasksFile, '');
writeFileSync(file('log'), '');
const env = {
  ...process.env,
  KARYAVALI_TASK_TIMES: tasksFile,
  KARYAVALI_GRADLE_ARGS: `--init-script ${path.join(here, 'task-times.init.gradle')}`,
};
if (opt['gradle-home']) env.GRADLE_USER_HOME = path.resolve(opt['gradle-home']);
if (opt.temp) env.TEMP = env.TMP = path.resolve(opt.temp);

const start = Date.now();
const result = {
  label: opt.label,
  command: `npm run ${opt.script}`,
  start: new Date(start).toISOString(),
  end: null,
  exitCode: null,
  seconds: null,
  before: { ...before, freeGB: +(os.freemem() / 2 ** 30).toFixed(1) },
  samples: [],
};
const save = () => writeFileSync(file('json'), `${JSON.stringify(result, null, 1)}\n`);
save();

const child = spawn('npm', ['run', opt.script], {
  cwd: path.resolve(opt.app),
  env,
  shell: isWindows,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const marks = {};
let rest = '';
function onOutput(chunk) {
  const lines = (rest + chunk).split(/\r?\n/);
  rest = lines.pop();
  const at = (Date.now() - start) / 1000;
  for (const line of lines) {
    if (line.includes('$ npx expo prebuild')) marks.prebuild = at;
    if (/\$ .*gradlew/.test(line)) marks.gradle = at;
    appendFileSync(file('log'), `${at.toFixed(1)}\t${line}\n`);
  }
}
child.stdout.setEncoding('utf8').on('data', onOutput);
child.stderr.setEncoding('utf8').on('data', onOutput);

let ticks = 0;
cpuLoad();
const timer = setInterval(() => {
  const sample = {
    at: Math.round((Date.now() - start) / 1000),
    load: cpuLoad(),
    freeGB: +(os.freemem() / 2 ** 30).toFixed(1),
  };
  if (ticks % 6 === 0) sample.others = otherProcesses(process.pid);
  ticks += 1;
  result.samples.push(sample);
  save();
}, 10_000);

const exitCode = await new Promise((resolve) => child.on('close', resolve));
clearInterval(timer);
result.end = new Date().toISOString();
result.exitCode = exitCode;
result.seconds = +((Date.now() - start) / 1000).toFixed(1);
result.prebuildSeconds = marks.gradle ? +(marks.gradle - (marks.prebuild ?? 0)).toFixed(1) : null;
result.gradleSeconds = marks.gradle ? +(result.seconds - marks.gradle).toFixed(1) : null;
if (statSync(tasksFile).size) result.tasks = summarizeTasks(readFileSync(tasksFile, 'utf8'));
const loads = result.samples.map((s) => s.load);
result.averageLoad = Math.round(loads.reduce((a, b) => a + b, 0) / Math.max(1, loads.length));
result.minFreeGB = Math.min(...result.samples.map((s) => s.freeGB));
result.maxOtherGradle = Math.max(0, ...result.samples.map((s) => s.others?.gradle ?? 0));
result.maxOtherNative = Math.max(0, ...result.samples.map((s) => s.others?.native ?? 0));
save();
console.log(
  `${opt.label}: exit ${exitCode}, ${result.seconds} s, prebuild ${result.prebuildSeconds} s, ` +
    `load ${result.averageLoad}%, least free memory ${result.minFreeGB} GB`,
);
release();
process.exit(exitCode ?? 1);
