import { defineConfig } from 'prisma/config';

// Prisma reads this file instead of the old "prisma" field in package.json.
// Environment variables come from the root .env through dotenv-cli (see the root package.json scripts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
});
