CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"tenant_id" uuid,
	"entity_type" text,
	"entity_id" uuid,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "audit_log_actor_role" CHECK ("audit_log"."actor_role" IN ('OFFICER', 'MANAGER', 'SYSTEM')),
	CONSTRAINT "audit_log_action" CHECK ("audit_log"."action" IN ('SYNC_COMPLETED', 'FLAG_CHANGED', 'ALERT_RAISED', 'REFERRAL_SUBMITTED', 'OVERRIDE_REQUESTED', 'ALERT_APPROVED', 'ALERT_REJECTED')),
	CONSTRAINT "audit_log_entity_pair" CHECK (("audit_log"."entity_type" IS NULL) = ("audit_log"."entity_id" IS NULL)),
	CONSTRAINT "audit_log_detail_object" CHECK (jsonb_typeof("audit_log"."detail") = 'object'),
	CONSTRAINT "audit_log_detail_no_ic" CHECK ("audit_log"."detail"::text !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}')
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_tenant_at" ON "audit_log" USING btree ("tenant_id","at" DESC NULLS LAST);