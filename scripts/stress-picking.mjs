const API = 'http://localhost:4000/api';
const SKU = 'WIDGET-001';
const QTY = 20;
const UNIT = 2;
const DEST = 'PACK-01';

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

const openTasks = async () => (await get(`/picking/tasks?status=open&order=${number}&pageSize=100`)).data;
const task = [...(await openTasks())].sort((a, b) => b.quantity - a.quantity)[0];
if (!task || task.quantity < UNIT * 2) {
  console.log('No pick task is big enough to test with.');
  process.exit(0);
}

const shelf = task.fromLocation.code;
const qtyAt = async (code) => {
  const r = await get(`/inventory/balances?search=${encodeURIComponent(code)}&pageSize=100`);
  return r.data
    .filter(
      (b) =>
        b.location.code === code &&
        b.item.sku === SKU &&
        b.lot === task.lot &&
        b.status === 'AVAILABLE',
    )
    .reduce((n, b) => n + b.quantity, 0);
};

const allowed = Math.floor(task.quantity / UNIT);
const attempts = allowed + 5;
const shelfBefore = await qtyAt(shelf);
const stageBefore = await qtyAt(DEST);

const results = await Promise.all(
  Array.from({ length: attempts }, () =>
    post(`/picking/tasks/${task.id}/complete`, { locationCode: DEST, quantity: UNIT }),
  ),
);
const tally = {};
for (const r of results) tally[r.status] = (tally[r.status] ?? 0) + 1;
const serverErrors = results.filter((r) => r.status >= 500).length;
const moved = (tally[201] ?? 0) * UNIT;

const shelfAfter = await qtyAt(shelf);
const stageAfter = await qtyAt(DEST);

for (const t of await openTasks()) {
  await post(`/picking/tasks/${t.id}/complete`, { locationCode: DEST, quantity: t.quantity });
}
const finalOrder = await get(`/orders/${orderId}`);
const check = await get('/orders/allocation-check');
const rec = await get('/inventory/reconcile');

console.log(`${number}: task T-${task.number}, ${task.quantity} x ${SKU}, ${shelf} -> ${DEST}`);
console.log(`Fired ${attempts} picks of ${UNIT}; room for ${allowed}.`);
console.log('Responses:', tally, '(201 = picked, 400/409 = nothing left on the task)');
console.log(`Moved ${moved}. Left ${shelf}: ${shelfBefore - shelfAfter}. Arrived at ${DEST}: ${stageAfter - stageBefore}`);
console.log(`Order status after finishing the rest: ${finalOrder.status}`);
console.log(`Server errors: ${serverErrors}`);
console.log(`Allocation check: ${check.ok ? 'ok' : 'MISMATCH'}`);
console.log(`Reconcile: ${rec.ok ? 'ok' : 'MISMATCH'}`);

const pass =
  serverErrors === 0 &&
  (tally[201] ?? 0) === allowed &&
  shelfBefore - shelfAfter === moved &&
  stageAfter - stageBefore === moved &&
  finalOrder.status === 'PICKED' &&
  check.ok &&
  rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
