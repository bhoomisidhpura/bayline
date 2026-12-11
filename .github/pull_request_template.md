## What changed and why

## How I checked it
- [ ] `pnpm typecheck` and `pnpm build` pass
- [ ] `pnpm test:all` passes
- [ ] I added or extended a check in `scripts/` for the behaviour I changed (if any)

## Also
- [ ] Database changes come with a migration (and a `CHECK` constraint where a rule must always hold)
- [ ] Every new route has `@RequirePermissions` and uses `user.tenantId`
- [ ] Docs updated (README, `docs/`) if behaviour changed
