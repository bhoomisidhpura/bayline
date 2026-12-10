const API = 'http://localhost:4000/api';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Bayline-Dev-123';
const run = Date.now().toString(36).toUpperCase();
const NIL = '00000000-0000-4000-8000-000000000000';

async function login(email, password = PASSWORD) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return { status: res.status, token: res.ok ? (await res.json()).accessToken : null };
}
const adminLogin = await login('admin@demo.test');
const viewerLogin = await login('viewer@demo.test');
if (!adminLogin.token || !viewerLogin.token) {
  console.error('Login failed. Is the API running, and did you run the seed in step 1?');
  process.exit(1);
}

const call = async (token, method, path, body) => {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const A = (m, p, b) => call(adminLogin.token, m, p, b);
const V = (m, p, b) => call(viewerLogin.token, m, p, b);

let total = 0;
let failed = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || detail === undefined ? '' : '  -> ' + JSON.stringify(detail)}`);
}
const http = (r, want, name) => check(`${name} (HTTP ${want})`, r.status === want, { got: r.status, body: r.body });
const tally = (rs) => rs.reduce((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});

// ================= partners =================
console.log('\n-- Partners --');
let r = await A('GET', '/partners/suppliers');
http(r, 200, 'list suppliers');
check('the demo suppliers are there', r.body.total >= 3 && r.body.data.some((s) => s.code === 'NORTHWIND'), r.body.total);
http(await A('GET', '/partners/widgets'), 404, 'an unknown partner type is refused');
http(await V('GET', '/partners/customers'), 200, 'a viewer can list customers');
http(await V('POST', '/partners/customers', { code: `ZZV${run}`, name: 'Nope' }), 403, 'a viewer cannot create one');

const sup = `ZZT${run}`;
r = await A('POST', '/partners/suppliers', { code: sup.toLowerCase(), name: 'Test Supplier' });
http(r, 201, 'create a supplier (lowercase code)');
check('the code was tidied to capitals', r.body.code === sup, r.body.code);
const supId = r.body.id;
r = await A('POST', '/partners/suppliers', { code: sup, name: 'Again' });
http(r, 409, 'the same code again is refused');
check('the error is under "code"', Array.isArray(r.body.errors?.code), r.body.errors);
http(await A('POST', '/partners/suppliers', { code: 'bad code!', name: 'X' }), 400, 'a code with spaces is refused');
http(await A('POST', '/partners/suppliers', { code: `ZZE${run}`, name: '  ' }), 400, 'an empty name is refused');

const cust = `ZZT${run}`;
r = await A('POST', '/partners/customers', { code: cust, name: 'Test Customer' });
http(r, 201, 'the same code is fine on a different list (customers)');
const custId = r.body.id;
r = await A('POST', '/partners/carriers', { code: cust, name: 'Test Carrier' });
http(r, 201, 'and on carriers');
const carrId = r.body.id;

r = await A('PUT', `/partners/suppliers/${supId}`, { name: 'Renamed Supplier', isActive: true });
check('rename a supplier', r.status === 200 && r.body.name === 'Renamed Supplier' && r.body.code === sup, r.body);
r = await A('GET', `/partners/suppliers?search=${run}`);
check('search by code finds exactly it', r.body.total === 1 && r.body.data[0].name === 'Renamed Supplier', r.body);
r = await A('GET', '/partners/suppliers?search=%25');
check('a typed % is a letter, not a wildcard', r.body.total === 0, r.body.total);
http(await A('PUT', `/partners/suppliers/${NIL}`, { name: 'Ghost', isActive: true }), 404, 'editing an unknown partner is refused');

http(await A('PUT', `/partners/customers/${custId}`, { name: 'Test Customer', isActive: false }), 200, 'switch the customer off');
r = await A('GET', `/partners/customers?status=inactive&search=${run}`);
check('it shows up under inactive', r.body.total === 1 && r.body.data[0].isActive === false, r.body);
r = await A('POST', '/orders', { customerCode: cust, lines: [{ sku: 'WIDGET-001', quantity: 1 }] });
http(r, 400, 'an inactive customer cannot be used on a new order');
check('the error is under customerCode', Array.isArray(r.body.errors?.customerCode), r.body.errors);

http(await A('PUT', `/partners/carriers/${carrId}`, { name: 'Test Carrier', isActive: false }), 200, 'switch the carrier off');
r = await A('POST', '/shipping/shipments', { carrierCode: cust, dockCode: 'SHIP-DOCK-04' });
http(r, 400, 'an inactive carrier cannot be used on a new shipment');
check('the error is under carrierCode', Array.isArray(r.body.errors?.carrierCode), r.body.errors);

const raceCode = `ZZR${run}`;
const race1 = await Promise.all(
  Array.from({ length: 6 }, () => A('POST', '/partners/suppliers', { code: raceCode, name: 'Race' })),
);
check('six simultaneous saves of one code: exactly one wins', tally(race1)[201] === 1 && tally(race1)[409] === 5, tally(race1));
check('no server errors in that race', race1.every((x) => x.status < 500), race1.map((x) => x.status));

// ================= reason codes =================
console.log('\n-- Reason codes --');
r = await A('GET', '/reasons');
http(r, 200, 'list reason codes');
const builtIn = r.body.data.filter((x) => x.system);
check('the eight built-in codes are marked', builtIn.length === 8, builtIn.length);
http(await V('GET', '/reasons'), 200, 'a viewer can list reason codes');
http(await V('POST', '/reasons', { code: 'ZZV', description: 'Nope' }), 403, 'a viewer cannot create one');

const rc = `ZZT_${run}`;
r = await A('POST', '/reasons', { code: rc.toLowerCase(), description: 'Test reason' });
http(r, 201, 'create a reason (lowercase code)');
check('the code was tidied to capitals', r.body.code === rc, r.body.code);
const rcId = r.body.id;
http(await A('POST', '/reasons', { code: rc, description: 'Again' }), 409, 'the same code again is refused');
http(await A('POST', '/reasons', { code: 'bad code', description: 'X' }), 400, 'a code with spaces is refused');
r = await A('GET', '/inventory/reasons');
check('the new reason is offered in the stock dialogs', r.body.some((x) => x.code === rc), r.body.length);

http(await A('PUT', `/reasons/${rcId}`, { description: 'Test reason, renamed', isActive: false }), 200, 'switch it off');
r = await A('GET', '/inventory/reasons');
check('a switched-off reason is no longer offered', !r.body.some((x) => x.code === rc));
r = await A('POST', '/inventory/adjust', { sku: 'WIDGET-001', locationCode: 'A-01-1', direction: 'increase', quantity: 1, reasonCode: rc });
http(r, 400, 'it cannot be used on an adjustment any more');
check('the error is under reasonCode', Array.isArray(r.body.errors?.reasonCode), r.body.errors);

const found = (await A('GET', '/reasons')).body.data.find((x) => x.code === 'FOUND');
r = await A('PUT', `/reasons/${found.id}`, { description: found.description, isActive: false });
http(r, 400, 'a built-in reason cannot be switched off');
check('the error is under isActive', Array.isArray(r.body.errors?.isActive), r.body.errors);
http(await A('PUT', `/reasons/${found.id}`, { description: found.description, isActive: true }), 200, 'a built-in reason can still be edited');

// ================= users =================
console.log('\n-- Users and roles --');
r = await A('GET', '/users');
http(r, 200, 'list users');
const demoAdmin = r.body.data.find((u) => u.email === 'admin@demo.test');
check('the demo admin is listed as an Admin', demoAdmin?.isAdmin === true && demoAdmin.roles.includes('Admin'), demoAdmin);
r = await A('GET', '/users/roles');
http(r, 200, 'list roles');
const names = r.body.roles.map((x) => x.name);
check('the four built-in roles come first, in order', JSON.stringify(names.slice(0, 4)) === JSON.stringify(['Admin', 'Supervisor', 'Operator', 'Viewer']), names);
check('Admin holds "*" and the catalog is returned', r.body.roles[0].permissions.includes('*') && r.body.catalog.length >= 15, r.body.catalog.length);
http(await V('GET', '/users'), 403, 'a viewer cannot list users');
http(await V('POST', '/users', { email: `v.${run}@demo.test`, firstName: 'A', lastName: 'B', password: 'Passw0rd!!Passw0rd', roles: ['Viewer'] }), 403, 'a viewer cannot create a user');

const email = `zzt.${run.toLowerCase()}@demo.test`;
const pw1 = 'Passw0rd!!one';
const pw2 = 'Passw0rd!!two';
const base = { email, firstName: 'Test', lastName: 'Person', password: pw1, roles: ['Operator'] };
r = await A('POST', '/users', { ...base, password: 'short' });
http(r, 400, 'a short password is refused');
check('the error is under password', Array.isArray(r.body.errors?.password), r.body.errors);
http(await A('POST', '/users', { ...base, password: 'x'.repeat(73) }), 400, 'a 73-character password is refused (bcrypt limit)');
http(await A('POST', '/users', { ...base, email: 'not-an-email' }), 400, 'a bad email is refused');
r = await A('POST', '/users', { ...base, roles: ['Wizard'] });
http(r, 400, 'an unknown role is refused');
check('the error is under roles', Array.isArray(r.body.errors?.roles), r.body.errors);
http(await A('POST', '/users', { ...base, roles: [] }), 400, 'no role at all is refused');

const raceUsers = await Promise.all(Array.from({ length: 6 }, () => A('POST', '/users', base)));
check('six simultaneous saves of one email: exactly one wins', tally(raceUsers)[201] === 1 && tally(raceUsers)[409] === 5, tally(raceUsers));
check('no server errors in that race', raceUsers.every((x) => x.status < 500), raceUsers.map((x) => x.status));
const newId = raceUsers.find((x) => x.status === 201)?.body.id;
if (!newId) {
  console.error('No test user was created, so the rest cannot run.');
  process.exit(1);
}
http(await A('POST', '/users', { ...base, email: email.toUpperCase() }), 409, 'the same email in capitals is also refused');

let t = await login(email, pw1);
check('the new user can sign in', t.status === 200, t.status);
const userToken = t.token;
const userCall = (m, p, b) => call(userToken, m, p, b);
let me = (await userCall('GET', '/auth/me')).body;
check('they are an Operator with task permissions', me.roles?.includes('Operator') && me.permissions.includes('tasks:execute'), me);
http(await userCall('GET', '/users'), 403, 'an Operator cannot list users');

const edit = (over) => ({ firstName: 'Test', lastName: 'Person', roles: ['Operator'], isActive: true, password: '', ...over });
http(await A('PUT', `/users/${newId}`, edit({ roles: ['Viewer'], lastName: 'Renamed' })), 200, 'change the role to Viewer and rename');
me = (await userCall('GET', '/auth/me')).body;
check('the change applies to the open session at once', me.roles?.length === 1 && me.roles[0] === 'Viewer' && me.lastName === 'Renamed', me);

r = await A('PUT', `/users/${newId}`, edit({ password: 'short' }));
http(r, 400, 'a short reset password is refused');
http(await A('PUT', `/users/${newId}`, edit({ password: pw2 })), 200, 'reset the password');
check('the old password no longer works', (await login(email, pw1)).status === 401);
check('the new password works', (await login(email, pw2)).status === 200);

const self = (await call(adminLogin.token, 'GET', '/auth/me')).body;
const selfEdit = (over) => ({ firstName: self.firstName, lastName: self.lastName, roles: ['Admin'], isActive: true, password: '', ...over });
r = await A('PUT', `/users/${self.id}`, selfEdit({ isActive: false }));
http(r, 400, 'you cannot switch off your own account');
check('the error is under isActive', Array.isArray(r.body.errors?.isActive), r.body.errors);
r = await A('PUT', `/users/${self.id}`, selfEdit({ roles: ['Viewer'] }));
http(r, 400, 'you cannot remove your own Admin access');
check('the error is under roles', Array.isArray(r.body.errors?.roles), r.body.errors);
http(await A('PUT', `/users/${NIL}`, edit()), 404, 'editing an unknown user is refused');

http(await A('PUT', `/users/${newId}`, edit({ roles: ['Viewer'], isActive: false })), 200, 'switch the test user off');
check('their open session stops working at once', (await userCall('GET', '/auth/me')).status === 401);
check('they cannot sign in again', (await login(email, pw2)).status === 401);

console.log(`\n${total - failed} of ${total} checks passed.`);
console.log(failed === 0 ? 'PASS' : 'FAIL');
process.exit(failed === 0 ? 0 : 1);
