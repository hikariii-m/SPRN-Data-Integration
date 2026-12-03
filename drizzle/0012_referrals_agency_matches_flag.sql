-- Ticket 5 (decision A): a referral goes to the agency that matches the flag it
-- acts on (BRIEF: Amber → eKasih/JKM, Yellow → LHDN/PADU, Purple → JPN Finance/
-- Legal, Red → PR1MA/KPKT). Green has no referral. Enforced here as well as on
-- the server, for every role.
CREATE FUNCTION referrals_agency_matches_flag() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  snapshot_flag text;
  expected text;
BEGIN
  SELECT flag INTO snapshot_flag FROM flag_snapshots WHERE id = NEW.flag_snapshot_id;
  expected := CASE snapshot_flag
    WHEN 'AMBER' THEN 'EKASIH_JKM'
    WHEN 'YELLOW' THEN 'LHDN_PADU'
    WHEN 'PURPLE' THEN 'JPN_FINANCE_LEGAL'
    WHEN 'RED' THEN 'PR1MA_KPKT_RTO'
  END;
  IF expected IS NULL OR NEW.agency IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'referral to % does not match flag %', NEW.agency, coalesce(snapshot_flag, 'unknown')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'referrals_agency_matches_flag';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER referrals_agency_matches_flag
  BEFORE INSERT ON referrals
  FOR EACH ROW EXECUTE FUNCTION referrals_agency_matches_flag();
--> statement-breakpoint
ALTER TABLE referrals ENABLE ALWAYS TRIGGER referrals_agency_matches_flag;
--> statement-breakpoint
-- Referrals are one-way and never edited: the app may only add and read them.
GRANT INSERT, SELECT ON referrals TO sprn_app;
