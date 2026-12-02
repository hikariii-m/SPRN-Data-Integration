-- The app role (DATABASE.md, "Who can change what").
-- sprn_app cannot log in. The owner role (the one running this migration) is
-- made a member, and the app server runs `SET ROLE sprn_app` on every new
-- connection, so its queries carry only the grants below. A password-based
-- app role is deferred to "before real data" (architecture.md §8.5).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sprn_app') THEN
    CREATE ROLE sprn_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT sprn_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO sprn_app;
--> statement-breakpoint
-- Units and tenants are loaded by the seed (owner role); the app only reads them.
GRANT SELECT ON units, tenants TO sprn_app;
--> statement-breakpoint
-- The member list is the current PADU picture, replaced by each sync (delete + insert).
-- This is the only table the app role may DELETE from.
GRANT SELECT, INSERT, UPDATE, DELETE ON household_members TO sprn_app;
