-- Ticket 4 (decision D): a sync run is written first, to claim its quarter, and
-- its finished_at is filled in once at the end of the same transaction.
-- The app role may update that one column only; this trigger refuses changing
-- anything else, and refuses a second change, for every role (owner included).
CREATE FUNCTION sync_runs_finish_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.finished_at IS NOT NULL THEN
    RAISE EXCEPTION 'sync run % is already finished', OLD.id USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.scheme IS DISTINCT FROM OLD.scheme OR NEW.quarter IS DISTINCT FROM OLD.quarter
     OR NEW.run_by_role IS DISTINCT FROM OLD.run_by_role OR NEW.started_at IS DISTINCT FROM OLD.started_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'only finished_at may be set on a sync run' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER sync_runs_finish_once
  BEFORE UPDATE ON sync_runs
  FOR EACH ROW EXECUTE FUNCTION sync_runs_finish_once();
--> statement-breakpoint
ALTER TABLE sync_runs ENABLE ALWAYS TRIGGER sync_runs_finish_once;
--> statement-breakpoint
GRANT UPDATE (finished_at) ON sync_runs TO sprn_app;
--> statement-breakpoint
-- Alerts: the sync adds them; deciding them (UPDATE) is granted in ticket 7.
GRANT INSERT, SELECT ON manager_alerts TO sprn_app;
