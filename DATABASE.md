# DATABASE: SPRN Socioeconomic Data Integration Module (MVP)

Design for tickets 1–8, from `BRIEF.md`. PostgreSQL on Neon, written as Drizzle code, changed only by
generated migrations (house rule 8). Status: v1.0, approved by the owner after a six-question review by a second model.

## The six questions (book 3.3)

| Question | Answer |
| :--- | :--- |
| The things | Units, tenants, household members, quarterly agency data, sync runs, flag snapshots, referrals, overrides, Manager alerts, prepared actions, audit log |
| The facts | Only what a screen or rule in the brief uses; listed per table below |
| Relationships | A unit has one tenant (MVP); a tenant has many members, quarters, snapshots, referrals, overrides and alerts; referrals and overrides point at the snapshot they act on |
| Must never happen | Database constraints, marked **⛔** below; nothing relies on app code alone where the database can enforce it |
| Changes over time | Income, household, arrears and the thresholds: every flag is a **snapshot** of the inputs, the limit and the config version used |
| Who sees each row | Officer and Manager see every row of the pilot site; tenants see nothing; no sign-in in the MVP, roles come from the server-side role switch |

## Conventions
- Every table has `id uuid primary key` and `created_at timestamptz not null default now()` unless noted.
- Money is integer **sen**. Decimal weights (3.2 people) are integer **tenths** (32). Never floating point.
- PCHI in sen = `round(income_sen × 10 ÷ (adjusted_size_tenths + vulnerability_tenths))`, half rounded up.
- Closed lists are `text` + a `CHECK (col IN (…))`, not Postgres enums, so adding a value later is a one-line migration.
- **Free-text columns** (notes, reasons, comments, audit detail) carry ⛔ `CHECK (col !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}')`: no full IC number can be stored anywhere (house rule 6).

## Tables

**units**: `code text unique` (LS2-A-03-07) · `scheme text not null default 'LS2'` · `block` · `floor int` ·
`monthly_rent_sen int` ⛔ > 0 (shown in the dossier)

**tenants**: `unit_id → units, unique` (one current tenant per unit; later a partial unique on an `ended_on` column) ·
`name` · `ic_ref text` ⛔ `~ '^SYN-[0-9]{4}-x{4}$'` (dropped deliberately if real data is ever approved) ·
`lease_start date` · onboarding snapshot: `declared_income_sen` ⛔ ≥ 0, `declared_household_size` ⛔ ≥ 1

**household_members** (current PADU picture, replaced by each sync): `tenant_id → tenants` · `role` HEAD / SPOUSE / ADULT / CHILD ·
`birth_year int` · `oku boolean` · ⛔ exactly one HEAD per tenant (partial unique index)

**quarter_inputs** (agency data as received, never edited): `tenant_id` · `quarter text` ⛔ `~ '^[0-9]{4}-Q[1-4]$'` ·
`income_sen` · `ekasih` ⛔ NONE / MISKIN / MISKIN_TEGAR (per quarter) · `arrears_sen` · `arrears_months` ⛔ all ≥ 0 ·
⛔ unique (tenant_id, quarter)

**sync_runs** (created in ticket 3, used by the Sync button in ticket 4): `scheme text default 'LS2'` · `quarter text` ⛔ format ·
`run_by_role` ⛔ = OFFICER · `started_at`, `finished_at` ⛔ not before start ·
⛔ **unique (scheme, quarter)**: the same quarter cannot be synced twice (book 3.4) · unique (id, quarter), so snapshots can point at both.
The app role has INSERT + SELECT, plus UPDATE on `finished_at` only. ⛔ A trigger (ENABLE ALWAYS) lets `finished_at` be set
**once** and refuses any change to the other columns, for every role. The sync writes the run first (claiming the quarter),
then everything else, then `finished_at`, all in one transaction.

