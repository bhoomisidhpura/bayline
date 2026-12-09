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
  fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body) }).then((r) => r.status);

const found = await get('/receiving/orders?search=PO-1044');
const poId = found.data[0].id;
const before = (await get(`/receiving/orders/${poId}`));
const line = before.lines.find((l) => l.item.sku === 'CABLE-USBC-1M');
const remaining = line.orderedQty - line.receivedQty;
if (remaining < UNIT) {
  console.log('PO-1044 is already received, so there is nothing left to test.');
  process.exit(0);
}

const dockQty = async () => {
  const r = await get('/inventory/balances?search=RCV-DOCK-02&pageSize=100');
  return r.data
    .filter((b) => b.item.sku === 'CABLE-USBC-1M' && b.location.code === 'RCV-DOCK-02')
    .reduce((n, b) => n + b.quantity, 0);
};

const allowed = Math.floor(remaining / UNIT);
const attempts = allowed + 10;
const stockBefore = await dockQty();

const statuses = await Promise.all(
  Array.from({ length: attempts }, () =>
    post(`/receiving/orders/${poId}/receive`, {
      locationCode: 'RCV-DOCK-02',
      lines: [{ lineId: line.id, quantity: UNIT }],
    }),
  ),
);

const tally = {};
for (const s of statuses) tally[s] = (tally[s] ?? 0) + 1;
const serverErrors = statuses.filter((s) => s >= 500).length;

const after = await get(`/receiving/orders/${poId}`);
const lineAfter = after.lines.find((l) => l.id === line.id);
const received = lineAfter.receivedQty - line.receivedQty;
const stockAfter = await dockQty();
const rec = await get('/inventory/reconcile');

console.log(`Fired ${attempts} receipts of ${UNIT}; room for ${allowed}.`);
console.log('Responses:', tally, '(201 = received, 409 = no room left)');
console.log(`Received on the order: ${received} (expected ${allowed * UNIT}). Order status: ${after.status}`);
console.log(`Stock added on the dock: ${stockAfter - stockBefore}`);
console.log(`Server errors: ${serverErrors}`);
console.log(`Reconcile: ${rec.ok ? 'ok' : 'MISMATCH'}`);

const pass =
  serverErrors === 0 &&
  (tally[201] ?? 0) === allowed &&
  received === allowed * UNIT &&
  stockAfter - stockBefore === received &&
  lineAfter.receivedQty <= lineAfter.orderedQty &&
  rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
