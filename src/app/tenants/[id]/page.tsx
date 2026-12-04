import Link from "next/link";
import { notFound } from "next/navigation";
import { DossierActions } from "@/components/DossierActions";
import { FlagBadge } from "@/components/FlagBadge";
import { B40_LIMIT_IS_PLACEHOLDER } from "@/config/thresholds";
import { formatAuditTime } from "@/lib/audit";
import { DEFAULT_AGENCY, FLAGS, formatSen, formatTenths, requestLabel } from "@/lib/flags";
import { dict, localMonthYear } from "@/i18n";
import { describeReasons } from "@/lib/reasons";
import { getAuditForTenant, getPendingOverride, getRecord, getReferrals } from "@/lib/records";
import { can } from "@/lib/roles";
import { getLang, getRole } from "@/lib/session";

export default async function TenantDossierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await getRecord(id);
  if (!record) notFound();
  const lang = await getLang();
  const t = dict(lang);
  const d = t.dossier;

  const { tenant: seed, current, history, display } = record;
  const ekasih = current.input.ekasih;
  const okuCount = seed.members.filter((m) => m.oku).length;
  // Display only: whole percent change from integer sen (Math.round, halves round up).
  const incomeChange = seed.declaredIncomeSen === 0 ? 0 : Math.round(((current.input.incomeSen - seed.declaredIncomeSen) * 100) / seed.declaredIncomeSen);
  const audit = await getAuditForTenant(seed.id, t);
  const referrals = await getReferrals(seed.id);
  const pendingOverride = await getPendingOverride(seed.id);
  const role = await getRole();
  // One referral per agency per flag result: already done for this result?
  // Referrals follow the displayed flag (an approved override counts; ticket 7, decision C).
  const currentReferral = referrals.find((r) => r.quarter === current.quarter && r.agency === DEFAULT_AGENCY[display.flag]);
  const f = FLAGS[current.flag];
  const flagLabel = t.flags[current.flag].label;

  const compare = [
    { label: d.grossIncome, before: t.common.perMonth(formatSen(seed.declaredIncomeSen)), now: t.common.perMonth(formatSen(current.input.incomeSen)), source: "LHDN" },
    { label: d.householdSize, before: String(seed.declaredHouseholdSize), now: String(seed.members.length), source: "PADU" },
    { label: d.okuLabel, before: "—", now: String(okuCount), source: "PADU" },
    { label: d.povertyRegistry, before: "—", now: t.ekasih[ekasih], source: "eKasih" },
    {
      label: d.rentalArrears,
      before: t.common.none,
      now: current.input.arrearsMonths ? t.common.arrearsMonths(formatSen(current.input.arrearsSen), current.input.arrearsMonths) : t.common.none,
      source: "SPRN",
    },
  ];

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-6 sm:px-8">
      <Link href="/" className="text-sm font-medium text-teal no-underline">{t.common.backToRegister}</Link>

      <section className="flex flex-wrap items-center justify-between gap-5 rounded-xl border border-line bg-white px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{seed.name}</h1>
            <FlagBadge flag={display.flag} lang={lang} withCategory size="md" />
          </div>
          {display.overridden && (
            <span className="text-sm text-muted">
              {d.overrideApproved}<span className={`font-medium ${FLAGS[current.flag].text}`}>{flagLabel}</span>{d.keptOnRecord}
            </span>
          )}
          <span className="text-sm text-muted">
            {d.unit} <span className="font-mono">{seed.unit}</span> · {d.leaseSince(localMonthYear(seed.leaseStart, lang))} · {d.rent(formatSen(seed.monthlyRentSen))} · {d.icRef}{" "}
            <span className="font-mono">{seed.icRef}</span>
          </span>
        </div>
        {can(role, "refer") ? (
          <DossierActions
            key={lang} // a switch of language clears messages shown in the old one
            unitId={seed.id}
            tenantName={seed.name}
            unit={seed.unit}
            flag={current.flag}
            displayFlag={display.flag}
            referredOn={currentReferral ? formatAuditTime(currentReferral.createdAt, t) : undefined}
            pendingOverride={pendingOverride ? { proposedFlag: pendingOverride.proposedFlag, since: formatAuditTime(pendingOverride.createdAt, t) } : undefined}
            lang={lang}
          />
        ) : (
          <p className="max-w-xs text-sm text-muted">{d.officerOnly}</p>
        )}
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
          <section className={`rounded-xl border px-5.5 py-4.5 ${f.panel}`}>
            <h2 className={`mb-2.5 text-base font-semibold ${f.text}`}>{display.overridden ? d.whyEngine(flagLabel) : d.whyHousehold(flagLabel)}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {describeReasons(current.reasons, t).map((r) => <li key={r}>{r}</li>)}
              {incomeChange !== 0 && (
                <li>{d.incomeChange(Math.abs(incomeChange), incomeChange < 0)}</li>
              )}
              {(okuCount > 0 || ekasih !== "NONE") && (
                <li>
                  {okuCount > 0 ? d.okuMembers(okuCount) : d.noOku}
                  {ekasih !== "NONE" ? d.ekasihRegistered(t.ekasih[ekasih]) : "."}
                </li>
              )}
            </ul>
            <p className="mt-3 text-sm font-medium">{d.recommended} <span className="font-normal">{t.flags[current.flag].action}</span></p>
          </section>

          <section className="flex flex-col gap-3.5 rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="text-base font-semibold">{d.pchiTitle}</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Term label={d.termIncome} value={formatSen(current.input.incomeSen)} />
              <span aria-hidden="true" className="text-xl text-faint">÷</span>
              <span className="text-xl text-faint">(</span>
              <Term label={d.termSize} value={formatTenths(current.household.adjustedSizeTenths)} />
              <span aria-hidden="true" className="text-xl text-faint">+</span>
              <Term label={d.termVulnerability} value={formatTenths(current.household.vulnerabilityTenths)} />
              <span className="text-xl text-faint">)</span>
              <span aria-hidden="true" className="text-xl text-faint">=</span>
              <Term label={d.termPchi} value={formatSen(current.pchiSen)} highlight={f.badge} />
            </div>
            <span className="text-xs text-muted">
              {d.limit(formatSen(current.limitSen))}
              {B40_LIMIT_IS_PLACEHOLDER ? t.common.placeholderLimit : ""}
              {d.weightsPending}
            </span>
          </section>

          <section className="overflow-hidden rounded-xl border border-line bg-white">
            <h2 className="border-b border-line-soft px-5.5 py-4 text-base font-semibold">{d.compareTitle}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
                    <th scope="col" className="px-5.5 py-2.5 font-medium">{d.indicator}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{d.atOnboarding}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{d.verifiedNow}</th>
                    <th scope="col" className="px-5.5 py-2.5 font-medium">{d.source}</th>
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
            <h2 className="mb-3 text-base font-semibold">{d.historyTitle}</h2>
            <ol className="flex flex-col gap-2.5">
              {history.map((h) => (
                <li key={h.quarter} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-mono text-[13px] text-muted">{h.quarter}</span>
                  <span className="font-mono text-[13px]">{formatSen(h.pchiSen)}</span>
                  <FlagBadge flag={h.flag} lang={lang} />
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="mb-3 text-base font-semibold">{d.householdTitle}</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {seed.members.map((m, i) => (
                <li key={i} className="flex justify-between">
                  <span>{m.role === "HEAD" ? d.head(seed.name.split(" ")[0]) : t.memberRole[m.role]}</span>
                  <span className="text-muted">{m.age}{m.oku ? " · OKU" : ""}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="referrals-title" className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 id="referrals-title" className="mb-3 text-base font-semibold">{d.referralsTitle}</h2>
            {referrals.length === 0 ? (
              <p className="text-sm text-muted">{d.noReferrals}</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {referrals.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{t.agencies[r.agency].name}</span>
                      <span className="rounded bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal-dark">{d.submitted}</span>
                    </span>
                    <span className="text-[13px] text-muted">{r.requests.map((code) => requestLabel(r.agency, code, t)).join(" · ")}</span>
                    <span className="text-xs text-muted">{d.referralMeta(formatAuditTime(r.createdAt, t), r.quarter)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-white px-5.5 py-4.5">
            <h2 className="mb-3 text-base font-semibold">{d.activityTitle}</h2>
            {audit.length === 0 ? (
              <p className="text-sm text-muted">{d.noActivity}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-[13px] text-muted">
                {audit.map((a) => (
                  <li key={a.id}>{a.at} · {a.actor} · {a.detail}</li>
                ))}
              </ul>
            )}
            <Link href="/audit" className="mt-3 inline-block text-sm font-medium text-teal no-underline">{d.fullAudit}</Link>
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
