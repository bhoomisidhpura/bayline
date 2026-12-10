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
const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

const call = async (method, path, body) => {
  const res = await fetch(API + path, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const get = (path) => call('GET', path);
const post = (path, body) => call('POST', path, body);

function must(res, what) {
  if (res.status < 200 || res.status >= 300) {
    console.error(`\nFailed: ${what} (HTTP ${res.status})`);
    console.error(JSON.stringify(res.body));
    process.exit(1);
  }
  return res.body;
}
const step = (text) => console.log('• ' + text);

// ---------- make sure we are starting from a fresh demo ----------
const shipments = must(await get('/shipping/shipments?status=all'), 'read shipments');
const po = must(await get('/receiving/orders?search=PO-1042'), 'read purchase orders').data.find((p) => p.number === 'PO-1042');
let fresh = shipments.data.length === 0 && po?.status === 'OPEN';
for (const no of ['SO-5001', 'SO-5002', 'SO-5003', 'SO-5004', 'SO-5005']) {
  const o = must(await get(`/orders?search=${no}`), 'read orders').data.find((x) => x.number === no);
  if (!o || o.status !== 'NEW') fresh = false;
}
if (!fresh) {
  console.log('The demo data is not in its starting state.\nRun  pnpm demo:reset  first, then run this again.');
  process.exit(1);
}

// ---------- helpers that use the real endpoints ----------
async function orderId(number) {
  const o = must(await get(`/orders?search=${number}`), `find ${number}`).data.find((x) => x.number === number);
  if (!o) {
    console.error(`Order ${number} not found.`);
    process.exit(1);
  }
  return o.id;
}

async function allocate(number, { full }) {
  const id = await orderId(number);
  const r = must(await post(`/orders/${id}/allocate`), `allocate ${number}`);
  if (full && r.outstanding > 0) {
    console.error(`${number} could not be fully allocated (${r.outstanding} units short). Run pnpm demo:reset and try again.`);
    process.exit(1);
  }
  return { id, ...r };
}

async function stage(number) {
  const { id } = await allocate(number, { full: true });
  must(await post(`/orders/${id}/release`), `release ${number}`);
  return id;
}

async function openPicks(number) {
  return must(await get(`/picking/tasks?status=open&order=${number}&pageSize=100`), `read pick tasks for ${number}`).data;
}

async function pickAll(number) {
  for (const t of await openPicks(number)) {
    must(await post(`/picking/tasks/${t.id}/complete`, { locationCode: 'PACK-01', quantity: t.quantity }), `pick ${t.item.sku}`);
  }
}

async function packAll(id, weightKg) {
  const d = must(await get(`/packing/orders/${id}`), 'read packing detail');
  must(
    await post(`/packing/orders/${id}/cartons`, {
      weightKg,
      lines: d.lines.map((l) => ({ lineId: l.id, quantity: l.orderedQty })),
    }),
    'close carton',
  );
}

async function openShipment(carrierCode, dockCode, id) {
  const s = must(await post('/shipping/shipments', { carrierCode, dockCode }), `open shipment on ${dockCode}`);
  must(await post(`/shipping/shipments/${s.id}/orders`, { orderId: id }), 'add order to shipment');
  const d = must(await get(`/shipping/shipments/${s.id}`), 'read shipment');
  for (const o of d.orders) {
    for (const c of o.cartons) must(await post(`/shipping/shipments/${s.id}/load`, { code: c.code }), `load ${c.code}`);
  }
  return s;
}

async function receive(poNumber, dock, sku, quantity, lot) {
  const found = must(await get(`/receiving/orders?search=${poNumber}`), 'find purchase order').data.find((p) => p.number === poNumber);
  const d = must(await get(`/receiving/orders/${found.id}`), 'read purchase order');
  const line = d.lines.find((l) => l.item.sku === sku);
  must(
    await post(`/receiving/orders/${found.id}/receive`, {
      locationCode: dock,
      lines: [{ lineId: line.id, quantity, lot: lot ?? '' }],
    }),
    `receive ${sku}`,
  );
}

// ---------- the story ----------
step('Receiving: PO-1042 arrives (72 widgets at dock 1, all 96 mugs at dock 2)');
await receive('PO-1042', 'RCV-DOCK-01', 'WIDGET-001', 72);
await receive('PO-1042', 'RCV-DOCK-02', 'MUG-WHT', 96);

step('Putaway: tasks are generated, the mugs are put away, the widgets stay open');
must(await post('/putaway/generate'), 'generate putaway tasks');
const putaway = must(await get('/putaway/tasks?status=open&pageSize=100'), 'read putaway tasks').data;
const mugs = putaway.find((t) => t.item.sku === 'MUG-WHT');
must(
  await post(`/putaway/tasks/${mugs.id}/complete`, {
    locationCode: mugs.suggestedLocation?.code ?? 'A-03-2',
    quantity: mugs.quantity,
  }),
  'put away mugs',
);

step('Receiving: 60 coffee arrive from PO-1043 and are left on the dock without a task');
await receive('PO-1043', 'RCV-DOCK-02', 'COFFEE-1KG', 60, 'LOT-NOV-A');

step('Shipping: SO-5006 goes all the way out on SH-801 (history)');
const created = must(await post('/orders', { customerCode: 'ORBIT', lines: [{ sku: 'WIDGET-001', quantity: 4 }] }), 'create SO-5006');
await stage(created.number);
await pickAll(created.number);
await packAll(created.id, 1.2);
const gone = await openShipment('NORTHLINE', 'SHIP-DOCK-01', created.id);
must(await post(`/shipping/shipments/${gone.id}/ship`, { trackingRef: 'BOL-DEMO-1' }), 'ship SO-5006');

step('Packing and loading: SO-5001 is packed and being loaded onto a truck at dock 2');
const so5001 = await stage('SO-5001');
await pickAll('SO-5001');
await packAll(so5001, 2.4);
await openShipment('SWIFT', 'SHIP-DOCK-02', so5001);

step('Picking: SO-5004 is half picked');
await stage('SO-5004');
const firstPick = (await openPicks('SO-5004'))[0];
must(await post(`/picking/tasks/${firstPick.id}/complete`, { locationCode: 'PACK-01', quantity: firstPick.quantity }), 'pick first line');

step('Released: SO-5003 is waiting to be picked');
await stage('SO-5003');

step('Allocated: SO-5002 has its stock reserved');
await allocate('SO-5002', { full: true });

step('Short: SO-5005 wants 600 bolts and only part of that is free');
const short = await allocate('SO-5005', { full: false });

const d = must(await get('/dashboard'), 'read the dashboard');
console.log('\nDone. The warehouse is now mid-flow:');
console.log(`  Orders by stage: ${Object.entries(d.flow.orders.byStatus).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v}`).join(', ')}`);
console.log(`  SO-5005 reserved ${short.allocatedNow} bolts, ${short.outstanding} short`);
console.log(`  Needs attention: ${d.flow.orders.late} late, ${d.flow.orders.short} short, ${d.flow.putaway.waitingUnits} units waiting on docks`);
console.log('Open the dashboard and refresh.');
