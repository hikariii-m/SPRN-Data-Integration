# TICKETS: back-end build plan

Read with `BRIEF.md`, `CLAUDE.md` and `DATABASE.md`. One ticket per branch, each under an hour, the app working
after every one. Every ticket: discuss approach → owner OK → build on a branch → checks green → review by a
different model (Sonnet) → fix → owner merges.

## Status
| # | Ticket | Status |
| :- | :--- | :--- |
| 0 | Housekeeping: BRIEF.md, CLAUDE.md, vercel.json (Next.js, sin1, Node 22), CI checks; lockfile + `npm ci` | Done |
| — | Database design (`DATABASE.md`, reviewed) | Done |
| 1 | Neon + Drizzle setup, two database roles, units / tenants / household_members, seed; dashboard and dossier read them from the database | Done |
| 2 | audit_log with append-only trigger; audit page reads it | Done |
| 3 | quarter_inputs, flag_snapshots, view current_flags (and the sync_runs table); integer engine; engine and dossier read from the database | Done |
| 4 | Sync button as one transaction; creates manager_alerts for sync alerts; writes snapshots, alerts and audit rows; pages show saved results only | Done |
| 5 | Referrals: server-side validation, agency matches the flag, one per agency per result, unique submit_key, audit row, shown as "submitted" | Done |
| 6 | Override requests: reason required, raises a Manager alert, one pending per tenant, decision lives on the alert | Done |
| 7 | Manager decisions: conditional update, comment required to reject, prepared actions (hardship → rent restructuring plan), approved overrides change the displayed flag, referrals follow it, outdated overrides cannot be approved | Done |
| 8 | Role switch enforced on the server (toggle, no sign-in); warning on sync alerts for a tenant shown with an approved override | Done |
| 9 | Bahasa Malaysia / English switch on every screen | Done |
| 10 | Errors and logging pass (log error code, constraint and message only: drizzle errors carry SQL parameters); security checklist (book 4.4); smoke test (book 4.12) | Done |
| 11a | Visual refresh, part 1: design tokens (calm blue-grey palette, Inter self-hosted), sidebar, accent that follows the acting role, Putrajaya sketch, dashboard | In review |
| 11b | Visual refresh, part 2: tenant file, Manager centre (role banner), sync results, audit log, dialogs, error pages | |

## Owner decisions so far
- Build in web chats (no local machine); package installs allowed in Claude's network settings.
- Neon via the Vercel Marketplace (Vercel-managed), AWS Singapore, connected to Production and Preview only.
- Only the owner runs production migrations, after a rehearsal on a Neon branch.
- Sonnet reviews each ticket's diff; the builder never reviews itself.
- Vertical slices, in the order above.
- Production is migrated only by the manual "Migrate production database" GitHub Action (secret
  `PRODUCTION_DATABASE_URL_UNPOOLED`). It is seeded with the synthetic demo data only through the owner-run
  "Seed production with demo data" Action (ticket 10, decision E).
- Neon keeps two branches: `main` (production) and `preview` (shared by all previews; guarded against pointing at
  production).
- Screens default to English, with a BM | EN switch in the header (cookie, no audit entry). BM terms chosen by the
  owner: Pusat Pengurusan (Manager centre), Kemaskini Data (quarterly sync). Agency acronyms (JKM, LHDN, PADU, ICU JPM,
  KPKT, PR1MA, JPN) are official Malay names and stay as they are in both languages.

## How each ticket is checked (no secret ever enters a chat)
| Check | Where | Database |
| :--- | :--- | :--- |
| While building | The chat | PGlite (Postgres inside the test process) |
| On every pull request | GitHub Actions | PGlite (same tests as in the chat) |
| Click-through | Vercel preview | The Neon branch Vercel creates for that preview |
| Live | Production | Neon main, migrated by the owner |

## First steps of the first web-chat session
1. `npm install`, commit `package-lock.json`, switch CI from `npm install` to `npm ci`.
2. Then ticket 1, starting with "Let's discuss approach".
