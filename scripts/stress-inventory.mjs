const API = 'http://localhost:4000/api';
const SKU = 'WIDGET-001';
const A = 'B-03-2';
const B = 'B-03-3';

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

const post = async (path, body) =>
  (await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body) })).status;
const get = async (path) => (await fetch(API + path, { headers })).json();

const total = async () => {
  const { data } = await get('/inventory/balances?search=B-03&pageSize=100');
  return data
    .filter((b) => b.item.sku === SKU && [A, B].includes(b.location.code))
    .reduce((sum, b) => sum + b.quantity, 0);
};

const before = await total();
await post('/inventory/adjust', {
  sku: SKU, locationCode: A, direction: 'increase', quantity: 100, reasonCode: 'INITIAL_LOAD',
});
const expected = before + 100;

const move = (from, to, quantity) =>
  post('/inventory/move', { sku: SKU, fromLocationCode: from, toLocationCode: to, quantity });

const jobs = [];
for (let i = 0; i < 20; i++) {
  jobs.push(move(A, B, 5)); // forward
  jobs.push(move(B, A, 3)); // and backward, at the same time
}
const statuses = await Promise.all(jobs);

const tally = {};
for (const s of statuses) tally[s] = (tally[s] ?? 0) + 1;
const serverErrors = statuses.filter((s) => s >= 500).length;

const after = await total();
const rec = await get('/inventory/reconcile');

console.log('Responses:', tally, '(201 = moved, 409 = not enough stock at that moment)');
console.log(`Stock across both locations: expected ${expected}, found ${after}`);
console.log(`Server errors: ${serverErrors}`);
console.log(`Reconcile: ${rec.ok ? 'ok' : 'MISMATCH'} (${rec.checked} balances checked)`);

const pass = serverErrors === 0 && after === expected && rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
