# SECURITY: the book's checklist (4.4), checked for this MVP

Checked in ticket 10 against the code on the `ticket-10-hardening` branch. Each line is **Pass**, **Fixed** (changed
in ticket 10), **Not applicable** (the feature does not exist in the MVP), or **Accepted risk** (with the reason).
Re-check this list before any real tenant data is used (architecture.md §8.5: sign-in comes first).

| # | Check (book 4.4) | Result | How it holds here |
| :- | :--- | :--- | :--- |
| 1 | Every server route has an explicit access rule | **Accepted risk** | There is no sign-in in the MVP (BRIEF: "Sign-in and full roles" is Out), so every page is open, by design, and shows only synthetic data. Every action that changes data checks the acting role on the server first (`can()` in `src/lib/roles.ts`): sync, refer and override are the Officer's, decisions are the Housing Manager's, and a refusal saves nothing (tests in `roles`, `referrals`, `overrides`, `decisions`, `server`). **But the role is a cookie anyone can set**, so the role check says who is acting and is not security: anyone with the production address can act as either role, including running the one-time Q4 sync or deciding alerts on the demo data. Acceptable for a synthetic demo; sign-in comes before any real data (architecture.md §8.5). `/smoke/error` is open too: it fails on purpose, reads and changes nothing, and is not indexed. There are no webhooks or payment links. |
| 2 | All input is validated on the server with Zod; amounts come from the database | **Pass** | Each server action checks its form with Zod (`src/lib/referrals.ts`, `overrides.ts`, `decisions.ts`) before anything is saved. The agency, the flag and every amount come from the database, never from the form. Money is whole sen (integers). |
| 3 | No `sql.raw` with user input; no SQL built by gluing text | **Pass** | All queries go through Drizzle with bound values. `sql.raw` appears only in `src/db/schema.ts`, to build check constraints and triggers from constants in the code (the quarter pattern, the agency and request-code lists); never from user input. |
| 4 | Rate limits on sign-in, sign-up, password reset, uploads and AI calls | **Not applicable** | None of these exist in the MVP. The one heavy action, the sync, can run only once per quarter (a unique sync run per quarter in the database), so repeated presses do nothing. |
| 5 | Cookies HttpOnly, Secure, SameSite=Lax; data-changing requests check `Origin`; nothing changes data on a `GET` | **Pass** (with row 1's caveat) | Both cookies (`sprn_role`, `sprn_lang`) are `httpOnly`, `sameSite: "lax"`, and `secure` in production builds (Vercel previews included). They hold only a role or language code; anything else falls back to the default. Every change goes through a Next.js Server Action (a `POST`); Next.js refuses an action whose `Origin` header names another site, and SameSite=Lax keeps the cookies off cross-site posts. That stops another website from acting through a visitor's browser (CSRF); it is not a sign-in (row 1). There are no route handlers, and pages only read. |
| 6 | No secret in a public variable, in the repo, or in a screenshot | **Pass** | No `NEXT_PUBLIC_` variables. Connection strings live only in Vercel and GitHub secrets; the repo's history holds only placeholders used in tests. A production password was once pasted into a chat; it was reset at once, so that string no longer works. Logs never print a connection string (`directDatabaseUrl` reports the variable name only). |
| 7 | Responses select only the fields the screen needs | **Pass** | Pages are rendered on the server; client components receive only what they show or submit: formatted text, codes, the unit code, tenant names, the officer's reason, and the alert id the decision form sends back. Tenant database ids (`tenants.id`) never leave the server. The IC reference is the masked synthetic `SYN-0000-xxxx`, which the database itself requires. |
| 8 | Error messages to users are generic; details go to logs | **Pass**, **Fixed** | Forms show plain messages; the error pages say "please try again" with no code. Logs carry the error name, the first line of its message (up to 300 characters), code and constraint (`describeError`); Drizzle's "Failed query" messages, which hold the SQL and its values, are never printed. **Fixed:** page reads now go through `safeRead` (`src/lib/records.ts`), so a failed read can no longer hand Next.js a database error that includes query values (test: `tests/logging.test.ts`). |
| 9 | Sign-in and reset messages do not reveal whether an account exists | **Not applicable** | No sign-in in the MVP. |
| 10 | Production browser source maps are off | **Pass** | `productionBrowserSourceMaps: false` in `next.config.ts`. |
| 11 | Only server code touches the database; its credentials never reach the browser | **Pass** | The connection string is read only in `src/db/connect.ts`, through `src/db/client.ts`, which imports `server-only` (the build fails if browser code imports it). No client component imports database code. The app signs in with the owner credentials from the server-only `DATABASE_URL_UNPOOLED` and then runs `SET ROLE sprn_app` on every connection, so its queries have only that role's narrow grants (DATABASE.md). Limiting which networks can reach Neon is separate setup, not done in the MVP. |

## Also done in ticket 10

- **Security headers** on every response (`next.config.ts`):
  - no framing by other sites (`frame-ancestors 'none'`, `X-Frame-Options: DENY`);
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - a `Permissions-Policy` turning off camera, microphone and location;
  - the `X-Powered-By` header removed.
- **No full Content-Security-Policy (accepted risk).** A strict script policy in Next.js needs a per-request nonce. That is more than a prototype on synthetic data needs; revisit before real data.
- **Dependencies.** `npm audit --omit=dev` reports 0 vulnerabilities. The PostCSS copy inside Next.js was pinned to a fixed version (`overrides` in `package.json`).
- **Dev-only advisories (accepted risk).** Remaining advisories are moderate and affect only development tools (Vitest, and drizzle-kit's esbuild). These never run on Vercel, and fixing them needs major-version upgrades.

- **Fonts (noted).** The IBM Plex fonts load from Google Fonts on each visit, so Google sees visitors' IP addresses. Self-hosting them (`next/font`) would avoid that; revisit before real users.
- **Search engines.** Every page asks search engines not to index it.
- **Production demo data (decision E).** The synthetic seed in production is permanent, because the audit log cannot be edited or deleted and production is never reset. The seed is all or nothing and refuses a database that already has data. Its workflow runs only from `main`, which is enforced by the `production` environment's branch rule and required reviewer.

## Never-break rules (BRIEF) and where they are enforced

- **Flags come from the server:** the engine is server-only, and the database refuses a snapshot without stored inputs.
- **Nothing is prepared before Manager approval:** prepared actions exist only on an approved alert (database trigger).
- **An override never replaces the engine result:** both are stored, and the displayed flag is a view.
- **The audit log has no edit or delete path:** append-only triggers, `ENABLE ALWAYS`.
- **No full IC number:** the database check on `ic_ref`, and an IC-pattern check on every free-text field, both in Zod on the server and as a database check.
