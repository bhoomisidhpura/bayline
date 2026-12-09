const API = 'http://localhost:4000/api';
const UNIT = 10;

const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: 'admin@demo.test',
    password: process.env.SEED_ADMIN_PASSWORD ?? 'Bayline-Dev-123',
  }),
});
if (!login.ok) {
  console.error('Login failed. Is the API running?');
  process.exit(1);
}
const { accessToken } = await login.json();
const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
const get = (path) => fetch(API + path, { headers }).then((r) => r.json());
const post = (path, body) =>
  fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body ?? {}) }).then((r) => r.status);

await post('/putaway/generate');
const open = await get('/putaway/tasks?status=open&pageSize=60');
const task = open.data
  .filter((t) => t.suggestedLocation)
  .sort((a, b) => b.quantity - a.quantity)[0];
if (!task || task.quantity < UNIT * 2) {
  console.log('No open task is big enough to test. Receive more stock first.');
  process.exit(0);
}

const from = task.fromLocation.code;
const dest = task.suggestedLocation.code;
const qtyAt = async (code) => {
  const r = await get(`/inventory/balances?search=${encodeURIComponent(code)}&pageSize=100`);
  return r.data
    .filter(
      (b) =>
        b.location.code === code &&
        b.item.sku === task.item.sku &&
        b.lot === task.lot &&
        b.status === 'AVAILABLE',
    )
    .reduce((n, b) => n + b.quantity, 0);
};

const allowed = Math.floor(task.quantity / UNIT);
const attempts = allowed + 5;
const fromBefore = await qtyAt(from);
const destBefore = await qtyAt(dest);

const statuses = await Promise.all(
  Array.from({ length: attempts }, () =>
    post(`/putaway/tasks/${task.id}/complete`, { locationCode: dest, quantity: UNIT }),
  ),
);

const tally = {};
for (const s of statuses) tally[s] = (tally[s] ?? 0) + 1;
const serverErrors = statuses.filter((s) => s >= 500).length;
const moved = (tally[201] ?? 0) * UNIT;

const fromAfter = await qtyAt(from);
const destAfter = await qtyAt(dest);
const rec = await get('/inventory/reconcile');

console.log(`Task T-${task.number}: ${task.quantity} x ${task.item.sku}, ${from} -> ${dest}`);
console.log(`Fired ${attempts} completions of ${UNIT}; room for ${allowed}.`);
console.log('Responses:', tally, '(201 = moved, 400/409 = nothing left to move)');
console.log(`Moved ${moved}. Left ${from}: ${fromBefore - fromAfter}. Arrived at ${dest}: ${destAfter - destBefore}`);
console.log(`Server errors: ${serverErrors}`);
console.log(`Reconcile: ${rec.ok ? 'ok' : 'MISMATCH'}`);

const pass =
  serverErrors === 0 &&
  (tally[201] ?? 0) === allowed &&
  fromBefore - fromAfter === moved &&
  destAfter - destBefore === moved &&
  rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
