// `npm run db:migrate`: applies generated migrations to the database in
// DATABASE_URL_UNPOOLED, as the owner role. Production is migrated only through
// the manually run "Migrate production database" GitHub Action (house rule 8).

import { describeError, directDatabaseUrl } from "@/db/connect";
import { runMigrations } from "@/db/migrate";

runMigrations(directDatabaseUrl())
  .then(() => console.log("[migrate] done"))
  .catch((err: unknown) => {
    console.error("[migrate] failed:", describeError(err));
    process.exit(1);
  });
