const API = 'http://localhost:4000/api';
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
const fatal = (message, extra) => {
  console.error(message, extra ?? '');
  process.exit(1);
};

// An order that is allocated, released, picked to the pack station and packed into one carton.
async function packedOrder(sku, quantity) {
  const created = await post('/orders', { customerCode: 'ACME', lines: [{ sku, quantity }] });
  if (created.status !== 201) fatal('Could not create an order:', created);
  const { id, number } = created.body;

  const alloc = await post(`/orders/${id}/allocate`);
  if (alloc.body.outstanding !== 0) {
    await post(`/orders/${id}/cancel`);
    return null;
  }
  await post(`/orders/${id}/release`);

  const tasks = (await get(`/picking/tasks?status=open&order=${number}&pageSize=100`)).data;
  for (const t of tasks) {
    await post(`/picking/tasks/${t.id}/complete`, { locationCode: STATION, quantity: t.quantity });
  }
  const detail = await get(`/packing/orders/${id}`);
  const carton = await post(`/packing/orders/${id}/cartons`, {
    weightKg: 1,
    lines: detail.lines.map((l) => ({ lineId: l.id, quantity: l.orderedQty })),
  });
  if (carton.status !== 201) fatal('Could not pack an order:', carton);
  return { id, number, quantity };
}

const stationQty = async (skus) => {
  const r = await get(`/inventory/balances?search=${STATION}&pageSize=100`);
  return r.data
    .filter((b) => b.location.code === STATION && skus.includes(b.item.sku))
    .reduce((n, b) => n + b.quantity, 0);
};
const freeDocks = async () =>
  (await get('/shipping/overview')).doors.filter((d) => !d.shipment).map((d) => d.code);

let docks = await freeDocks();
if (docks.length < 1) {
  console.log('No dock door is free. Ship or cancel an open shipment first.');
  process.exit(0);
}

// ---------- Race A: ship the same shipment 8 times at once ----------
const o1 = await packedOrder('WIDGET-001', 4);
const o2 = await packedOrder('TSHIRT-BLK-M', 6);
if (!o1 || !o2) {
  console.log('Not enough free stock to test with.');
  process.exit(0);
}

const made = await post('/shipping/shipments', { carrierCode: 'NORTHLINE', dockCode: docks[0] });
if (made.status !== 201) fatal('Could not create the shipment:', made);
const shipId = made.body.id;

for (const o of [o1, o2]) {
  const r = await post(`/shipping/shipments/${shipId}/orders`, { orderId: o.id });
  if (r.status !== 201) fatal('Could not add an order:', r);
}
const loaded = await get(`/shipping/shipments/${shipId}`);
for (const o of loaded.orders) {
  for (const c of o.cartons) {
    const r = await post(`/shipping/shipments/${shipId}/load`, { code: c.code });
    if (r.status !== 201) fatal('Could not load a carton:', r);
  }
}

const units = o1.quantity + o2.quantity;
const skus = ['WIDGET-001', 'TSHIRT-BLK-M'];
const before = await stationQty(skus);

const ships = await Promise.all(
  Array.from({ length: 8 }, () => post(`/shipping/shipments/${shipId}/ship`, { trackingRef: 'STRESS-1' })),
);
const shipTally = {};
for (const r of ships) shipTally[r.status] = (shipTally[r.status] ?? 0) + 1;
const shipErrors = ships.filter((r) => r.status >= 500).length;

const after = await stationQty(skus);
const finalShipment = await get(`/shipping/shipments/${shipId}`);
const o1Status = (await get(`/orders/${o1.id}`)).status;
const o2Status = (await get(`/orders/${o2.id}`)).status;

console.log(`Race A: ${units} units on ${loaded.number}, 8 simultaneous ship requests.`);
console.log('Responses:', shipTally, '(201 = shipped, 409 = already shipped)');
console.log(`Stock left the pack station: ${before - after} (expected ${units})`);
console.log(`Shipment ${finalShipment.status}; orders ${o1Status}, ${o2Status}`);

// ---------- Race B: add one order to two trucks at once ----------
docks = await freeDocks();
let raceB = { ran: false, ok: true, errors: 0 };
if (docks.length >= 2) {
  const o3 = await packedOrder('MUG-WHT', 2);
  if (o3) {
    const s1 = (await post('/shipping/shipments', { carrierCode: 'SWIFT', dockCode: docks[0] })).body.id;
    const s2 = (await post('/shipping/shipments', { carrierCode: 'HARBOR', dockCode: docks[1] })).body.id;
    const adds = await Promise.all([
      post(`/shipping/shipments/${s1}/orders`, { orderId: o3.id }),
      post(`/shipping/shipments/${s2}/orders`, { orderId: o3.id }),
    ]);
    const codes = adds.map((r) => r.status).sort();
    const onTrucks =
      (await get(`/shipping/shipments/${s1}`)).totals.orders + (await get(`/shipping/shipments/${s2}`)).totals.orders;
    await post(`/shipping/shipments/${s1}/cancel`);
    await post(`/shipping/shipments/${s2}/cancel`);

    raceB = {
      ran: true,
      ok: codes[0] === 201 && codes[1] === 409 && onTrucks === 1,
      errors: adds.filter((r) => r.status >= 500).length,
    };
    console.log(`Race B: ${o3.number} added to two trucks at once: responses ${codes.join(', ')}; on trucks: ${onTrucks}`);
  }
} else {
  console.log('Race B skipped (needs two free dock doors).');
}

const shipping = await get('/shipping/check');
const allocation = await get('/orders/allocation-check');
const packing = await get('/packing/check');
const rec = await get('/inventory/reconcile');

console.log(`Server errors: ${shipErrors + raceB.errors}`);
console.log(
  `Shipping check: ${shipping.ok ? 'ok' : 'MISMATCH'}, allocation check: ${allocation.ok ? 'ok' : 'MISMATCH'}, ` +
    `packing check: ${packing.ok ? 'ok' : 'MISMATCH'}, reconcile: ${rec.ok ? 'ok' : 'MISMATCH'}`,
);

const pass =
  shipErrors + raceB.errors === 0 &&
  (shipTally[201] ?? 0) === 1 &&
  (shipTally[409] ?? 0) === 7 &&
  before - after === units &&
  finalShipment.status === 'SHIPPED' &&
  o1Status === 'SHIPPED' &&
  o2Status === 'SHIPPED' &&
  raceB.ok &&
  shipping.ok &&
  allocation.ok &&
  packing.ok &&
  rec.ok;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
