-- Ticket 7 review: an update to an alert must be its decision. Without this, the
-- app role could set a comment on an alert that is still OPEN.
CREATE OR REPLACE FUNCTION manager_alerts_decide_once() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  override_snapshot uuid;
  latest_snapshot uuid;
BEGIN
  IF OLD.status <> 'OPEN' THEN
    RAISE EXCEPTION 'alert % is already decided', OLD.id USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status = 'OPEN' THEN
    RAISE EXCEPTION 'an update to an alert must decide it' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.quarter IS DISTINCT FROM OLD.quarter
     OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.override_id IS DISTINCT FROM OLD.override_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'only the decision may be set on an alert' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.kind = 'OVERRIDE_APPROVAL' AND NEW.status = 'APPROVED' THEN
    SELECT o.flag_snapshot_id INTO override_snapshot FROM overrides o WHERE o.id = NEW.override_id;
    SELECT s.id INTO latest_snapshot FROM flag_snapshots s WHERE s.tenant_id = NEW.tenant_id ORDER BY s.quarter DESC LIMIT 1;
    IF override_snapshot IS DISTINCT FROM latest_snapshot THEN
      RAISE EXCEPTION 'override % is for a result that a newer sync has replaced', NEW.override_id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'manager_alerts_override_outdated';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
