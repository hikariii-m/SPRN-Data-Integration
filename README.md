# SPRN Socioeconomic Data Integration Module (MVP)

Tenancy monitoring and allocation integrity for JPN-managed PPR, piloted on a
modeled dataset for PPR Lembah Subang 2. See `BRIEF.md` and `architecture.md`.

> **Prototype status.** Every tenant, name, IC reference and figure is synthetic.
> Tenants, quarter inputs, flag snapshots and the audit log are read from the
> database. Until the Sync button (ticket 4), the latest quarter (Q4) is computed
> on read and not saved; alerts and override requests are still in memory. Actions (referrals, overrides,
> approvals) update the screen but are not saved.
> The B40 per-capita limit (`src/config/thresholds.ts`) is a **placeholder**, not
> an official figure, and the household and vulnerability weights are proposals
> pending JPN sign-off.

## Screens

| # | Screen | Route |
|---|---|---|
| 1 | Operations dashboard (flag counts, filterable register) | `/` |
| 2 | Sync results (who changed flag, alerts raised) | `/sync` |
| 3 | Tenant dossier (360° view, PCHI breakdown, history) | `/tenants/[id]` |
| 4 | Manager notification centre | `/manager` |
| 5 | Audit log (read-only) | `/audit` |
| 6 | Agency referral (pop-up) | from the dossier |
| 7 | Override request (pop-up) | from the dossier |
| 8 | Approval detail | inside the Manager centre |

## How it works

- `src/data/seed.ts`: synthetic agency data (PADU, LHDN, eKasih, SPRN arrears) per quarter.
- `src/lib/statusEngine.ts`: pure PCHI calculation and 5-colour flag rules.
- `src/lib/records.ts`: **server-only**; runs the engine over the seed and derives alerts and the audit log.
  The browser receives results only and never decides a flag.
- `src/config/thresholds.ts`: every policy number in one place.

## Run locally

```bash
npm ci
npm test           # flag engine + database tests (PGlite, no server needed)
npm run typecheck
```

The pages need a database: `DATABASE_URL_UNPOOLED` (Neon *direct* connection string, owner role).
To try a Neon branch by hand: `npm run db:migrate`, then `ALLOW_SEED=1 npm run db:seed`, then `npm run dev`.

Database scripts:

| Script | Does |
| :--- | :--- |
| `npm run db:generate` | Generates a migration in `drizzle/` from `src/db/schema.ts` (never `drizzle-kit push`) |
| `npm run db:migrate` | Applies migrations to `DATABASE_URL_UNPOOLED` |
| `npm run db:seed` | Loads the 12 synthetic tenants; refuses production, needs `ALLOW_SEED=1` outside a Vercel preview |

## Deploy

GitHub → Vercel. Each pull request gets a preview URL on its own Neon branch; the build
(`vercel-build`) migrates and seeds that branch only when `VERCEL_ENV=preview`. Merging to `main`
deploys production, which is migrated only by the manual "Migrate production database" GitHub Action
(secret `PRODUCTION_DATABASE_URL_UNPOOLED`).
