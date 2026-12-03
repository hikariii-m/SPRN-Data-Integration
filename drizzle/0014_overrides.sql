CREATE TABLE "overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"flag_snapshot_id" uuid NOT NULL,
	"engine_flag" text NOT NULL,
	"proposed_flag" text NOT NULL,
	"reason" text NOT NULL,
	"requested_by_role" text NOT NULL,
	"submit_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "overrides_submit_key" UNIQUE("submit_key"),
	CONSTRAINT "overrides_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "overrides_flags" CHECK ("overrides"."engine_flag" IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED') AND "overrides"."proposed_flag" IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED')),
	CONSTRAINT "overrides_proposed_differs" CHECK ("overrides"."proposed_flag" <> "overrides"."engine_flag"),
	CONSTRAINT "overrides_reason_length" CHECK (length(trim("overrides"."reason")) BETWEEN 20 AND 1000),
	CONSTRAINT "overrides_reason_no_ic" CHECK ("overrides"."reason" !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'),
	CONSTRAINT "overrides_requested_by_officer" CHECK ("overrides"."requested_by_role" = 'OFFICER')
);
--> statement-breakpoint
ALTER TABLE "manager_alerts" DROP CONSTRAINT "manager_alerts_kind";--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD COLUMN "override_id" uuid;--> statement-breakpoint
ALTER TABLE "overrides" ADD CONSTRAINT "overrides_snapshot_fk" FOREIGN KEY ("flag_snapshot_id","tenant_id","engine_flag") REFERENCES "public"."flag_snapshots"("id","tenant_id","flag") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_override_fk" FOREIGN KEY ("override_id","tenant_id") REFERENCES "public"."overrides"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "manager_alerts_one_open_override" ON "manager_alerts" USING btree ("tenant_id") WHERE "manager_alerts"."kind" = 'OVERRIDE_APPROVAL' AND "manager_alerts"."status" = 'OPEN';--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_override_unique" UNIQUE("override_id");--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_override_link" CHECK (("manager_alerts"."kind" = 'OVERRIDE_APPROVAL') = ("manager_alerts"."override_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_kind" CHECK ("manager_alerts"."kind" IN ('RED_TRANSITION', 'ARREARS_ESCALATION', 'OVERRIDE_APPROVAL'));