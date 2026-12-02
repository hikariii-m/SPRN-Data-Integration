CREATE TABLE "household_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"role" text NOT NULL,
	"birth_year" integer NOT NULL,
	"oku" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_members_role" CHECK ("household_members"."role" IN ('HEAD', 'SPOUSE', 'ADULT', 'CHILD')),
	CONSTRAINT "household_members_birth_year" CHECK ("household_members"."birth_year" BETWEEN 1900 AND 2100)
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_id" uuid NOT NULL,
	"name" text NOT NULL,
	"ic_ref" text NOT NULL,
	"lease_start" date NOT NULL,
	"declared_income_sen" integer NOT NULL,
	"declared_household_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_unit_id_unique" UNIQUE("unit_id"),
	CONSTRAINT "tenants_ic_ref_synthetic" CHECK ("tenants"."ic_ref" ~ '^SYN-[0-9]{4}-x{4}$'),
	CONSTRAINT "tenants_declared_income_sen_nonneg" CHECK ("tenants"."declared_income_sen" >= 0),
	CONSTRAINT "tenants_declared_household_size_min" CHECK ("tenants"."declared_household_size" >= 1)
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"scheme" text DEFAULT 'LS2' NOT NULL,
	"block" text NOT NULL,
	"floor" integer NOT NULL,
	"monthly_rent_sen" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "units_code_unique" UNIQUE("code"),
	CONSTRAINT "units_monthly_rent_sen_positive" CHECK ("units"."monthly_rent_sen" > 0)
);
--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "household_members_one_head" ON "household_members" USING btree ("tenant_id") WHERE "household_members"."role" = 'HEAD';--> statement-breakpoint
CREATE INDEX "household_members_tenant_id" ON "household_members" USING btree ("tenant_id");