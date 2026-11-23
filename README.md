# Bayline

An open-source warehouse management system for real warehouses.

**Status:** early development (MVP in progress).

## Stack

- API: NestJS + TypeScript + Prisma
- Database: PostgreSQL (Redis for jobs and caching)
- Web: React + TypeScript
- Scanner: React Native (Expo)

## Repository layout

- `apps/api`: backend
- `apps/web`: web application
- `apps/scanner`: handheld scanner app
- `packages/*`: shared code

## License

Apache License 2.0. See [LICENSE](LICENSE).