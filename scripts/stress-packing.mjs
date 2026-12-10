const API = 'http://localhost:4000/api';
const SKU = 'WIDGET-001';
const QTY = 20;
const UNIT = 2;
const STATION = 'PACK-01';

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

const call = async (method, path, body) => {
  const res = await fetch(API + path, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const get = (path) => call('GET', path).then((r) => r.body);
const post = (path, body) => call('POST', path, body);

const order = await post('/orders', { customerCode: 'ACME', lines: [{ sku: SKU, quantity: QTY }] });
if (order.status !== 201) {
  console.error('Could not create the test order:', order.status, order.body);
  process.exit(1);
}
const { id: orderId, number } = order.body;

const alloc = await post(`/orders/${orderId}/allocate`);
if (alloc.body.outstanding !== 0) {
  console.log(`Not enough free ${SKU} to test with. Cancelling the test order.`);
  await post(`/orders/${orderId}/cancel`);
  process.exit(0);
}
await post(`/orders/${orderId}/release`);

const picks = (await get(`/picking/tasks?status=open&order=${number}&pageSize=100`)).data;
for (const t of picks) {
  await post(`/picking/tasks/${t.id}/complete`, { locationCode: STATION, quantity: t.quantity });
}

const before = await get(`/packing/orders/${orderId}`);
if (before.status !== 'PICKED') {
  console.error(`Expected ${number} to be PICKED, but it is ${before.status}.`);
  process.exit(1);
}
const line = before.lines[0];

const allowed = QTY / UNIT;
const attempts = allowed + 5;
const results = await Promise.all(
  Array.from({ length: attempts }, () =>
    post(`/packing/orders/${orderId}/cartons`, {
      weightKg: 1,
      lines: [{ lineId: line.id, quantity: UNIT }],
    }),
  ),
);

const tally = {};
for (const r of results) tally[r.status] = (tally[r.status] ?? 0) + 1;
const serverErrors = results.filter((r) => r.status >= 500).length;

const after = await get(`/packing/orders/${orderId}`);
const packedLine = after.lines[0];
const numbers = after.cartons.map((c) => c.number).sort((a, b) => a - b);
const contents = after.cartons.reduce((n, c) => n + c.lines.reduce((m, l) => m + l.quantity, 0), 0);
const numbersOk = numbers.length === allowed && numbers.every((n, i) => n === i + 1);

const packing = await get('/packing/check');
const alloc2 = await get('/orders/allocation-check');
const rec = await get('/inventory/reconcile');

console.log(`${number}: ${QTY} x ${SKU}, fired ${attempts} cartons of ${UNIT}; room for ${allowed}.`);
console.log('Responses:', tally, '(201 = closed, 400/409 = nothing left to pack)');
console.log(`Packed on the line: ${packedLine.packedQty} of ${packedLine.orderedQty}; carton contents add up to ${contents}`);
console.log(`Cartons: ${numbers.length} (numbers ${numbers.join(',')}); order status ${after.status}`);
console.log(`Server errors: ${serverErrors}`);
console.log(`Packing check: ${packing.ok ? 'ok' : 'MISMATCH'}, allocation check: ${alloc2.ok ? 'ok' : 'MISMATCH'}, reconcile: ${rec.ok ? 'ok' : 'MISMATCH'}`);

const pass =
  serverErrors === 0 &&
  (tally[201] ?? 0) === allowed &&
  packedLine.packedQty === QTY &&
  contents === QTY &&
  numbersOk &&
  after.status === 'PACKED' &&
  packing.ok &&
  alloc2.ok &&
  rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
