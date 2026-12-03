CREATE TABLE "manager_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"quarter" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"decided_role" text,
	"decided_at" timestamp with time zone,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manager_alerts_kind" CHECK ("manager_alerts"."kind" IN ('RED_TRANSITION', 'ARREARS_ESCALATION')),
	CONSTRAINT "manager_alerts_status" CHECK ("manager_alerts"."status" IN ('OPEN', 'APPROVED', 'REJECTED')),
	CONSTRAINT "manager_alerts_decision" CHECK (("manager_alerts"."status" = 'OPEN' AND "manager_alerts"."decided_role" IS NULL AND "manager_alerts"."decided_at" IS NULL)
        OR ("manager_alerts"."status" <> 'OPEN' AND "manager_alerts"."decided_role" = 'MANAGER' AND "manager_alerts"."decided_at" IS NOT NULL)),
	CONSTRAINT "manager_alerts_reject_comment" CHECK ("manager_alerts"."status" <> 'REJECTED' OR length(trim(coalesce("manager_alerts"."comment", ''))) > 0),
	CONSTRAINT "manager_alerts_comment_no_ic" CHECK ("manager_alerts"."comment" IS NULL OR "manager_alerts"."comment" !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}')
);
--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_snapshot_fk" FOREIGN KEY ("tenant_id","quarter") REFERENCES "public"."flag_snapshots"("tenant_id","quarter") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "manager_alerts_sync_unique" ON "manager_alerts" USING btree ("kind","tenant_id","quarter") WHERE "manager_alerts"."kind" <> 'OVERRIDE_APPROVAL';--> statement-breakpoint
CREATE INDEX "manager_alerts_status" ON "manager_alerts" USING btree ("status");