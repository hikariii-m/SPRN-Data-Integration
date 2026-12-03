-- Ticket 7: the Housing Manager's decisions.

-- 1. The flag a result is shown with: an APPROVED override's proposed flag if
--    there is one for that result (the latest decision wins), otherwise the
--    engine's. An override applies only to the result it was approved for, so
--    the next sync re-checks it automatically.
CREATE FUNCTION effective_flag(p_snapshot uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT o.proposed_flag
       FROM overrides o
       JOIN manager_alerts a ON a.override_id = o.id AND a.status = 'APPROVED'
      WHERE o.flag_snapshot_id = p_snapshot
      ORDER BY a.decided_at DESC
      LIMIT 1),
    (SELECT s.flag FROM flag_snapshots s WHERE s.id = p_snapshot)
  )
$$;
--> statement-breakpoint
CREATE OR REPLACE VIEW current_flags AS
SELECT DISTINCT ON (s.tenant_id)
  s.tenant_id,
  s.quarter,
  s.id AS flag_snapshot_id,
  s.flag AS engine_flag,
  effective_flag(s.id) AS display_flag,
  s.pchi_sen,
  s.quarters_over_limit
FROM flag_snapshots s
ORDER BY s.tenant_id, s.quarter DESC;
--> statement-breakpoint

-- 2. An alert is decided once: only status, decided_role, decided_at and comment
--    may change, and only from OPEN. An override may only be APPROVED while its
--    result is still the tenant's latest (decision D); rejecting is always allowed.
CREATE FUNCTION manager_alerts_decide_once() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  override_snapshot uuid;
  latest_snapshot uuid;
BEGIN
  IF OLD.status <> 'OPEN' THEN
    RAISE EXCEPTION 'alert % is already decided', OLD.id USING ERRCODE = 'insufficient_privilege';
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
--> statement-breakpoint
CREATE TRIGGER manager_alerts_decide_once
  BEFORE UPDATE ON manager_alerts
  FOR EACH ROW EXECUTE FUNCTION manager_alerts_decide_once();
--> statement-breakpoint
ALTER TABLE manager_alerts ENABLE ALWAYS TRIGGER manager_alerts_decide_once;
--> statement-breakpoint
GRANT UPDATE (status, decided_role, decided_at, comment) ON manager_alerts TO sprn_app;
--> statement-breakpoint

-- 3. Nothing is prepared without approval, and only what fits the alert:
--    Red transition → reassessment notice and transition plan; arrears
--    escalation → recovery case if the result was Purple, otherwise a rent
--    restructuring plan (hardship, decision B); overrides prepare nothing.
CREATE FUNCTION prepared_actions_need_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  a manager_alerts%ROWTYPE;
  result_flag text;
  fits boolean;
BEGIN
  SELECT * INTO a FROM manager_alerts WHERE id = NEW.alert_id;
  IF a.status IS DISTINCT FROM 'APPROVED' THEN
    RAISE EXCEPTION 'nothing is prepared unless the alert is approved' USING ERRCODE = 'check_violation', CONSTRAINT = 'prepared_actions_need_approval';
  END IF;
  SELECT s.flag INTO result_flag FROM flag_snapshots s WHERE s.tenant_id = a.tenant_id AND s.quarter = a.quarter;
  fits := CASE a.kind
    WHEN 'RED_TRANSITION' THEN NEW.kind IN ('REASSESSMENT_NOTICE', 'TRANSITION_PLAN')
    WHEN 'ARREARS_ESCALATION' THEN NEW.kind = CASE WHEN result_flag = 'PURPLE' THEN 'RECOVERY_CASE' ELSE 'RESTRUCTURING_PLAN' END
    ELSE false
  END;
  IF NOT fits THEN
    RAISE EXCEPTION '% does not fit a % alert', NEW.kind, a.kind USING ERRCODE = 'check_violation', CONSTRAINT = 'prepared_actions_kind_fits_alert';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER prepared_actions_need_approval
  BEFORE INSERT ON prepared_actions
  FOR EACH ROW EXECUTE FUNCTION prepared_actions_need_approval();
--> statement-breakpoint
ALTER TABLE prepared_actions ENABLE ALWAYS TRIGGER prepared_actions_need_approval;
--> statement-breakpoint
GRANT INSERT, SELECT ON prepared_actions TO sprn_app;
--> statement-breakpoint

-- 4. Referrals follow the displayed flag (decision C): an approved override's
--    flag counts, so an override to Green leaves no referral route.
CREATE OR REPLACE FUNCTION referrals_agency_matches_flag() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  shown text;
  expected text;
BEGIN
  shown := effective_flag(NEW.flag_snapshot_id);
  expected := CASE shown
    WHEN 'AMBER' THEN 'EKASIH_JKM'
    WHEN 'YELLOW' THEN 'LHDN_PADU'
    WHEN 'PURPLE' THEN 'JPN_FINANCE_LEGAL'
    WHEN 'RED' THEN 'PR1MA_KPKT_RTO'
  END;
  IF expected IS NULL OR NEW.agency IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'referral to % does not match flag %', NEW.agency, coalesce(shown, 'unknown')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'referrals_agency_matches_flag';
  END IF;
  RETURN NEW;
END
$$;
