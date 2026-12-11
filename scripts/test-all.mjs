// Runs every end-to-end check against a running API, starting from a clean demo state.
//
//   pnpm test:all                 resets the demo data (you type RESET to confirm), then runs everything
//   pnpm test:all --yes           the same, without asking
//   pnpm test:all --no-reset      runs on the current data (some checks may report "nothing to test")
//   pnpm test:all --only counts   runs one check, or several separated by commas
//   pnpm test:all --bail          stops at the first failure
//   pnpm test:all --list          shows the names of the checks
//
// The API must already be running on port 4000 (pnpm dev).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';

// Settings from the root .env (the file the API reads), without overriding anything already set.
const envFile = path.join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const PASS = /^PASS\s*$/m;
const steps = [
  { name: 'scenario', label: 'Guided demo scenario (the whole flow, end to end)', file: 'demo-scenario.mjs', marker: /Open the dashboard and refresh\./ },
  { name: 'inventory', label: 'Inventory ledger under concurrent moves', file: 'stress-inventory.mjs', marker: PASS },
  { name: 'receiving', label: 'Receiving: no over-receiving under races', file: 'stress-receiving.mjs', marker: PASS },
  { name: 'putaway', label: 'Putaway: no double put-away under races', file: 'stress-putaway.mjs', marker: PASS },
  { name: 'orders', label: 'Orders: no double-promised stock under races', file: 'stress-orders.mjs', marker: PASS },
  { name: 'picking', label: 'Picking: no double picks under races', file: 'stress-picking.mjs', marker: PASS },
  { name: 'packing', label: 'Packing: no over-packing under races', file: 'stress-packing.mjs', marker: PASS },
  { name: 'shipping', label: 'Shipping: no double shipping under races', file: 'stress-shipping.mjs', marker: PASS },
  { name: 'counts', label: 'Cycle counts: blind counting, review, adjustments', file: 'test-counts.mjs', marker: PASS },
  { name: 'admin', label: 'Partners, reason codes, users and roles', file: 'test-admin.mjs', marker: PASS },
  { name: 'dashboard', label: 'Dashboard numbers match every page', file: 'check-dashboard.mjs', marker: PASS },
];

const args = process.argv.slice(2).filter((a) => a !== '--');
const known = new Set(['--yes', '--no-reset', '--bail', '--list', '--only', '--help']);
const has = (name) => args.includes(`--${name}`);
const valueOf = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : (args[i + 1] ?? null);
};

function help() {
  console.log(
    [
      'Usage: pnpm test:all [--yes] [--no-reset] [--only name,name] [--bail] [--list]',
      '',
      '  --yes         do not ask before resetting the demo data (also implied when CI=true)',
      '  --no-reset    run on the current data instead of a fresh demo',
      '  --only        run only the named checks (see --list)',
      '  --bail        stop at the first failure',
      '  --list        show the names of the checks',
    ].join('\n'),
  );
}

const unknown = args.filter((a) => a.startsWith('--') && !known.has(a));
if (unknown.length > 0) {
  console.error(`Unknown option: ${unknown.join(', ')}\n`);
  help();
  process.exit(2);
}
if (has('help')) {
  help();
  process.exit(0);
}
if (has('list')) {
  for (const s of steps) console.log(`${s.name.padEnd(11)} ${s.label}`);
  process.exit(0);
}

const doReset = !has('no-reset');
const autoYes = has('yes') || process.env.CI === 'true' || process.env.CI === '1';

// Without a reset the guided scenario would refuse to run, so it is left out unless asked for by name.
let selected = steps.filter((s) => doReset || s.name !== 'scenario');
const only = valueOf('only');
if (only) {
  const names = only.split(',').map((n) => n.trim()).filter(Boolean);
  const bad = names.filter((n) => !steps.some((s) => s.name === n));
  if (bad.length > 0) {
    console.error(`Unknown check: ${bad.join(', ')}. Run with --list to see the names.`);
    process.exit(2);
  }
  selected = steps.filter((s) => names.includes(s.name));
}

async function apiIsHealthy() {
  try {
    const res = await fetch('http://localhost:4000/api/health');
    const body = await res.json();
    return body.status === 'ok' && body.database === 'up';
  } catch {
    return false;
  }
}

function runInherited(command, commandArgs, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, {
      cwd: root,
      stdio: 'inherit',
      shell: windows,
      env: { ...process.env, ...extraEnv },
    });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

function runScript(step) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    const child = spawn(process.execPath, [path.join(root, 'scripts', step.file)], {
      cwd: root,
      env: process.env,
    });
    child.stdout.on('data', (d) => {
      output += d;
      process.stdout.write(d);
    });
    child.stderr.on('data', (d) => {
      output += d;
      process.stderr.write(d);
    });
    child.on('error', () => resolve({ code: 1, output, ms: Date.now() - started }));
    child.on('close', (code) => resolve({ code: code ?? 1, output, ms: Date.now() - started }));
  });
}

// ---------- go ----------
if (!(await apiIsHealthy())) {
  console.error(
    'The API is not reachable on http://localhost:4000, or it cannot reach its database.\n' +
      'Start it in another terminal with "pnpm dev" (and make sure Docker is running), then try again.',
  );
  process.exit(2);
}

if (doReset) {
  console.log('Resetting the demo data first. This clears orders, tasks, shipments and stock.\n');
  const code = await runInherited('pnpm', ['demo:reset'], autoYes ? { DEMO_RESET_YES: '1' } : {});
  if (code !== 0) {
    console.error('\nThe reset did not happen, so no checks were run.');
    process.exit(1);
  }
}

const results = [];
for (const [i, step] of selected.entries()) {
  console.log(`\n==== [${i + 1}/${selected.length}] ${step.name}: ${step.label} ====\n`);
  const r = await runScript(step);

  let status = 'ok';
  let note = '';
  if (r.code !== 0) {
    status = 'FAIL';
  } else if (!step.marker.test(r.output)) {
    // Exited cleanly without reaching its final line: it found nothing to test and skipped itself.
    status = doReset ? 'FAIL' : 'SKIPPED';
    note = 'ended without its PASS line, so it did not run its checks';
  }
  if (note) console.log(`\n(${step.name} ${note})`);
  results.push({ name: step.name, status, ms: r.ms });
  if (status === 'FAIL' && has('bail')) break;
}

console.log('\n==== Summary ====\n');
for (const r of results) {
  console.log(`${r.status.padEnd(8)} ${r.name.padEnd(11)} ${(r.ms / 1000).toFixed(1)}s`);
}
const failed = results.filter((r) => r.status === 'FAIL').length;
const skipped = results.filter((r) => r.status === 'SKIPPED').length;

if (failed > 0) {
  console.log(`\n${failed} of ${results.length} checks failed. Scroll up to see which lines say FAIL.`);
  process.exit(1);
}
if (skipped > 0) {
  console.log(`\n${results.length - skipped} passed, ${skipped} skipped (they had nothing to test on this data). Run without --no-reset for a full run.`);
  process.exit(0);
}
console.log(`\nAll ${results.length} checks passed.`);
