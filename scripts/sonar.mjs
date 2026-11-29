#!/usr/bin/env node
// Local static analysis with SonarQube Community Build in Docker.
//
//   npm run sonar                 # start SonarQube if needed, scan, print the result
//   npm run sonar -- --coverage   # run each project's `coverage` script first (lcov)
//   npm run sonar -- --strict     # exit 1 when the quality gate fails
//   npm run sonar -- --stop       # stop the SonarQube container
//
// First run: waits for SonarQube, replaces the default admin password, creates the
// `karyavali` project and an analysis token. Both are stored in tools/sonarqube/.env
// (git-ignored) and never printed. Results: http://localhost:9000/dashboard?id=karyavali
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const composeFile = path.join(root, 'tools', 'sonarqube', 'docker-compose.yml');
const envFile = path.join(root, 'tools', 'sonarqube', '.env');
const PROJECT_KEY = 'karyavali';
const TOKEN_NAME = 'karyavali-local';
const flags = new Set(process.argv.slice(2));

// ---------------------------------------------------------------- env file

function readEnv() {
  if (!existsSync(envFile)) return {};
  return Object.fromEntries(
    readFileSync(envFile, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
}
function writeEnv(env) {
  const body = Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  writeFileSync(
    envFile,
    `# Local SonarQube credentials (git-ignored). Delete to reset.\n${body}\n`,
  );
}

const env = readEnv();
const port = process.env.SONAR_PORT ?? env.SONAR_PORT ?? '9000';
const host = `http://localhost:${port}`;

// ---------------------------------------------------------------- docker

// shell: true on Windows (for .cmd shims) needs args with spaces quoted.
const q = (a) => (isWin && /\s/.test(a) ? `"${a}"` : a);
const sh = (cmd, args, opts = {}) =>
  spawnSync(cmd, args.map(q), { encoding: 'utf8', shell: isWin, ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const compose = (...args) =>
  sh('docker', ['compose', '-f', composeFile, ...args], {
    stdio: 'inherit',
    env: { ...process.env, SONAR_PORT: port },
  });

async function ensureDocker() {
  if (sh('docker', ['info']).status === 0) return;
  const rdctl = sh('rdctl', ['version']);
  if (rdctl.status === 0) {
    console.log('Docker is not running; starting Rancher Desktop (rdctl start)...');
    sh('rdctl', ['start'], { stdio: 'inherit' });
    for (let i = 0; i < 60; i++) {
      await sleep(5000);
      if (sh('docker', ['info']).status === 0) return;
    }
  }
  console.error('Docker is not running. Start Docker Desktop / Rancher Desktop and retry.');
  process.exit(1);
}

// ---------------------------------------------------------------- web api

async function call(method, apiPath, { auth, form } = {}) {
  const headers = {};
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`;
  else if (auth)
    headers.Authorization = `Basic ${Buffer.from(`${auth.user}:${auth.pass}`).toString('base64')}`;
  let body;
  if (form) {
    body = new URLSearchParams(form);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${host}${apiPath}`, { method, headers, body });
      break;
    } catch (e) {
      // Stale keep-alive sockets after the long scan show up as "other side closed".
      if (attempt >= 3) throw e;
      await sleep(1000);
    }
  }
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON */
  }
  return { ok: res.ok, status: res.status, json };
}

async function waitUp() {
  process.stdout.write(`Waiting for SonarQube at ${host} `);
  for (let i = 0; i < 120; i++) {
    try {
      const r = await call('GET', '/api/system/status');
      if (r.json.status === 'UP') {
        console.log(' up');
        return;
      }
    } catch {
      /* not listening yet */
    }
    process.stdout.write('.');
    await sleep(5000);
  }
  console.error(
    '\nSonarQube did not come up in 10 minutes. See: docker logs karyavali-sonar-sonarqube-1',
  );
  process.exit(1);
}

function strongPassword() {
  // SonarQube requires 12+ chars with upper, lower, digit and special characters.
  return `Kv-${randomBytes(18).toString('base64url')}a1!`;
}

async function ensureAdmin() {
  if (env.SONAR_ADMIN_PASSWORD) {
    const r = await call('GET', '/api/authentication/validate', {
      auth: { user: 'admin', pass: env.SONAR_ADMIN_PASSWORD },
    });
    if (r.json.valid) return { user: 'admin', pass: env.SONAR_ADMIN_PASSWORD };
  }
  const pass = strongPassword();
  const r = await call('POST', '/api/users/change_password', {
    auth: { user: 'admin', pass: 'admin' },
    form: { login: 'admin', previousPassword: 'admin', password: pass },
  });
  if (!r.ok) {
    console.error(
      `Cannot log in as admin (HTTP ${r.status}). If you changed the password, put it in ${path.relative(root, envFile)} as SONAR_ADMIN_PASSWORD.`,
    );
    process.exit(1);
  }
  env.SONAR_ADMIN_PASSWORD = pass;
  writeEnv(env);
  console.log('Set a new admin password (stored in tools/sonarqube/.env).');
  return { user: 'admin', pass };
}

