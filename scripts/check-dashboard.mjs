const API = 'http://localhost:4000/api';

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
const headers = { Authorization: `Bearer ${accessToken}` };
const get = (path) => fetch(API + path, { headers }).then((r) => r.json());

const results = [];
const check = (name, dashboard, page) => {
  const ok = dashboard === page;
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: dashboard ${dashboard}, page ${page}`);
};

const d = await get('/dashboard');

for (const s of ['NEW', 'ALLOCATED', 'RELEASED', 'PICKING', 'PICKED', 'PACKED', 'SHIPPED']) {
  check(`orders ${s}`, d.flow.orders.byStatus[s], (await get(`/orders?status=${s}&pageSize=1`)).total);
}
check('open purchase orders', d.flow.receiving.openOrders, (await get('/receiving/orders?status=active&pageSize=1')).total);

const put = await get('/putaway/summary');
check('putaway open tasks', d.flow.putaway.openTasks, put.open);
check('putaway open units', d.flow.putaway.openUnits, put.openUnits);
check('units waiting on docks', d.flow.putaway.waitingUnits, put.waiting);

const pick = (await get('/picking/overview')).summary;
check('picking open tasks', d.flow.picking.openTasks, pick.openTasks);
check('picking open units', d.flow.picking.openUnits, pick.openUnits);

check('orders to pack', d.flow.packing.waiting, (await get('/packing/queue')).summary.waiting);

const ship = (await get('/shipping/overview')).summary;
check('open shipments', d.flow.shipping.openShipments, ship.openShipments);
check('ready to ship', d.flow.shipping.readyOrders, ship.readyOrders);
check('shipments sent today', d.today.shipmentsShipped, ship.shippedToday);

async function stockQty(status) {
  let page = 1;
  let sum = 0;
  for (;;) {
    const r = await get(`/inventory/balances?status=${status}&pageSize=100&page=${page}`);
    sum += r.data.reduce((n, b) => n + b.quantity, 0);
    if (page * 100 >= r.total) break;
    page++;
  }
  return sum;
}
let total = 0;
for (const s of ['AVAILABLE', 'HOLD', 'DAMAGED', 'QUARANTINE']) {
  const q = await stockQty(s);
  total += q;
  check(`stock ${s}`, d.stock.byStatus[s], q);
}
check('stock on hand', d.stock.onHand, total);

const allocation = await get('/orders/allocation-check');
const rec = await get('/inventory/reconcile');
console.log(`${allocation.ok ? 'ok  ' : 'FAIL'} allocation check`);
console.log(`${rec.ok ? 'ok  ' : 'FAIL'} ledger reconcile`);

const pass = results.every(Boolean) && allocation.ok && rec.ok;
console.log(pass ? '\nPASS' : '\nFAIL');
process.exit(pass ? 0 : 1);
