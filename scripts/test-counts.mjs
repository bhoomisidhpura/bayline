const API = 'http://localhost:4000/api';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Bayline-Dev-123';
const LOC = 'B-03-1';
const NIL = '00000000-0000-4000-8000-000000000000';

async function login(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) {
    console.error(`Login failed for ${email}. Is the API running?`);
    process.exit(1);
  }
  return (await res.json()).accessToken;
}
const adminToken = await login('admin@demo.test');
const viewerToken = await login('viewer@demo.test');

const call = async (token, method, path, body) => {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const A = (m, p, b) => call(adminToken, m, p, b);
const V = (m, p, b) => call(viewerToken, m, p, b);

let total = 0;
let failed = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || detail === undefined ? '' : '  -> ' + JSON.stringify(detail)}`);
}
const http = (r, want, name) =>
  check(`${name} (HTTP ${want})`, r.status === want, { got: r.status, body: r.body });
function stop(message, detail) {
  console.error(message, detail ?? '');
  process.exit(1);
}

async function qty(sku, lot = '', status = 'AVAILABLE') {
  const r = await A('GET', `/inventory/balances?search=${LOC}&pageSize=100`);
  return r.body.data
    .filter((b) => b.location.code === LOC && b.item.sku === sku && b.lot === lot && b.status === status)
    .reduce((n, b) => n + b.quantity, 0);
}
async function setStock(sku, target) {
  const cur = await qty(sku);
  if (cur === target) return;
  const r = await A('POST', '/inventory/adjust', {
    sku,
    locationCode: LOC,
    direction: target > cur ? 'increase' : 'decrease',
    quantity: Math.abs(target - cur),
    reasonCode: 'COUNT_CORRECTION',
  });
  if (r.status !== 201) stop(`Could not set up ${sku} at ${LOC}:`, r.body);
}
const detail = async (id, who = A) => (await who('GET', `/counts/${id}`)).body;

// Counts every line at its current system quantity, except the ones in "overrides".
async function fillCounts(id, overrides = {}) {
  const d = await detail(id);
  const lines = [];
  for (const l of d.lines) {
    if (l.isExtra) continue; // found stock keeps the quantity that was entered
    const q = overrides[l.id] ?? (await qty(l.item.sku, l.lot, l.status));
    lines.push({ lineId: l.id, quantity: q });
  }
  return A('PUT', `/counts/${id}/lines`, { lines });
}

// ---------- setup ----------
const active = (await A('GET', '/counts?status=active')).body.data ?? [];
for (const c of active) {
  const d = await detail(c.id);
  if (d.locations?.includes(LOC)) await A('POST', `/counts/${c.id}/cancel`);
}
await setStock('WIDGET-002', 40);
await setStock('MUG-WHT', 0);
await setStock('BOLT-M8-50', 12); // a second line, so the "uncounted lines" check really runs

// ---------- creating ----------
let r = await A('POST', '/counts', { locationCodes: ['b-03-1'], note: 'Test count' });
http(r, 201, 'create a count (lowercase code is tidied up)');
const cid = r.body.id;
const number = r.body.number;
check('count number looks like CC-1001 or higher', /^CC-\d+$/.test(number ?? ''), number);

http(await A('POST', '/counts', { locationCodes: [LOC] }), 409, 'a second count on the same location is refused');
http(await A('POST', '/counts', { zoneCode: 'STO', locationCodes: [LOC] }), 400, 'a zone and locations together are refused');
http(await A('POST', '/counts', {}), 400, 'a count with no scope is refused');
http(await A('POST', '/counts', { locationCodes: ['NOPE-9'] }), 400, 'an unknown location is refused');

// ---------- counting ----------
let d = await detail(cid);
check('the count lists its location', d.locations?.includes(LOC), d.locations);
check('the sheet is blind while counting', d.lines.length > 0 && d.lines.every((l) => l.expectedQty === undefined), d.lines[0]);
const widget = d.lines.find((l) => l.item.sku === 'WIDGET-002');
if (!widget) stop('WIDGET-002 is not on the count sheet.', d.lines);
const others = d.lines.filter((l) => l.id !== widget.id);

http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: widget.id, quantity: -1 }] }), 400, 'a negative count is refused');
http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: NIL, quantity: 1 }] }), 400, 'a line from another count is refused');

http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: widget.id, quantity: 37 }] }), 200, 'save the widget count (37)');
if (others.length > 0) {
  http(await A('POST', `/counts/${cid}/submit`), 400, 'submitting with uncounted lines is refused');
} else {
  check('submit-with-gaps check skipped (only one line on the sheet)', true);
}

http(await A('POST', `/counts/${cid}/extra`, { sku: 'NOPE', locationCode: LOC, quantity: 1 }), 400, 'found stock with an unknown SKU is refused');
http(await A('POST', `/counts/${cid}/extra`, { sku: 'COFFEE-1KG', locationCode: LOC, quantity: 1 }), 400, 'found lot-tracked stock without a lot is refused');
http(await A('POST', `/counts/${cid}/extra`, { sku: 'LAPTOP-15', locationCode: LOC, quantity: 1 }), 400, 'found serial-tracked stock is refused');
http(await A('POST', `/counts/${cid}/extra`, { sku: 'MUG-WHT', locationCode: 'A-01-1', quantity: 1 }), 400, 'found stock at a location outside the count is refused');
http(await A('POST', `/counts/${cid}/extra`, { sku: 'mug-wht', locationCode: LOC, quantity: 5 }), 201, 'add 5 mugs found');
http(await A('POST', `/counts/${cid}/extra`, { sku: 'MUG-WHT', locationCode: LOC, quantity: 2 }), 409, 'adding the same found stock twice is refused');

http(await fillCounts(cid, { [widget.id]: 37 }), 200, 'save every other line at its system quantity');
d = await detail(cid);
const mug = d.lines.find((l) => l.item.sku === 'MUG-WHT');
check('the found line is flagged and counted', mug?.isExtra === true && mug?.countedQty === 5, mug);
// fillCounts overwrote the found line with the (zero) system quantity, so restore it.
http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: mug.id, quantity: 5 }] }), 200, 'set the found line back to 5');

// ---------- submitting and reviewing ----------
http(await A('POST', `/counts/${cid}/submit`), 201, 'submit the count');
d = await detail(cid);
const w = d.lines.find((l) => l.item.sku === 'WIDGET-002');
const m = d.lines.find((l) => l.item.sku === 'MUG-WHT');
check('reviewers see the widget variance (40 expected, 37 counted)', d.review && w.expectedQty === 40 && w.countedQty === 37 && w.variance === -3, w);
check('reviewers see the mug variance (0 expected, 5 counted)', m.expectedQty === 0 && m.countedQty === 5 && m.variance === 5, m);
check('totals count two variance lines', d.totals.varianceLines === 2 && d.totals.unitsUp === 5 && d.totals.unitsDown === 3, d.totals);

const vd = await detail(cid, V);
check('a viewer still cannot see system quantities', vd.review === false && vd.lines.every((l) => l.expectedQty === undefined), vd.lines?.[0]);
http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: w.id, quantity: 38 }] }), 409, 'counts cannot be edited after submitting');

// ---------- permissions ----------
http(await V('GET', '/counts'), 200, 'a viewer can list counts');
http(await V('POST', '/counts', { locationCodes: [LOC] }), 403, 'a viewer cannot create a count');
http(await V('POST', `/counts/${cid}/submit`), 403, 'a viewer cannot submit a count');
http(await V('POST', `/counts/${cid}/approve`, { reasonCode: 'COUNT_CORRECTION' }), 403, 'a viewer cannot approve a count');

// ---------- sending back, stale stock, approving ----------
http(await A('POST', `/counts/${cid}/reopen`), 201, 'send the count back for a recount');
d = await detail(cid);
check('the count is open again and blind again', d.status === 'OPEN' && d.lines.every((l) => l.expectedQty === undefined), d.status);
http(await A('PUT', `/counts/${cid}/lines`, { lines: [{ lineId: w.id, quantity: 38 }] }), 200, 'recount the widgets (38)');
http(await A('POST', `/counts/${cid}/submit`), 201, 'submit again');

http(
  await A('POST', '/inventory/adjust', { sku: 'WIDGET-002', locationCode: LOC, direction: 'increase', quantity: 1, reasonCode: 'FOUND' }),
  201,
  'stock moves while the count waits for review (+1 widget)',
);
r = await A('POST', `/counts/${cid}/approve`, { reasonCode: 'COUNT_CORRECTION' });
http(r, 409, 'approval is refused because the stock changed');
check('the refusal says the stock changed', (r.body.errors?.lines ?? []).some((x) => x.includes('changed')), r.body.errors);
check('nothing was adjusted by the refused approval', (await qty('WIDGET-002')) === 41 && (await qty('MUG-WHT')) === 0);

http(await A('POST', `/counts/${cid}/reopen`), 201, 'send it back again');
http(await A('POST', `/counts/${cid}/submit`), 201, 'submit again so the system quantity is refreshed');
http(await A('POST', `/counts/${cid}/approve`, { reasonCode: 'NO_SUCH_REASON' }), 400, 'an unknown reason is refused');

r = await A('POST', `/counts/${cid}/approve`, { reasonCode: 'count_correction' });
http(r, 201, 'approve the count');
check('two lines adjusted, 5 units up and 3 down', r.body.adjusted === 2 && r.body.unitsUp === 5 && r.body.unitsDown === 3, r.body);
check('widgets are now 38', (await qty('WIDGET-002')) === 38, await qty('WIDGET-002'));
check('mugs are now 5', (await qty('MUG-WHT')) === 5, await qty('MUG-WHT'));
http(await A('POST', `/counts/${cid}/approve`, { reasonCode: 'COUNT_CORRECTION' }), 409, 'approving twice is refused');
d = await detail(cid);
check('the count is completed', d.status === 'COMPLETED', d.status);

// ---------- cancelling ----------
r = await A('POST', '/counts', { locationCodes: [LOC] });
http(r, 201, 'a new count can start on the same location after completion');
http(await A('POST', `/counts/${r.body.id}/cancel`), 201, 'cancel a count');
http(await A('POST', `/counts/${r.body.id}/cancel`), 409, 'cancelling twice is refused');
check('the cancelled count says so', (await detail(r.body.id)).status === 'CANCELLED');

// ---------- race: approve the same count six times at once ----------
r = await A('POST', '/counts', { locationCodes: [LOC] });
http(r, 201, 'start a count for the race');
const rid = r.body.id;
const rd = await detail(rid);
const rw = rd.lines.find((l) => l.item.sku === 'WIDGET-002');
http(await fillCounts(rid, { [rw.id]: 30 }), 200, 'count the widgets as 30 and everything else as is');
http(await A('POST', `/counts/${rid}/submit`), 201, 'submit the race count');

const results = await Promise.all(
  Array.from({ length: 6 }, () => A('POST', `/counts/${rid}/approve`, { reasonCode: 'COUNT_CORRECTION' })),
);
const tally = {};
for (const x of results) tally[x.status] = (tally[x.status] ?? 0) + 1;
console.log('     responses:', tally);
check('exactly one approval succeeded', tally[201] === 1 && tally[409] === 5, tally);
check('no server errors', results.every((x) => x.status < 500), results.map((x) => x.status));
check('widgets are 30, so the adjustment ran only once', (await qty('WIDGET-002')) === 30, await qty('WIDGET-002'));

// ---------- the books still balance ----------
const cc = await A('GET', '/counts/check');
check('count adjustments add up to their variances', cc.body.ok === true, cc.body);
check('the ledger still reconciles', (await A('GET', '/inventory/reconcile')).body.ok === true);
check('reservations still add up', (await A('GET', '/orders/allocation-check')).body.ok === true);

console.log(`\n${total - failed} of ${total} checks passed.`);
console.log(failed === 0 ? 'PASS' : 'FAIL');
process.exit(failed === 0 ? 0 : 1);
