# BRIEF: SPRN Socioeconomic Data Integration Module (MVP)  (one page, no more)

## Purpose
For: Nurul, 35, a JPN PPR Housing Management / Operations Officer who handles tenant eligibility,
rental arrears and resident issues.
Problem today: rental arrears keep compounding across the 20+ PPR schemes JPN manages, and household
data sits in separate systems (PADU, LHDN, eKasih) with no single view in SPRN. Nurul cannot tell a
family that *cannot* pay from one that *will not* pay, or spot tenants who have outgrown PPR, without
manual checks and paper audits.
Pilot: one scheme, PPR Lembah Subang 2. Arrears come from SPRN's current records for that PPR.
Success looks like: for every unit in the pilot, Nurul sees its flag and why, can tell hardship
arrears (Amber) from wilful default (Purple), and sends each case to the matching agency. First real
test: a JPN officer like Nurul runs the "Done means" walkthrough unaided, with no prompting.

## The five flags (thresholds follow the current government threshold, see note)
- Green: compliant and eligible, no arrears. Lease renews without manual work.
- Yellow: income near the limit (within 10%), or over it for one quarter. Monitor; re-verify income.
- Amber: in arrears and income at or under the limit. Cannot pay: refer for welfare and restructuring.
- Purple: in arrears and income over the limit. Will not pay: prepare an arrears-recovery case.
- Red: income over the limit for 2 quarters in a row, no arrears. Outgrown PPR: prepare a 60-day
  reassessment notice and transition plan.
Flag → agency: Amber → eKasih (ICU JPM) / JKM · Yellow → LHDN / PADU · Purple → JPN Finance / Legal ·
Red → PR1MA / KPKT Rent-to-Own.
Note: the income limit follows the current official threshold (DOSM HIES 2024: B40 households earn
under RM5,860 a month). JPN confirms how it converts to the per-person index (PCHI), the arrears rule
and the household weights before the database stage.

## Scope
In (version 1):
- A dashboard placing every pilot unit in one of the five flags, filterable by flag, block or name
- A quarterly sync button that recalculates flags from mocked PADU, LHDN, eKasih and SPRN data
- A tenant dossier showing declared vs verified data and the reasons for the flag
- One-way agency referrals from the dossier, shown as "submitted"
- Officer flag overrides with a written reason; the Housing Manager approves or rejects with a comment
- A Manager centre for Red transitions, arrears escalations (Purple, or arrears rising two quarters
  running) and overrides; approving prepares the notice or case, JPN issues it outside the system
- An append-only audit log of every sync, referral, override and decision
- Every screen in Bahasa Malaysia and English, switchable
Out (not in version 1), with the reason:
- Live MyGDX/agency APIs: the MVP proves the workflow on mocked data; revisit for a production pilot
- Real tenant data or real MyKAD numbers: no sign-in or data review yet; demo uses masked, made-up IC references
- Sign-in and full roles: one officer and one manager, switched by a toggle; revisit before real data
- Tenant portal or mobile app: Nurul is the user; revisit after the officer workflow is proven
- Rent payments or collection: tenants already pay online in SPRN; this module only reads arrears
- Sending notices, letters, email or SMS: every notice needs a human decision; JPN issues them
- Tracking agency replies to referrals: referrals go out only; revisit once agencies can reply
- Bulk actions, export or print: one case at a time is enough for the pilot; revisit with real volumes
- Editing tenant data by hand: data comes only from the sync, so it matches the source systems
- Tenancy applications and allocation: a separate SPRN process
- Reports and trends over time: the quarter history in each dossier is enough for the pilot
- Other PPR schemes: Lembah Subang 2 only; revisit after the pilot
- A scheduled, automatic sync: an officer presses the button; revisit when it must run unattended
- A phone layout: built for a laptop at the office; tablet and phone later
- Changing thresholds inside the app: they live in one config file until JPN signs them off

## Functionality (user stories)
- As an officer, I can see the count per flag and filter the register, so that I deal with Amber, Purple and Red cases first.
- As an officer, I can run the quarterly sync and see which tenants changed flag, so that I act on what is new this quarter.
- As an officer, I can open a dossier and read why a tenant is flagged, so that I can justify any referral or override to my Manager.
- As an officer, I can refer a tenant to the agency that matches their flag, so that hardship cases reach welfare help.
- As an officer, I can propose a different flag with a written reason and later see the Manager's decision, so that evidence the system missed is weighed.
- As the Housing Manager, I can approve or reject Red transitions, arrears escalations and overrides with a comment, so that nothing goes to a tenant without my sign-off.
- As the Manager or an auditor, I can read who did what and when, so that any complaint or dispute can be traced.
- As a user, I can switch the screens between Bahasa Malaysia and English, so that I work in my preferred language.

## Data, money and people
We store: units, tenants, household members, quarterly agency data (income, household, eKasih status, arrears), flag history, referrals, overrides, Manager decisions, audit log.
Money: none collected or paid here. Rent and arrears are read from SPRN, displayed and stored as whole sen.
Personal data: names, household make-up, income, poverty and OKU status, and a masked IC reference (all made up in the MVP). Officer and Manager see every unit in the pilot; tenants see nothing.

## Rules that must never break
- The browser never decides a flag: every flag comes from the server, and a test proves each rule.
- Nothing prepared for a tenant (reassessment notice, recovery case) exists until the Housing Manager approves it.
- An override never replaces the engine's result on record; both are kept and both are shown.
- The audit log has no edit or delete path, and every sync, referral, override and decision writes one entry.
- Only masked, made-up IC references exist in the MVP; no full IC number is ever stored or sent to an agency.

## Done means
On a laptop, in under five minutes, with the demo data (12 units, scripted so at least one tenant
turns Amber and one turns Red): run the sync; filter to Amber and open a tenant who turned Amber; read
why; submit an eKasih/JKM referral and see it marked "submitted"; switch to the Manager, approve a Red
transition and reject an override with a comment; switch the screen to Bahasa Malaysia; see each step
in the audit log, timestamped.
