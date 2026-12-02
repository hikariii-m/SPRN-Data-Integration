import { defineConfig } from "drizzle-kit";

// Used only to generate migration files (`npm run db:generate`). No database
// credentials here on purpose: migrations are applied by `npm run db:migrate`
// (scripts/migrate.ts), never by `drizzle-kit push` (house rule 8).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  strict: true,
});
