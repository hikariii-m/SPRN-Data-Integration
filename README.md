# SPRN Socioeconomic Data Integration Module (MVP)

Tenancy monitoring and allocation integrity for JPN-managed PPR, piloted on a
modeled dataset for PPR Lembah Subang 2. See `architecture.md` and the project brief.

> **Prototype status.** Every tenant, name, IC reference and figure is synthetic.
> Actions (referrals, overrides, approvals) update the screen but are not saved.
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
npm install
npm run dev        # http://localhost:3000
npm test           # flag engine tests
npm run typecheck
```

## Deploy

GitHub → Vercel. Each pull request gets a preview URL; merging to `main` deploys production.
No environment variables are needed yet.
