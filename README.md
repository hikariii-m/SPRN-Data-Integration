# SPRN Socioeconomic Data Integration Module (MVP)

Tenancy monitoring and allocation integrity for JPN-managed PPR, piloted on a
modeled dataset for PPR Lembah Subang 2. See `BRIEF.md` and `architecture.md`.

> **Prototype status.** Every tenant, name, IC reference and figure is synthetic.
> Everything shown is read from the database except override requests, which are
> still in memory until ticket 6. The demo seed has Q1–Q3 synced; pressing **Run
> Quarterly MyGDX Sync** computes and saves Q4 on the server, in one transaction. Actions (referrals, overrides,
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

## Re-running the demo

The sync saves Q4 for good, so a second press says "Nothing new to sync". To demo it again on a
preview, put that preview's Neon branch back to its starting point and rebuild:

1. In Vercel, open the project's **Storage** tab (https://vercel.com/kor20/data_integration) and open the Neon database.
2. In Neon, go to **Branches**, click the preview's branch (e.g. `preview/ticket-4-sync`), and choose **Reset from parent**.
   That empties it back to production's state (migrated, no data).
3. In Vercel → **Deployments** (https://vercel.com/kor20/data_integration/deployments), open that preview's latest
   deployment → **⋯ → Redeploy**. The build migrates and reseeds the branch (Q1–Q3 synced, Q4 waiting).

Never reset or reseed production (`main`).

## Deploy

GitHub → Vercel. Each pull request gets a preview URL on its own Neon branch; the build
(`vercel-build`) migrates and seeds that branch only when `VERCEL_ENV=preview`. Merging to `main`
deploys production, which is migrated only by the manual "Migrate production database" GitHub Action
(secret `PRODUCTION_DATABASE_URL_UNPOOLED`).
