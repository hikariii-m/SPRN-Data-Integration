import Link from "next/link";
import { notFound } from "next/navigation";
import { DossierActions } from "@/components/DossierActions";
import { FlagBadge } from "@/components/FlagBadge";
import { B40_LIMIT_IS_PLACEHOLDER } from "@/config/thresholds";
import { formatAuditTime } from "@/lib/audit";
import { AGENCIES, DEFAULT_AGENCY, FLAGS, formatSen, formatTenths, requestLabel } from "@/lib/flags";
import { describeReasons } from "@/lib/reasons";
import { getAuditForTenant, getPendingOverride, getRecord, getReferrals } from "@/lib/records";
import { can } from "@/lib/roles";
import { getRole } from "@/lib/session";

const ROLE_LABEL = { HEAD: "Head", SPOUSE: "Spouse", ADULT: "Adult", CHILD: "Child" } as const;
const EKASIH_LABEL = { NONE: "Not registered", MISKIN: "Miskin", MISKIN_TEGAR: "Miskin tegar" } as const;

export default async function TenantDossierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await getRecord(id);
  if (!record) notFound();

  const { tenant: seed, current, history, display } = record;
  const ekasih = current.input.ekasih;
  const okuCount = seed.members.filter((m) => m.oku).length;
  // Display only: whole percent change from integer sen (Math.round, halves round up).
  const incomeChange = seed.declaredIncomeSen === 0 ? 0 : Math.round(((current.input.incomeSen - seed.declaredIncomeSen) * 100) / seed.declaredIncomeSen);
  const audit = await getAuditForTenant(seed.id);
  const referrals = await getReferrals(seed.id);
  const pendingOverride = await getPendingOverride(seed.id);
  const role = await getRole();
  // One referral per agency per flag result: already done for this result?
  // Referrals follow the displayed flag (an approved override counts; ticket 7, decision C).
  const currentReferral = referrals.find((r) => r.quarter === current.quarter && r.agency === DEFAULT_AGENCY[display.flag]);
  const f = FLAGS[current.flag];

  const compare = [
    { label: "Gross household income", before: `${formatSen(seed.declaredIncomeSen)} / mo`, now: `${formatSen(current.input.incomeSen)} / mo`, source: "LHDN" },
    { label: "Household size", before: String(seed.declaredHouseholdSize), now: String(seed.members.length), source: "PADU" },
    { label: "OKU members", before: "—", now: String(okuCount), source: "PADU" },
    { label: "Poverty registry", before: "—", now: EKASIH_LABEL[ekasih], source: "eKasih" },
    {
      label: "Rental arrears",
      before: "None",
      now: current.input.arrearsMonths ? `${formatSen(current.input.arrearsSen)} · ${current.input.arrearsMonths} months` : "None",
      source: "SPRN",
    },
  ];

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-6 sm:px-8">
      <Link href="/" className="text-sm font-medium text-teal no-underline">← Back to register</Link>

      <section className="flex flex-wrap items-center justify-between gap-5 rounded-xl border border-line bg-white px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{seed.name}</h1>
            <FlagBadge flag={display.flag} withCategory size="md" />
          </div>
          {display.overridden && (
            <span className="text-sm text-muted">
              Override approved by the Housing Manager · engine result <span className={`font-medium ${FLAGS[current.flag].text}`}>{FLAGS[current.flag].label}</span> kept on record
            </span>
          )}
          <span className="text-sm text-muted">
            Unit <span className="font-mono">{seed.unit}</span> · Lease since {seed.leaseStart} · Rent {formatSen(seed.monthlyRentSen)}/mo · IC ref{" "}
            <span className="font-mono">{seed.icRef}</span>
          </span>
        </div>
        {can(role, "refer") ? (
          <DossierActions
            unitId={seed.id}
            tenantName={seed.name}
            unit={seed.unit}
            flag={current.flag}
            displayFlag={display.flag}
            referredOn={currentReferral ? formatAuditTime(currentReferral.createdAt) : undefined}
            pendingOverride={pendingOverride ? { proposedFlag: pendingOverride.proposedFlag, since: formatAuditTime(pendingOverride.createdAt) } : undefined}
          />
        ) : (
          <p className="max-w-xs text-sm text-muted">Referrals and override requests are made by the Officer. Decisions are in the Manager centre.</p>
        )}
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
          <section className={`rounded-xl border px-5.5 py-4.5 ${f.panel}`}>
            <h2 className={`mb-2.5 text-base font-semibold ${f.text}`}>{display.overridden ? `Why the engine flagged ${f.label}` : `Why this household is flagged ${f.label}`}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {describeReasons(current.reasons).map((r) => <li key={r}>{r}</li>)}
              {incomeChange !== 0 && (
                <li>Verified income is {Math.abs(incomeChange)}% {incomeChange < 0 ? "lower" : "higher"} than declared at onboarding.</li>
              )}
              {(okuCount > 0 || ekasih !== "NONE") && (
                <li>
                  {okuCount > 0 ? `${okuCount} OKU member(s)` : "No OKU members"}
                  {ekasih !== "NONE" ? `; registered ${EKASIH_LABEL[ekasih]} in eKasih.` : "."}
                </li>
              )}
            </ul>
            <p className="mt-3 text-sm font-medium">Recommended action: <span className="font-normal">{f.action}</span></p>
          </section>

          <section className="flex flex-col gap-3.5 rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="text-base font-semibold">Per Capita Household Index</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Term label="Gross household income (LHDN)" value={formatSen(current.input.incomeSen)} />
              <span aria-hidden="true" className="text-xl text-faint">÷</span>
              <span className="text-xl text-faint">(</span>
              <Term label="Adjusted household size" value={formatTenths(current.household.adjustedSizeTenths)} />
              <span aria-hidden="true" className="text-xl text-faint">+</span>
              <Term label="Vulnerability weight (eKasih, OKU)" value={formatTenths(current.household.vulnerabilityTenths)} />
              <span className="text-xl text-faint">)</span>
              <span aria-hidden="true" className="text-xl text-faint">=</span>
              <Term label="PCHI" value={formatSen(current.pchiSen)} highlight={f.badge} />
            </div>
            <span className="text-xs text-muted">
              Limit {formatSen(current.limitSen)}
              {B40_LIMIT_IS_PLACEHOLDER ? " (placeholder, not official)" : ""} · weights are proposed values pending JPN sign-off
            </span>
          </section>

          <section className="overflow-hidden rounded-xl border border-line bg-white">
            <h2 className="border-b border-line-soft px-5.5 py-4 text-base font-semibold">Declared vs verified</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
                    <th scope="col" className="px-5.5 py-2.5 font-medium">Indicator</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">At onboarding</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Verified now</th>
                    <th scope="col" className="px-5.5 py-2.5 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {compare.map((c) => (
                    <tr key={c.label} className="border-t border-line-soft">
                      <td className="px-5.5 py-3">{c.label}</td>
                      <td className="px-3 py-3 text-muted">{c.before}</td>
                      <td className="px-3 py-3 font-medium">{c.now}</td>
                      <td className="px-5.5 py-3">
                        <span className="rounded bg-[#e3ecf2] px-2 py-0.5 text-xs text-navy-2">{c.source}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <section className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="mb-3 text-base font-semibold">Quarter history</h2>
            <ol className="flex flex-col gap-2.5">
              {history.map((h) => (
                <li key={h.quarter} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-mono text-[13px] text-muted">{h.quarter}</span>
                  <span className="font-mono text-[13px]">{formatSen(h.pchiSen)}</span>
                  <FlagBadge flag={h.flag} />
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="mb-3 text-base font-semibold">Household (PADU)</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {seed.members.map((m, i) => (
                <li key={i} className="flex justify-between">
                  <span>{m.role === "HEAD" ? `${seed.name.split(" ")[0]} · head` : ROLE_LABEL[m.role]}</span>
                  <span className="text-muted">{m.age}{m.oku ? " · OKU" : ""}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="referrals-title" className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 id="referrals-title" className="mb-3 text-base font-semibold">Referrals</h2>
            {referrals.length === 0 ? (
              <p className="text-sm text-muted">No referrals yet.</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {referrals.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{AGENCIES[r.agency].name}</span>
                      <span className="rounded bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal-dark">Submitted</span>
                    </span>
                    <span className="text-[13px] text-muted">{r.requests.map((code) => requestLabel(r.agency, code)).join(" · ")}</span>
                    <span className="text-xs text-muted">{formatAuditTime(r.createdAt)} · for the {r.quarter} result · by Officer</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="mb-3 text-base font-semibold">Activity</h2>
            {audit.length === 0 ? (
              <p className="text-sm text-muted">No activity this quarter.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-[13px] text-muted">
                {audit.map((a) => (
                  <li key={a.id}>{a.at} · {a.actor} · {a.detail}</li>
                ))}
              </ul>
            )}
            <Link href="/audit" className="mt-3 inline-block text-sm font-medium text-teal no-underline">Full audit log →</Link>
          </section>
        </aside>
      </div>
    </main>
  );
}

function Term({ label, value, highlight }: { label: string; value: string; highlight?: string }) {
  return (
    <div className={`flex flex-col rounded-lg px-3.5 py-2.5 ${highlight ?? "bg-canvas"}`}>
      <span className="text-xs opacity-80">{label}</span>
      <span className="font-mono text-lg">{value}</span>
    </div>
  );
}
