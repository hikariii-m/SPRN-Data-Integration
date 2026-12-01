# ARCHITECTURE: SPRN Socioeconomic Data Integration Module (MVP)

Floor plan for `BRIEF.md`. One page. If the brief and this file disagree, the brief wins and this file is fixed.
**Stack:** Next.js (App Router) · TypeScript · Tailwind · Zod · Drizzle · PostgreSQL on Neon · GitHub → Vercel
**Status:** Draft v0.3, option C (server-side logic, Neon database, sign-in deferred). Items marked **[DECIDE]** are open.

## 1. What runs where

| Browser (untrusted, display only) | Server (Next.js route handlers) | Database (Neon, reachable only from the server) |
| :--- | :--- | :--- |
| Dashboard, filters, dossier view, forms | Zod validation, PCHI and flag engine, sync, routing rules, alert rules, audit writes | Tenants, mock agency records, snapshots, referrals, alerts, audit log |
| Never computes a flag or writes the audit log | All decisions are made here | Append-only audit log enforced by the database itself |

The flag engine (`src/lib/statusEngine.ts`) is pure TypeScript and is imported only by server code.

## 2. Screens

| # | Screen | Route | Brief |
| :- | :--- | :--- | :--- |
| 1 | Operations dashboard: 5-colour counts, filterable register, **Run Quarterly MyGDX Sync** | `/` | 3A, 5.1 |
| 2 | Sync results: who changed flag, before/after counts, alerts raised | `/sync` | 3B, 5.2 |
| 3 | 360° dossier: declared vs verified, PCHI breakdown, reasons, quarter history | `/tenants/[id]` | 3B |
| 4 | Manager notification centre: open/decided alerts (role toggle in MVP) | `/manager` | 3C |
| 5 | Audit log: read-only, newest first | `/audit` | 3C, 5.3 |
| 6 | Agency referral (pop-up, from the dossier) | dialog | 3C, 5.3 |
| 7 | Override request (pop-up, from the dossier) | dialog | 3C |
| 8 | Approval detail (panel in the Manager centre) | panel | 3C |

**Prototype stage (current):** the screens run on synthetic seed data; the server runs the flag engine; actions update the screen only. The routes in §3 and tables in §4 arrive in later tickets.

## 3. Server routes

All routes are public in the MVP (synthetic data only, deployment behind Vercel protection). Each one validates input with Zod and returns generic errors to the user with the detail logged.

| Method & route | Does | Codes |
| :--- | :--- | :--- |
| `GET /api/tenants?flag&block&q` | Register list, only the fields the table needs | 200, 400 |
| `GET /api/tenants/[id]` | Dossier | 200, 404 |
| `POST /api/sync` | Runs one quarter in **one transaction**: recompute, snapshot, alerts, audit | 201, 409 (quarter already synced) |
| `POST /api/tenants/[id]/referrals` | Creates a referral; the agency defaults from the flag | 201, 400, 404, 409 (same agency already open) |
| `POST /api/tenants/[id]/overrides` | Officer override request, then a manager alert | 201, 400, 404 |
| `PATCH /api/overrides/[id]` | Manager approves or rejects | 200, 400, 404, 409 (already decided) |
| `PATCH /api/alerts/[id]` | Acknowledge or resolve | 200, 404 |
| `GET /api/alerts`, `GET /api/audit` | Feeds | 200 |

Every route that changes data writes its own audit row inside the same transaction. No GET changes data.

## 4. Tables (Drizzle schema, migrations via `npm run db:generate`, never `drizzle-kit push`)

| Table | Key columns | Rules |
| :--- | :--- | :--- |
| `units` | id, block, floor, monthly_rent_sen | Money is integer **sen** |
| `tenants` | id, unit_id, name, ic_ref, lease_start, declared_income_sen | `ic_ref` is a synthetic placeholder, never a real MyKAD |
| `household_members` | tenant_id, role, age, oku | Mock PADU |
| `lhdn_income` / `padu_profile` / `ekasih_status` | tenant_id, quarter, values | Mock agency sources, one row per quarter |
| `arrears` | tenant_id, quarter, amount_sen, months | Mock SPRN |
| `quarter_snapshots` | tenant_id, quarter, pchi, flag, reasons | **Unique (tenant_id, quarter)**, so a double-clicked sync can't run twice |
| `officer_overrides` | tenant_id, flag, reason, status, decided_at | Overrides never change the engine result; both are kept |
| `referrals` | tenant_id, agency, category, notes, status | Unique open referral per (tenant, agency) |
| `manager_alerts` | tenant_id, kind, priority, status | |
| `audit_log` | at, actor, action, tenant_id, detail | Database trigger blocks UPDATE and DELETE |

Seed data: `npm run db:seed`, only on a local database or a Neon branch, never production.

## 5. Flag engine (pure, server-only, constants in `src/config/thresholds.ts`)

PCHI = gross household income ÷ (adjusted household size + vulnerability weight). The first matching rule wins:

| # | Rule | Flag |
| :- | :--- | :--- |
| 1 | In arrears and PCHI > limit | 🟣 Purple (adds "also meets Red" if applicable) |
| 2 | In arrears and PCHI ≤ limit | 🟠 Amber |
| 3 | No arrears, over the limit for ≥ 2 consecutive quarters | 🔴 Red, plus a manager alert |
| 4 | No arrears, within ±10% of the limit, or over it for 1 quarter | 🟡 Yellow |
| 5 | Otherwise | 🟢 Green |

## 6. Outside services

| Service | Use | Secret |
| :--- | :--- | :--- |
| Neon | Database; production DB plus a branch per preview | `DATABASE_URL`, server-only, never a `NEXT_PUBLIC_` variable |
| Vercel | Hosting; previews on Neon branches, merging to `main` deploys production | None in code |
| MyGDX, PADU, LHDN, eKasih | **Not called.** Mocked as tables; production swaps in API clients behind the same functions | n/a |

## 7. Definition of done (every ticket)

1. It does what the ticket says, and you saw it work in a Vercel preview.
2. Tests cover the main path and at least one failure path. The engine has one test per rule in §5, plus the exact-limit and ±10% edges.
3. Input is validated on the server with Zod; flags and money are computed on the server only.
4. Users see a helpful error message; the detail is logged, and no `catch {}` swallows an error.
5. No secrets in code, the browser or the repo.
6. A different model reviewed the diff against the ticket, and every finding is fixed or answered.
7. Small commits with clear messages, merged through a pull request.

## 8. Could not place / [DECIDE]

1. **Per-capita B40 limit** value for the PCHI comparison.
2. **Arrears definition** (any unpaid month, or a minimum amount or number of months).
3. **Weights:** adjusted household size and the eKasih/OKU vulnerability weight.
4. **Purple over Red** precedence (§5, rule 1). Needs sign-off.
5. **Sign-in and roles** are deferred; the manager role is a toggle. This should be the first ticket after the MVP, before any real data.
6. **Brief update:** move "external database" from Out to In with the reason (a real append-only audit log), and add the never-break rules this file relies on.
