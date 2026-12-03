CREATE TABLE "prepared_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alert_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prepared_actions_alert_kind" UNIQUE("alert_id","kind"),
	CONSTRAINT "prepared_actions_kind" CHECK ("prepared_actions"."kind" IN ('REASSESSMENT_NOTICE', 'TRANSITION_PLAN', 'RECOVERY_CASE', 'RESTRUCTURING_PLAN'))
);
--> statement-breakpoint
ALTER TABLE "prepared_actions" ADD CONSTRAINT "prepared_actions_alert_fk" FOREIGN KEY ("alert_id","tenant_id") REFERENCES "public"."manager_alerts"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prepared_actions_tenant_id" ON "prepared_actions" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "manager_alerts" ADD CONSTRAINT "manager_alerts_comment_length" CHECK ("manager_alerts"."comment" IS NULL OR length(trim("manager_alerts"."comment")) BETWEEN 10 AND 1000);