**flag_snapshots** (the engine's result, never edited or recomputed): `tenant_id` · `quarter` ·
⛔ (`sync_run_id`, `quarter`) → sync_runs (id, quarter): a snapshot's quarter always matches its run ·
⛔ (`tenant_id`, `quarter`) → quarter_inputs: a snapshot only exists for stored inputs ·
inputs used: `income_sen`, `adjusted_size_tenths`, `vulnerability_tenths`, `arrears_months`, household counts
(`adults`, `children`, `oku_members`) · rule used: `limit_sen`, `config_version` · result: `pchi_sen`,
`quarters_over_limit`, `flag` ⛔ one of the five · `reasons jsonb` ⛔ a non-empty array of reason **codes** + numbers
(shown in BM or English), ⛔ no IC pattern · ⛔ counts and money ≥ 0, household size > 0, limit > 0, config version not blank ·
⛔ unique (tenant_id, quarter). `config_version` comes from `CONFIG_VERSION` in `src/config/thresholds.ts`; a test fails if
a policy number changes without it.

**referrals** (never edited; ticket 5): `tenant_id` · ⛔ (`flag_snapshot_id`, `tenant_id`) → flag_snapshots (id, tenant_id):
the tenant's own flag result it acted on · `agency` ⛔ one of the four routes in the brief, and ⛔ **the one that matches that
flag** (trigger, ENABLE ALWAYS: Amber → eKasih/JKM, Yellow → LHDN/PADU, Purple → JPN Finance/Legal, Red → PR1MA/KPKT; Green
has none) · `requests text[]` ⛔ not empty and ⛔ only codes from that agency's list (e.g. WELFARE_AID; text shown on screen) ·
`notes` ⛔ 10–1,000 characters, no IC · `created_by_role` ⛔ = OFFICER · `submit_key uuid` ⛔ **unique**: a double-clicked
Submit is saved once (the server returns the saved one) · ⛔ unique (`flag_snapshot_id`, `agency`): one referral per agency per
flag result; a later sync allows a new one. The server takes the agency from the tenant's latest saved flag, never from the
browser. Shown as "submitted" (no status column: replies are Out). App role: INSERT + SELECT.

**overrides** (the request only, never edited; ticket 6): `tenant_id` · ⛔ (`flag_snapshot_id`, `tenant_id`, `engine_flag`)
→ flag_snapshots (id, tenant_id, flag): the tenant's own engine result it would override, and `engine_flag` is that result's
real flag (so a sync running at the same moment cannot make it stale) · `proposed_flag` ⛔ ≠ `engine_flag` ·
`reason` ⛔ 20–1,000 characters, no IC · `requested_by_role` ⛔ = OFFICER · `submit_key uuid` ⛔ unique (double click saved once).
The decision lives on its OVERRIDE_APPROVAL alert (one source of truth): pending = that alert is OPEN.
The request, its alert and the audit entry are saved in one transaction. App role: INSERT + SELECT.

**manager_alerts** (created in ticket 4 for the sync's two kinds; ticket 6 adds OVERRIDE_APPROVAL and `override_id`;
ticket 7 grants UPDATE for decisions) · ⛔ (`tenant_id`, `quarter`) → flag_snapshots: an alert points at the stored result
that raised it · when raised: RED_TRANSITION on turning Red; ARREARS_ESCALATION on turning Purple **or** arrears months
rising in each of the last two quarters, whatever the flag (BRIEF) ·
`tenant_id` · `quarter` · `kind` RED_TRANSITION / ARREARS_ESCALATION / OVERRIDE_APPROVAL ·
`override_id` ⛔ set exactly when kind = OVERRIDE_APPROVAL, ⛔ (`override_id`, `tenant_id`) → overrides (same tenant),
⛔ unique (one alert per override) · ⛔ **one OPEN override alert per tenant** (partial unique index): at most one pending
override per tenant, safe when two requests arrive at once ·
`override_id → overrides, unique` ⛔ required exactly when kind is OVERRIDE_APPROVAL · `status` OPEN / APPROVED / REJECTED ·
`decided_role` ⛔ = MANAGER when decided · `decided_at` · `comment` ⛔ required when REJECTED, no IC ·
⛔ sync alerts unique (kind, tenant_id, quarter) where kind ≠ OVERRIDE_APPROVAL ·
⛔ at most one OPEN override alert per tenant. Priority is shown from the kind (Red, arrears = high), not stored

**prepared_actions** (what an approval prepares; JPN issues it outside the system; never edited; ticket 7):
⛔ (`alert_id`, `tenant_id`) → manager_alerts · `kind` REASSESSMENT_NOTICE / TRANSITION_PLAN / RECOVERY_CASE / RESTRUCTURING_PLAN ·
⛔ unique (alert_id, kind) · ⛔ a trigger (ENABLE ALWAYS) refuses the insert unless the alert is APPROVED (brief: nothing
prepared without approval) **and** the kind fits it: Red transition → reassessment notice + transition plan; arrears
escalation → recovery case if that quarter's result was Purple, otherwise a rent restructuring plan (hardship); overrides
prepare nothing. App role: INSERT + SELECT.

**Decisions on manager_alerts** (ticket 7): the app role may update only `status`, `decided_role`, `decided_at`, `comment`
(column grant), with a conditional `WHERE status = 'OPEN'`. ⛔ A trigger (ENABLE ALWAYS) refuses any change once decided, any update that does not decide
(no comment on an open alert), and any change to other columns, for every role, and refuses **approving** an override whose result is no longer the tenant's
latest (rejecting is still allowed). ⛔ A comment, when given, is 10–1,000 characters with no IC; rejecting requires one.
Until ticket 8 the decider is recorded as MANAGER. The decision, prepared actions and audit entry are one transaction.

**audit_log**: `id bigint` generated always as identity (callers cannot choose it) · `at timestamptz default now()` ·
`actor_role` OFFICER / MANAGER / SYSTEM (roles only, no names: there is no sign-in) ·
`action` ⛔ one of SYNC_COMPLETED / FLAG_CHANGED / ALERT_RAISED / REFERRAL_SUBMITTED / OVERRIDE_REQUESTED / ALERT_APPROVED /
ALERT_REJECTED (a new action is a one-line migration) · `tenant_id → tenants` (nullable) ·
`entity_type` ⛔ one of sync_runs / flag_snapshots / referrals / overrides / manager_alerts / prepared_actions,
`entity_id uuid` ⛔ both set or both null (null where the entity's table does not exist yet) ·
`detail jsonb` ⛔ a JSON object of codes and numbers, never sentences; its exact keys per action are checked with Zod before
writing (`src/lib/audit.ts`), and ⛔ the IC pattern check runs on `detail::text` ·
⛔ **append-only**: row triggers reject UPDATE and DELETE and a statement trigger rejects TRUNCATE, **for every role,
the owner included**, and they are `ENABLE ALWAYS`, so they fire even with `session_replication_role = replica`;
removing them takes a new migration. `at` comes only from the database clock: the app's `writeAudit` cannot set it
(only the demo seed loads earlier entries with their original times). Agency replies are never logged (Out in the brief).

**View `current_flags`**: each tenant's latest snapshot, replaced by the flag of an APPROVED override if one exists,
with both shown. The dashboard filters on this view; the engine's result stays in `flag_snapshots`.
`display_flag` = `effective_flag(snapshot)`: the proposed flag of an APPROVED override for that result (latest decision wins),
otherwise the engine's. An override applies only to the result it was approved for, so the next sync re-checks it.
The dashboard counts, filters and register, and the dossier, show `display_flag`, with the engine's result kept beside it.
**Referrals follow `display_flag`** (the referral trigger uses `effective_flag`), so an override to Green leaves no route.
The Sync results page compares the engine's results.

## Who can change what (enforced by database permissions)
- **Migration role** (the Neon owner role) owns the tables, runs migrations and the seed. Only the owner uses it (house rule 8).
- **App role** `sprn_app`, created by a migration as **NOLOGIN** and granted to the owner role. The server connects with the
  owner's *direct* (unpooled) connection string and runs `SET ROLE sprn_app` on every new connection before any query; a
  connection whose `SET ROLE` fails is destroyed, never used. The direct host is required because `SET ROLE` is per session
  and Neon's pooler is transaction-mode. A password-based app role that logs in by itself is deferred to "before real data"
  (architecture.md §8.5). Grants:
  - SELECT only on `units`, `tenants` (loaded by the seed; editing tenant data by hand is Out).
  - INSERT + SELECT only on `quarter_inputs`, `sync_runs`, `flag_snapshots`, `referrals`, `overrides`, `prepared_actions`, `audit_log`
    (granted per table as each ticket creates it; `audit_log` since ticket 2).
  - INSERT + SELECT on `manager_alerts` (ticket 4); UPDATE to decide arrives in ticket 7.
  - UPDATE (`finished_at`) on `sync_runs`, once per run (trigger).
  - SELECT, INSERT, UPDATE and **DELETE** on `household_members` only: the sync replaces a household's member list by
    deleting and re-inserting it. This is the only DELETE the app role has.
  - It owns nothing, so it cannot alter a table or disable a trigger.
  - **Limit:** the session still belongs to the owner, so any SQL that runs `RESET ROLE` (an injection, a careless
    raw query) acts as the owner. `SET ROLE` keeps honest code inside its grants; it is not a boundary against an
    attacker. The separate login role must exist before any real data.
  - The app pool is small (3 direct connections per server instance, idle ones closed after 10 s), because direct
    connections count against Neon's connection limit.

## Where two requests at once could go wrong (book 3.5)

| Action | Risk | Guard |
| :--- | :--- | :--- |
| Run sync | Two clicks run the quarter twice | Insert into `sync_runs` first: the unique (scheme, quarter) refuses the second; the whole sync is one transaction |
| Sync raises alerts | A retry raises them twice | `INSERT … ON CONFLICT DO NOTHING` on the partial unique |
| Approve / reject | Two Managers decide one alert | One statement: `UPDATE … WHERE id = … AND status = 'OPEN'`; 0 rows = already decided (409) |
| Approve with actions | Approval saved, action missing | Alert update, prepared actions and audit row in one transaction |
| Submit referral | Double click | Unique `submit_key` |
| Request override | Two open overrides | Partial unique on OPEN override alerts per tenant |

Every change writes its `audit_log` row in the same transaction, so the log always matches what happened.

## Indexes
`flag_snapshots (quarter, flag)` · `audit_log (tenant_id, at desc)` · `manager_alerts (status)` · `referrals (tenant_id)` · `quarter_inputs (quarter)`.

## Roles in the app (ticket 8)
A header switch sets the acting role (Officer or Housing Manager) in an httpOnly cookie; the default is Officer. Every
server action checks it first: the Officer runs the sync, refers and requests overrides; only the Housing Manager decides
alerts. This matches the database checks (`run_by_role`, `created_by_role`, `requested_by_role` = OFFICER;
`decided_role` = MANAGER). A refused attempt saves nothing, is logged on the server, and writes no audit entry (nothing
changed). **The switch is not security:** anyone can switch. Real sign-in comes before any real data
(architecture.md §8.5).

## Seed and demo
The seed loads 12 made-up tenants, their 2026-Q1 to Q4 agency inputs, **sync runs and snapshots for Q1 to Q3 only**, and
5 earlier audit entries (Malaysia time). Each part is skipped if its table already has rows.
In the demo, Nurul presses Sync and the server computes Q4 live, so tenants visibly change flag.
Running the demo again = reset the Neon branch and reseed. A Vercel production build never seeds. Production got the
same demo data once, through the owner-run "Seed production with demo data" GitHub Action (ticket 10, decision E);
it refuses, and changes nothing, unless every seeded table is empty (all or nothing), and production is never reset
(the demo's Q4 sync can run there once). The seeded history (5 earlier audit entries, Q1 to Q3 sync runs) is permanent
in production: the audit log cannot be edited or deleted. Rehearse future migrations on a branch with the same seed
(the shared `preview` branch has it).
The seed source (`src/data/seed.ts`) is written in whole ringgit and ages; the seed converts them to sen and
`birth_year` (2026 − age) on insert, and does nothing if units already exist.

## Where migrations run
- **Preview:** `vercel-build` migrates and seeds the shared Neon branch `preview` (Neon's free plan allows few
  branches, so all previews share it) through `PREVIEW_DATABASE_URL_UNPOOLED`, only when `VERCEL_ENV=preview`, and refuses if the preview's database host is
  production's (`PRODUCTION_DB_HOST`, a host name only, no password; missing = refuse).
- **Production:** never in a build. The owner runs the "Migrate production database" GitHub Action by hand, after a
  rehearsal on a Neon branch and a backup; it reads the secret `PRODUCTION_DATABASE_URL_UNPOOLED`.
- **Tests:** PGlite applies the same generated files in `drizzle/`.

## Backups (book 3.8)
Check Neon's restore window on your plan. Before each production migration: rehearse on a Neon branch, then export
with `pg_dump` to a drive only you can reach. A restore loses audit rows written after the backup.

## Which ticket creates what
| Ticket | Tables |
| :--- | :--- |
| 1 | units, tenants, household_members, the two database roles (+ seed) |
| 2 | audit_log (+ trigger) |
| 3 | quarter_inputs, flag_snapshots, view current_flags |
| 3 | (also) sync_runs |
| 4 | sync transaction, manager_alerts for sync alerts, `finished_at` rule on sync_runs |
| 5 | referrals |
| 6 | overrides (+ OVERRIDE_APPROVAL alerts) |
| 7 | manager_alert decisions, prepared_actions (+ trigger) |

## Settled points
1. Household per quarter: counts are kept in each snapshot; the member list itself is current only. Enough for the pilot.
2. One tenant per unit: tenancy history is Out for the pilot; the tenant-keyed history survives a later tenancy table.
