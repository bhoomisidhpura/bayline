# Architecture

Bayline is a modular monolith: a React web app talks to a NestJS REST API, which talks to PostgreSQL through Prisma (and a few raw SQL statements where atomicity matters).

## A request, start to finish

1. **`AuthGuard`** verifies the JWT, then loads the user fresh from the database on every request. A switched-off user or a changed role takes effect immediately.
2. **`PermissionsGuard`** checks the permissions named by `@RequirePermissions(...)`. The `*` permission (Admin) means everything.
3. The controller validates the body with a **Zod** schema (`parseOrThrow`).
4. The service does the work inside a transaction, always scoped by the user's `tenantId`.

Error responses use one shape: `{ message, errors: { field: ['text'] } }`. Status codes: 400 invalid input, 401 not signed in, 403 not allowed, 404 not found, 409 conflict with the current state.

## The inventory ledger

- Stock sits in **balances**, keyed by location, item, lot and status (and a reserved slot for license plates).
- Every change is an **immutable movement** (adjustment, move, status change, receipt, shipment). A database trigger rejects edits and deletes of movements.
- `InventoryService.post(tx, ...)` is the only writer. It touches balance rows in sorted key order (so opposite moves cannot deadlock), takes stock with one guarded `UPDATE ... WHERE quantity - allocated_quantity >= n`, and appends the movement.
- **Reservations** (`allocations`, plus `allocated_quantity` on the balance) promise stock to an order without moving it. When an item is picked, the reservation follows the stock to the pack station; when the shipment leaves, it is consumed.

## Order of work

| Document | States |
|---|---|
| Purchase order | open, partial, received, cancelled |
| Sales order | new, allocated, released, picking, picked, packed, shipped, cancelled |
| Task (putaway, pick) | open, done, cancelled |
| Shipment | open, shipped, cancelled |
| Cycle count | open, submitted, completed, cancelled |

## What the database guarantees

| Rule | Enforced by |
|---|---|
| Stock never negative | `CHECK (quantity >= 0)` on balances |
| Reserved never exceeds stock | `CHECK (allocated_quantity <= quantity)` |
| Movements cannot be changed | trigger on `inventory_movements` |
| Nothing over-received, over-allocated or over-packed | `CHECK` constraints on the order lines |
| One open shipment per dock door | partial unique index |

## Concurrency conventions

Lock the broadest row first, then narrower ones, and update with a guard in the same statement. Examples: allocation locks the company, then the order, then each balance; picking locks company, order, then task; shipping locks the shipment, then its orders in id order. A race that loses gets a clean 409, never a 500.

## Self-checks

Admins (permission `inventory:audit`) can ask the system to audit itself:

| Endpoint | Proves |
|---|---|
| `GET /api/inventory/reconcile` | Every balance equals the sum of its movements |
| `GET /api/orders/allocation-check` | Reservations on stock equal the allocation rows, and line totals agree |
| `GET /api/packing/check` | Packed counts equal carton contents |
| `GET /api/shipping/check` | Shipped stock equals what the shipment's orders contained |
| `GET /api/counts/check` | Count adjustments equal the counted variances |

## Multi-tenancy

Every table carries `tenant_id`, and every query filters by the signed-in user's company. PostgreSQL row-level security as a second layer is planned.

## Testing

`pnpm test:all` resets the demo data and runs the scripts in `scripts/`: a guided end-to-end scenario, seven stress tests that fire simultaneous requests at one workflow each, and checks for counts, administration and the dashboard. Each script ends by running the self-checks above.
