// One command to get from a fresh clone to a working Bayline: pnpm bootstrap
// It is safe to run again at any time.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';

const say = (text) => console.log(`\n> ${text}`);
function stop(text) {
  console.error(`\nX ${text}`);
  process.exit(1);
}
function run(command, args, label) {
  const r = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: windows });
  if (r.status !== 0) {
    stop(`${label} failed. Fix the problem shown above, then run "pnpm bootstrap" again. It is safe to repeat.`);
  }
}
const inApi = (...cmd) => ['--filter', 'api', 'exec', 'dotenv', '-e', '../../.env', '--', ...cmd];

// 1. Node
const major = Number(process.versions.node.split('.')[0]);
if (major < 22) {
  stop(`Node 22 or newer is required (you have ${process.versions.node}). Install it from nodejs.org, or run "nvm use".`);
}

// 2. Docker
say('Checking that Docker is running');
const docker = spawnSync('docker', ['info'], { cwd: root, stdio: 'ignore', shell: windows });
if (docker.status !== 0) {
  stop('Docker is not running. Open Docker Desktop, wait until it says it is running, then try again.');
}

// 3. .env
say('Preparing .env');
const envPath = path.join(root, '.env');
if (existsSync(envPath)) {
  console.log('  Found an existing .env. Leaving it alone.');
} else {
  const example = readFileSync(path.join(root, '.env.example'), 'utf8');
  const secret = randomBytes(32).toString('hex');
  writeFileSync(envPath, example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`));
  console.log('  Created .env with a fresh JWT_SECRET.');
}
const password = /^SEED_ADMIN_PASSWORD=(.*)$/m.exec(readFileSync(envPath, 'utf8'))?.[1]?.trim() ?? '(see .env)';

// 4. Everything else
say('Installing dependencies');
run('pnpm', ['install'], 'Installing dependencies');

say('Starting PostgreSQL and Redis');
run('docker', ['compose', 'up', '-d', '--wait'], 'Starting the database containers');

say('Preparing the database');
run('pnpm', ['prisma:generate'], 'Generating the Prisma client');
run('pnpm', ['db:deploy'], 'Applying the database migrations');
run('pnpm', ['db:seed'], 'Seeding the base data');
run('pnpm', [...inApi('tsx', 'prisma/seed-demo-stock.ts')], 'Loading the demo stock');

console.log(`
Bayline is ready.

  Start it:    pnpm dev
  Then open:   http://localhost:5173
  Sign in:     admin@demo.test  /  ${password}

  Tip: with the app running, "pnpm demo:reset && pnpm demo:scenario" fills every screen with a guided story.
`);
