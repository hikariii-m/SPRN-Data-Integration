CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"flag_snapshot_id" uuid NOT NULL,
	"agency" text NOT NULL,
	"requests" text[] NOT NULL,
	"notes" text NOT NULL,
	"created_by_role" text NOT NULL,
	"submit_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referrals_submit_key" UNIQUE("submit_key"),
	CONSTRAINT "referrals_snapshot_agency" UNIQUE("flag_snapshot_id","agency"),
	CONSTRAINT "referrals_agency" CHECK ("referrals"."agency" IN ('EKASIH_JKM', 'LHDN_PADU', 'JPN_FINANCE_LEGAL', 'PR1MA_KPKT_RTO')),
	CONSTRAINT "referrals_requests_present" CHECK (cardinality("referrals"."requests") > 0),
	CONSTRAINT "referrals_requests_match_agency" CHECK (CASE "referrals"."agency" WHEN 'EKASIH_JKM' THEN ARRAY['WELFARE_AID', 'OKU_MEDICAL', 'RENT_RESTRUCTURING']::text[] WHEN 'LHDN_PADU' THEN ARRAY['INCOME_VERIFICATION', 'HOUSEHOLD_CHECK']::text[] WHEN 'JPN_FINANCE_LEGAL' THEN ARRAY['DEBT_RECOVERY_NOTICE', 'ARREARS_RECOVERY']::text[] WHEN 'PR1MA_KPKT_RTO' THEN ARRAY['TRANSITION_PLACEMENT', 'RTO_ELIGIBILITY']::text[] END @> "referrals"."requests"),
	CONSTRAINT "referrals_notes_length" CHECK (length(trim("referrals"."notes")) BETWEEN 10 AND 1000),
	CONSTRAINT "referrals_notes_no_ic" CHECK ("referrals"."notes" !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'),
	CONSTRAINT "referrals_created_by_officer" CHECK ("referrals"."created_by_role" = 'OFFICER')
);
--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_snapshot_fk" FOREIGN KEY ("flag_snapshot_id","tenant_id") REFERENCES "public"."flag_snapshots"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referrals_tenant_id" ON "referrals" USING btree ("tenant_id");