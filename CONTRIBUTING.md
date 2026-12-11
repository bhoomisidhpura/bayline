# Contributing to Bayline

Thank you for helping. This page gets you from a fresh clone to a pull request.

## Set up

You need Node 22+, pnpm (`corepack enable`) and Docker.

    pnpm bootstrap     # one time: .env, install, database, demo data
    pnpm dev           # API on :4000, web on :5173

Sign in with `admin@demo.test` and the password `bootstrap` printed. Run `pnpm demo:reset && pnpm demo:scenario` for a populated warehouse.

## Before you open a pull request

    pnpm typecheck
    pnpm build
    pnpm test:all      # needs the API running; resets the demo data

CI runs the same things on every pull request. If you changed behaviour, add or extend a check in `scripts/` (see below) so it stays fixed.

## Workflow

- Branch from `main`, keep changes focused, and use [Conventional Commits](https://www.conventionalcommits.org/) for messages (`feat:`, `fix:`, `docs:`, `chore:`).
- Open a pull request and fill in the template. Small pull requests get reviewed faster.
- By contributing, you agree that your contribution is licensed under the Apache License 2.0 (section 5 of the license).

## Conventions that matter

### API (`apps/api`)

- Relative imports end in `.js` (`import { X } from './x.js'`), even though the files are `.ts`.
- Validate every request body with a Zod schema through `parseOrThrow`. Errors look like `{ message, errors: { field: ['text'] } }` so the web forms can show them under the right field.
- Put `@RequirePermissions(...)` on every route. Take the company from the signed-in user (`user.tenantId`), never from the request.
- **All stock changes go through `InventoryService.post`.** Never update `inventory_balances` directly. It locks rows in a fixed order, guards the quantity in one atomic statement, and writes the movement.
- For anything several people can do at once, lock the row you are changing (`SELECT ... FOR UPDATE`) and update with a guard (`WHERE quantity >= n`), so a race fails cleanly instead of corrupting data.
- Use `Prisma.sql` or tagged templates for raw SQL. Never build SQL by joining strings.
- Schema changes need a migration (`pnpm db:migrate`). Add a `CHECK` constraint when a rule must always hold.
- Seed files must be safe to run twice.

### Web (`apps/web`)

- Use `apiFetch` for every request; it adds the token and signs out on a rejected session.
- Use `import type` for types. Hide buttons the user cannot use with `can('permission')`, but remember the server is what enforces it.
- Keep the palette in the CSS variables in `index.css`. Text on the blue accent is dark brown, never white.

## Writing a check

Checks are plain Node scripts in `scripts/` that talk to the running API, print `PASS` on the last line, and exit with a non-zero code on failure. To add one, create `scripts/my-check.mjs`, then add a line for it to the `steps` list in `scripts/test-all.mjs`. Look at `scripts/test-counts.mjs` for a template. Concurrency bugs are the expensive ones here, so a check that fires simultaneous requests is worth a lot.

## Reporting bugs and ideas

Use the issue templates. For security problems, do not open a public issue; see [SECURITY.md](SECURITY.md).