async function ensureProjectAndToken(admin) {
  const found = await call('GET', `/api/projects/search?projects=${PROJECT_KEY}`, { auth: admin });
  if (!found.json.components?.length) {
    const r = await call('POST', '/api/projects/create', {
      auth: admin,
      form: { project: PROJECT_KEY, name: 'Karyavali', mainBranch: 'main' },
    });
    if (!r.ok) throw new Error(`create project failed: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    console.log(`Created SonarQube project ${PROJECT_KEY}.`);
  }
  if (env.SONAR_TOKEN) {
    const v = await call('GET', '/api/authentication/validate', {
      auth: { token: env.SONAR_TOKEN },
    });
    if (v.json.valid) return env.SONAR_TOKEN;
  }
  await call('POST', '/api/user_tokens/revoke', { auth: admin, form: { name: TOKEN_NAME } });
  const t = await call('POST', '/api/user_tokens/generate', {
    auth: admin,
    form: { name: TOKEN_NAME, type: 'PROJECT_ANALYSIS_TOKEN', projectKey: PROJECT_KEY },
  });
  if (!t.ok) throw new Error(`token generation failed: HTTP ${t.status}`);
  env.SONAR_TOKEN = t.json.token;
  writeEnv(env);
  console.log('Generated an analysis token (stored in tools/sonarqube/.env).');
  return env.SONAR_TOKEN;
}

// ---------------------------------------------------------------- scan

function existingDirs(prop) {
  const props = readFileSync(path.join(root, 'sonar-project.properties'), 'utf8');
  const line = props.split(/\r?\n/).find((l) => l.startsWith(`${prop}=`));
  return (line?.slice(prop.length + 1) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((d) => d && existsSync(path.join(root, d)));
}

function scan(token) {
  const sources = existingDirs('sonar.sources');
  const tests = existingDirs('sonar.tests');
  if (!sources.length) {
    console.error('No source folders exist yet; nothing to analyse.');
    process.exit(1);
  }
  const pkg = createRequire(import.meta.url).resolve('sonarqube-scanner/package.json');
  const binRel = JSON.parse(readFileSync(pkg, 'utf8')).bin;
  const bin = path.join(
    path.dirname(pkg),
    typeof binRel === 'string' ? binRel : Object.values(binRel)[0],
  );
  const args = [
    bin,
    `-Dsonar.host.url=${host}`,
    `-Dsonar.sources=${sources.join(',')}`,
    ...(tests.length ? [`-Dsonar.tests=${tests.join(',')}`] : []),
  ];
  console.log(
    `Scanning sources: ${sources.join(', ')}${tests.length ? `; tests: ${tests.join(', ')}` : ''}`,
  );
  // The token goes through the environment, never the command line.
  const r = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, SONAR_TOKEN: token },
  });
  if (r.status !== 0) {
    console.error('sonar-scanner failed.');
    process.exit(r.status ?? 1);
  }
}

async function report(admin) {
  const taskFile = path.join(root, '.scannerwork', 'report-task.txt');
  const ceTaskId = existsSync(taskFile)
    ? readFileSync(taskFile, 'utf8')
        .match(/ceTaskId=(.+)/)?.[1]
        ?.trim()
    : undefined;
  if (ceTaskId) {
    for (let i = 0; i < 60; i++) {
      const t = await call('GET', `/api/ce/task?id=${ceTaskId}`, { auth: admin });
      const s = t.json.task?.status;
      if (s === 'SUCCESS') break;
      if (s === 'FAILED' || s === 'CANCELED') {
        console.error(`Background analysis ${s}: ${t.json.task?.errorMessage ?? ''}`);
        process.exit(1);
      }
      await sleep(2000);
    }
  }
  const gate = await call('GET', `/api/qualitygates/project_status?projectKey=${PROJECT_KEY}`, {
    auth: admin,
  });
  const metrics =
    'ncloc,bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density';
  const m = await call(
    'GET',
    `/api/measures/component?component=${PROJECT_KEY}&metricKeys=${metrics}`,
    {
      auth: admin,
    },
  );
  const status = gate.json.projectStatus?.status ?? 'UNKNOWN';
  console.log(`\nQuality gate: ${status}`);
  for (const x of m.json.component?.measures ?? [])
    console.log(`  ${x.metric.padEnd(26)} ${x.value}`);
  console.log(`Dashboard: ${host}/dashboard?id=${PROJECT_KEY}`);
  if (flags.has('--strict') && status !== 'OK') process.exit(1);
}

// ---------------------------------------------------------------- main

await ensureDocker();
if (flags.has('--stop')) {
  compose('stop');
  process.exit(0);
}
if (flags.has('--coverage')) {
  spawnSync(
    process.execPath,
    [path.join(root, 'scripts', 'run-all.mjs'), 'coverage', '--keep-going'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}
const running = sh('docker', [
  'compose',
  '-f',
  composeFile,
  'ps',
  '--status',
  'running',
  '-q',
]).stdout.trim();
if (!running) compose('up', '-d');
await waitUp();
const admin = await ensureAdmin();
const token = await ensureProjectAndToken(admin);
scan(token);
await report(admin);
