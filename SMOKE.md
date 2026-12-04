# SMOKE: the book's smoke test (4.12), adapted to this MVP

Production: <https://dataintegration-kor20.vercel.app>. Preview (shared `preview` branch, demo data):
`https://dataintegration-git-<branch>-kor20.vercel.app`.

**When to run what.** After every production deploy, run checks **1, 2, 5 and 6**: they change nothing. Checks **3 and
4** use up demo data (the Q4 sync runs once, and decided alerts stay decided), so run them on a **preview**, and on
production **only once**, for the real demonstration. The links below point at production; for a preview, swap the address.

The book's checks 2 to 4 assume sign-in, private orders and a money path. The MVP has none of those (BRIEF: sign-in is
Out, and no money is collected), so each is replaced by the nearest check that matters here, as noted.

| # | Check | Pass looks like |
| :- | :--- | :--- |
| 1 | The live URL loads | <https://dataintegration-kor20.vercel.app> opens over `https://` on a laptop and on a phone. The phone layout is Out (BRIEF), so on a phone it only has to open and be readable. |
| 2 | ~~Sign in works~~ → **The role switch works** | In the header, **Acting as → Housing Manager** shows Approve / Reject in the [Manager centre](https://dataintegration-kor20.vercel.app/manager). **Officer** shows "Read-only". |
| 3 | ~~A private page is private~~ → **A refused action saves nothing** | Open the [Manager centre](https://dataintegration-kor20.vercel.app/manager) as Housing Manager in tab 1, and switch to Officer in tab 2. Click Approve in tab 1: you see "Switch to the Housing Manager to decide this. Nothing was saved." The case stays Open, and the [audit log](https://dataintegration-kor20.vercel.app/audit) has no new entry. |
| 4 | ~~The one money path~~ → **The one workflow** (BRIEF, "Done means") | See "The five-minute run" below: every step works and appears in the audit log, timestamped. |
| 5 | An error page | A made-up address, e.g. <https://dataintegration-kor20.vercel.app/tenants/ls2-z-99-99>, shows a friendly "Page not found". The deliberate error page, <https://dataintegration-kor20.vercel.app/smoke/error>, shows "This page could not be loaded" in both languages, with no code or secrets on screen. |
| 6 | The error reached you | In [Vercel → data_integration → Logs](https://vercel.com/kor20/data_integration/logs), the error from check 5 appears as "Deliberate smoke-test error (SMOKE.md check 5)". |

## The five-minute run (check 4)

Needs the demo data: a preview, or production after the "Seed production with demo data" Action has run. The Q4 sync
can run **once** on production; to run the demo again, use a preview (DATABASE.md, "Seed and demo").

1. **Run the sync.** On the [dashboard](https://dataintegration-kor20.vercel.app/), acting as **Officer**, click **Run Quarterly MyGDX Sync**. Sync results show 2026-Q3 → 2026-Q4, flags changed, and alerts sent.
2. **Read why a tenant turned Amber.** Click the **Amber** card, open a tenant who turned Amber, and read "Why this household is flagged Amber".
3. **Refer them.** Click **Refer to eKasih** and submit. The dossier shows the referral as "Submitted".
4. **Approve a Red transition.** Switch to **Housing Manager**. In the [Manager centre](https://dataintegration-kor20.vercel.app/manager), approve a Red transition: it moves to Decided, with the 60-day notice and transition plan prepared.
5. **Reject an override with a comment.** Switch to **Officer**. Request an override on a dossier, for example [Nor Azlina bt Ismail](https://dataintegration-kor20.vercel.app/tenants/ls2-b-05-09). Then switch to **Housing Manager** and reject it with a comment of at least 10 characters.
6. **Switch to Bahasa Malaysia.** Click **BM** in the header: every screen switches; **EN** switches back.
7. **Check the audit log.** The [audit log](https://dataintegration-kor20.vercel.app/audit) shows each step above, timestamped in Malaysia time.
