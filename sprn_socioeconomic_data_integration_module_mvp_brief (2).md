# Project Brief: SPRN Socioeconomic Data Integration Module (MVP)

**Project Title:** Socioeconomic Data Integration Module for SPRN: Tenancy Monitoring and Allocation Integrity in JPN-Managed PPR  
**Target Pilot Scope:** PPR Lembah Subang 2 (Modeled MVP Dataset)  
**Tech Stack:** Next.js (App Router), TypeScript, Tailwind CSS  
**Repository & Deployment:** GitHub $\rightarrow$ Vercel  

---

## 1. Purpose & User Persona

### Target User
* **Name:** Nurul, 35
* **Role:** PPR Housing Management / Operations Officer (Jabatan Perumahan Negara, JPN)
* **Core Responsibilities:** Tenant eligibility • Rental arrears • Applications • Resident issues

### Core Pain Points Addressed
1. **Compounding Arrears:** Persistent rental arrears increase year-on-year (reaching RM21M across federal PPR schemes), threatening financial and maintenance sustainability.
2. **Fragmented Information:** Household socioeconomic data is scattered across separate government systems (PADU, LHDN, eKasih) with no unified view inside SPRN.
3. **Delayed Interventions:** Manual verification, paper audits, and slow inter-agency coordination delay timely action.
4. **Operational Blindspots:** Limited visibility into real-time household circumstances makes it difficult to distinguish between families needing monitoring, welfare assistance, or eligibility reassessment (*pemutihan*).

---

## 2. MVP Scope & Core Capabilities

This MVP demonstrates a focused, interactive proof-of-concept built in TypeScript that simulates cross-agency socioeconomic integration for frontline housing operations.

### In-Scope (MVP Build)
* **Simulated Inter-Agency Data Integration:** Mocked JSON/TypeScript data pipelines combining SPRN tenancy records with **PADU** (household size & cost-of-living), **eKasih / ICU JPM** (poverty & vulnerability registry), and **LHDN** (verified taxable income).
* **5-Color Status Flagging Engine:** Automated classification of every tenant unit based on an adjusted **Per Capita Household Index (PCHI)** and rental arrears status.
* **Manager Notification Center:** Automated alert queue notifying the Housing Manager of high-priority status shifts (e.g., consecutive quarters exceeding B40 limits or escalating arrears) and pending override approvals.
* **Inter-Agency Referral & Issue Submission:** One-click workflow allowing Nurul to route tenant cases directly to relevant agencies (e.g., referring hardship cases to **eKasih/JKM**, escalating wilful defaulters to **JPN Legal/Finance**, or directing over-qualified tenants to **PR1MA / Rent-to-Own**).

### Out-of-Scope (Post-MVP / Production)
* Live production MyGDX API connections and real MyKAD cryptographic hashing.
* External production database provisioning (MVP uses deterministic in-memory TypeScript seed data for instant Vercel deployment).
* Tenant-facing self-service mobile portal and multi-role RBAC authentication.

---

## 3. Core Functionalities & User Workflow

The application empowers Nurul to **identify tenant categories**, **detect underlying problems**, and **direct tenants to the right agencies** through three core workflows:

### A. Identify Tenant Categories (5-Color Status Engine)
Using the Per Capita Household Index:
$$\text{PCHI} = \frac{\text{Total Gross Household Income (LHDN/PADU)}}{\text{Adjusted Household Size} + \text{Vulnerability Weight (eKasih)}}$$

Tenants are automatically categorized into five actionable flags:

| Flag | Category | Condition (PCHI & Arrears) | System & Officer Action |
| :--- | :--- | :--- | :--- |
| **🟢 Green** | Compliant & Eligible | $\text{PCHI} \le \text{B40 Limit}$ & No Arrears | Automated lease renewal (no manual intervention needed). |
| **🟡 Yellow** | Boundary / Monitor | $\text{PCHI}$ within $\pm10\%$ of B40 threshold | Scheduled pre-audit monitoring for volatile/gig income. |
| **🟠 Amber** | Vulnerable Hardship | $\text{PCHI} \le \text{B40 Limit}$ + Rental Arrears | **Inability to pay:** Trigger rent restructuring & welfare referral. |
| **🟣 Purple** | Wilful Default | $\text{PCHI} > \text{B40 Limit}$ + Rental Arrears | **Refusal to pay:** Issue formal debt recovery notice. |
| **🔴 Red** | Over-Qualified | $\text{PCHI} > \text{B40 Limit}$ (2+ consecutive quarters) | Initiate 60-day reassessment notice & 6-month transition plan. |

### B. Detect Problems (360° Household Dossier & Batch Sync Simulator)
* **Interactive Sync Simulation:** A **"Run Quarterly MyGDX Sync"** button recalculates PCHI scores across the seed dataset in real time, demonstrating how income growth or newly recorded arrears dynamically shift tenant flags.
* **Problem Diagnosis View:** Clicking any tenant opens a 360° dossier contrasting declared onboarding income against updated LHDN/PADU/eKasih indicators—immediately revealing *why* a household is flagged.

### C. Notify Manager & Direct Tenants to Related Agencies
* **Manager Notification Feed:** Flags critical cases requiring Housing Manager sign-off (e.g., 🔴 Red flag transition notices or manual officer overrides) with an immutable audit log.
* **Agency Issue & Referral Routing:** Inside each flagged tenant's dossier, Nurul can select and submit a structured referral ticket to the appropriate external agency:
  * **🟠 Amber $\rightarrow$ eKasih (ICU JPM) / JKM:** Submit welfare aid & medical/OKU assistance request.
  * **🔴 Red $\rightarrow$ PR1MA / KPKT Rent-to-Own (RTO):** Submit housing transition & off-boarding placement referral.
  * **🟣 Purple $\rightarrow$ JPN Finance / Legal Unit:** Submit verified ability-to-pay dossier for administrative arrears recovery.
  * **🟡 Yellow $\rightarrow$ LHDN / PADU Verification:** Request updated income verification check.

---

## 4. TypeScript Architecture & Project Structure

Designed for clean type safety on GitHub and zero-config deployment on Vercel:

```text
sprn-mvp/
├── brief.md                     # Project charter & MVP technical specification
├── src/
│   ├── types/
│   │   └── sprn.ts              # Core interfaces (Tenant, FlagStatus, AgencyReferral, ManagerAlert)
│   ├── lib/
│   │   └── statusEngine.ts      # Pure TS logic for PCHI calculation & 5-color flag rules
│   ├── data/
│   │   └── seedTenants.ts       # Sample dataset modeled on PPR Lembah Subang 2
│   ├── components/
│   │   ├── DashboardStats.tsx   # 5-color KPI summary cards & filter bar
│   │   ├── TenantTable.tsx      # Searchable/filterable resident register
│   │   ├── TenantDossier.tsx    # 360° profile modal + Agency Referral submission form
│   │   └── ManagerAlerts.tsx    # Notification drawer for manager escalation & audit logs
│   └── app/
│       └── page.tsx             # Main JPN Operations Dashboard
├── package.json
└── tsconfig.json
```

---

## 5. MVP Success Criteria (Demo Readiness)
1. **Instant Visibility:** Nurul can filter a realistic sample of PPR units by color flag and immediately distinguish hardship arrears (🟠) from wilful default (🟣).
2. **Dynamic Reassessment:** Triggering a simulated quarterly sync updates tenant statuses accurately based on TypeScript PCHI rules.
3. **Closed-Loop Action:** Submitting an agency referral or escalating a notification to the Housing Manager updates the UI state and records a timestamped entry in the audit log.