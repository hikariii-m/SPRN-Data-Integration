CREATE TABLE "flag_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"quarter" text NOT NULL,
	"sync_run_id" uuid NOT NULL,
	"income_sen" integer NOT NULL,
	"adjusted_size_tenths" integer NOT NULL,
	"vulnerability_tenths" integer NOT NULL,
	"arrears_months" integer NOT NULL,
	"adults" integer NOT NULL,
	"children" integer NOT NULL,
	"oku_members" integer NOT NULL,
	"limit_sen" integer NOT NULL,
	"config_version" text NOT NULL,
	"pchi_sen" integer NOT NULL,
	"quarters_over_limit" integer NOT NULL,
	"flag" text NOT NULL,
	"reasons" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flag_snapshots_tenant_quarter" UNIQUE("tenant_id","quarter"),
	CONSTRAINT "flag_snapshots_quarter" CHECK ("flag_snapshots"."quarter" ~ '^[0-9]{4}-Q[1-4]$'),
	CONSTRAINT "flag_snapshots_flag" CHECK ("flag_snapshots"."flag" IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED')),
	CONSTRAINT "flag_snapshots_numbers" CHECK ("flag_snapshots"."income_sen" >= 0 AND "flag_snapshots"."adjusted_size_tenths" > 0 AND "flag_snapshots"."vulnerability_tenths" >= 0 AND "flag_snapshots"."arrears_months" >= 0
        AND "flag_snapshots"."adults" >= 1 AND "flag_snapshots"."children" >= 0 AND "flag_snapshots"."oku_members" >= 0 AND "flag_snapshots"."limit_sen" > 0
        AND "flag_snapshots"."pchi_sen" >= 0 AND "flag_snapshots"."quarters_over_limit" >= 0),
	CONSTRAINT "flag_snapshots_config_version" CHECK ("flag_snapshots"."config_version" <> ''),
	CONSTRAINT "flag_snapshots_reasons_array" CHECK (jsonb_typeof("flag_snapshots"."reasons") = 'array' AND jsonb_array_length("flag_snapshots"."reasons") > 0),
	CONSTRAINT "flag_snapshots_reasons_no_ic" CHECK ("flag_snapshots"."reasons"::text !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}')
);
--> statement-breakpoint
CREATE TABLE "quarter_inputs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"quarter" text NOT NULL,
	"income_sen" integer NOT NULL,
	"ekasih" text NOT NULL,
	"arrears_sen" integer NOT NULL,
	"arrears_months" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quarter_inputs_tenant_quarter" UNIQUE("tenant_id","quarter"),
	CONSTRAINT "quarter_inputs_quarter" CHECK ("quarter_inputs"."quarter" ~ '^[0-9]{4}-Q[1-4]$'),
	CONSTRAINT "quarter_inputs_ekasih" CHECK ("quarter_inputs"."ekasih" IN ('NONE', 'MISKIN', 'MISKIN_TEGAR')),
	CONSTRAINT "quarter_inputs_amounts_nonneg" CHECK ("quarter_inputs"."income_sen" >= 0 AND "quarter_inputs"."arrears_sen" >= 0 AND "quarter_inputs"."arrears_months" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scheme" text DEFAULT 'LS2' NOT NULL,
	"quarter" text NOT NULL,
	"run_by_role" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_runs_scheme_quarter" UNIQUE("scheme","quarter"),
	CONSTRAINT "sync_runs_id_quarter" UNIQUE("id","quarter"),
	CONSTRAINT "sync_runs_quarter" CHECK ("sync_runs"."quarter" ~ '^[0-9]{4}-Q[1-4]$'),
	CONSTRAINT "sync_runs_run_by_officer" CHECK ("sync_runs"."run_by_role" = 'OFFICER'),
	CONSTRAINT "sync_runs_finished_after_start" CHECK ("sync_runs"."finished_at" IS NULL OR "sync_runs"."finished_at" >= "sync_runs"."started_at")
);
--> statement-breakpoint
ALTER TABLE "flag_snapshots" ADD CONSTRAINT "flag_snapshots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flag_snapshots" ADD CONSTRAINT "flag_snapshots_sync_run_quarter_fk" FOREIGN KEY ("sync_run_id","quarter") REFERENCES "public"."sync_runs"("id","quarter") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flag_snapshots" ADD CONSTRAINT "flag_snapshots_input_fk" FOREIGN KEY ("tenant_id","quarter") REFERENCES "public"."quarter_inputs"("tenant_id","quarter") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quarter_inputs" ADD CONSTRAINT "quarter_inputs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flag_snapshots_quarter_flag" ON "flag_snapshots" USING btree ("quarter","flag");--> statement-breakpoint
CREATE INDEX "quarter_inputs_quarter" ON "quarter_inputs" USING btree ("quarter");