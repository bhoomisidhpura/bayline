# Bayline

An open-source warehouse management system: receive, put away, allocate, pick, pack, ship and count, with an inventory ledger you can audit.

![CI](https://github.com/bhoomisidhpura/bayline/actions/workflows/ci.yml/badge.svg)
![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)

> **Status: early development (pre-1.0).** The core flow works end to end and is covered by concurrency tests, but Bayline is not hardened for production use yet. See [Known limitations](#known-limitations).

## What it does

| Area | What you can do |
|---|---|
| **Receiving** | Receive against purchase orders into receiving docks, with lot tracking and over-receipt protection |
| **Putaway** | Generate putaway tasks with rule-based location suggestions; confirm in full, in part, or somewhere else |
| **Inventory** | See stock by item, location, lot and status; adjust, move, hold and release; browse the full movement history |
| **Orders** | Create orders, allocate (reserve) stock without moving it, release for picking, cancel; Kanban board by stage |
| **Picking** | Route-ordered pick tasks, grouped by zone; stock moves to a pack station and the reservation follows it |
| **Packing** | Scan items against the order, close cartons with weights, remove a carton to correct a mistake |
| **Shipping** | Dock-door board, load cartons by label, confirm departure; stock leaves through the ledger |
| **Cycle counts** | Blind counting, supervisor review with variances, approval that adjusts stock |
| **Dashboard** | Live flow strip, attention list, stock health, activity feed |
| **Setup** | Items (units, pack sizes, barcodes), locations, partners, users and roles, reason codes |

Four built-in roles control who sees and does what: Admin, Supervisor, Operator and Viewer.

## Quick start

You need **Node 22+**, **pnpm** (`corepack enable` sets it up) and **Docker**. On Windows, use WSL 2.

    git clone https://github.com/bhoomisidhpura/bayline.git
    cd bayline
    pnpm bootstrap
    pnpm dev

Then open <http://localhost:5173> and sign in:

| User | Email | Password |
|---|---|---|
| Admin | `admin@demo.test` | `Bayline-Dev-123` (or `SEED_ADMIN_PASSWORD` in your `.env`) |
| Viewer (read-only) | `viewer@demo.test` | the same |

`pnpm bootstrap` creates `.env` with a fresh secret, installs dependencies, starts PostgreSQL and Redis in Docker, applies the migrations, and loads demo data. It is safe to run again.

### Try the guided demo

With the app running:

    pnpm demo:reset && pnpm demo:scenario

This rebuilds clean demo data and walks the warehouse into the middle of its day: a purchase order half received, stock waiting to be put away, an order short on stock, one past its due date, a truck being loaded, and a shipment that has already left. Every screen has something to show.

## Everyday commands

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the API (port 4000) and the web app (port 5173) |
| `pnpm typecheck` | Type-checks both apps |
| `pnpm build` | Builds both apps |
| `pnpm test:all` | Resets the demo data and runs every end-to-end and concurrency check (the API must be running) |
| `pnpm db:up` / `pnpm db:down` | Start or stop PostgreSQL and Redis |
| `pnpm db:migrate` | Create and apply a new migration after you change `schema.prisma` |
| `pnpm db:seed` | Load base data (items, locations, partners, users) |
| `pnpm db:studio` | Browse the database in your browser |
| `pnpm demo:reset` / `pnpm demo:scenario` / `pnpm demo:check` | Rebuild, play out, and verify the demo data |

## Repository layout

    apps/api        NestJS API (TypeScript, Prisma, PostgreSQL)
    apps/web        React web app (Vite, TypeScript)
    scripts/        Setup, demo and end-to-end test scripts
    docs/           Architecture notes
    docker-compose.yml   PostgreSQL and Redis for local development

## How it works, in short

- **Every stock change is an immutable movement.** Balances are a fast copy of the ledger, and a check endpoint proves they still agree.
- **The database enforces the rules**: stock cannot go negative, reservations cannot exceed stock, and the movement history cannot be edited.
- **Concurrent users are expected.** Each workflow uses row locks and atomic updates, and a stress test fires simultaneous requests at it.
- **The server decides.** The web app hides buttons by role, but the API checks permissions and validates every request.

Read more in [docs/architecture.md](docs/architecture.md).

## Known limitations

- Not production-hardened: access tokens live in the browser's local storage, there are no refresh tokens or login rate limits yet, and PostgreSQL row-level security is planned but not enabled.
- Serial-tracked items and license plates (LPNs) are not supported yet.
- Roles are the four built-in ones; custom roles and an audit log of admin changes are not built.
- Redis is provisioned but not used yet.
- There is no handheld scanner app yet (planned with React Native).
- There is no unit-test suite yet; the end-to-end suite in `scripts/` is the safety net.

## Roadmap

1. **Now:** the core receive-to-ship flow, cycle counts and administration (done).
2. **Next:** container images for one-command deployment, a React Native scanner app, replenishment, returns, labor management and yard scheduling.
3. **Later:** automation integration, slotting optimization, analytics, and AI assistance on top of the deterministic core.

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and please follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE).
