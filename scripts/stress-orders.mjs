const API = 'http://localhost:4000/api';
const SKU = 'WIDGET-002';
const COUNT = 12;
const QTY = 10;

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
const post = async (path, body) => {
  const res = await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const before = await get(`/orders/availability/${SKU}`);
console.log(`${SKU} before: on hand ${before.onHand}, reserved ${before.allocated}, free ${before.free}`);
if (before.free < 1) {
  console.log('Nothing is free to test with. Cancel some orders or add stock first.');
  process.exit(0);
}

const created = [];
for (let i = 0; i < COUNT; i++) {
  const r = await post('/orders', { customerCode: 'ACME', lines: [{ sku: SKU, quantity: QTY }] });
  if (r.status !== 201) {
    console.error('Could not create a test order:', r.status, r.body);
    process.exit(1);
  }
  created.push(r.body.id);
}

const results = await Promise.all(created.map((id) => post(`/orders/${id}/allocate`)));
const tally = {};
for (const r of results) tally[r.status] = (tally[r.status] ?? 0) + 1;
const serverErrors = results.filter((r) => r.status >= 500).length;
const reportedTotal = results.reduce((n, r) => n + (r.body.allocatedNow ?? 0), 0);

const during = await get(`/orders/availability/${SKU}`);
const check = await get('/orders/allocation-check');

const cancels = await Promise.all(created.map((id) => post(`/orders/${id}/cancel`)));
const after = await get(`/orders/availability/${SKU}`);

const wanted = COUNT * QTY;
const expected = Math.min(wanted, before.free);

console.log(`Allocated ${COUNT} orders of ${QTY} at once (${wanted} wanted, ${before.free} free).`);
console.log('Responses:', tally, '(201 = ok)');
console.log(`Reserved by these orders: ${during.allocated - before.allocated} (expected ${expected}); responses add up to ${reportedTotal}`);
console.log(`Reserved never exceeds stock on hand: ${during.allocated <= during.onHand}`);
console.log(`Allocation check: ${check.ok ? 'ok' : 'MISMATCH'}`);
console.log(`After cancelling all: reserved ${after.allocated} (was ${before.allocated})`);
console.log(`Server errors: ${serverErrors}`);

const pass =
  serverErrors === 0 &&
  results.every((r) => r.status === 201) &&
  during.allocated - before.allocated === expected &&
  reportedTotal === expected &&
  during.allocated <= during.onHand &&
  check.ok &&
  cancels.every((c) => c.status === 201) &&
  after.allocated === before.allocated;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
