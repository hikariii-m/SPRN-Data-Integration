import Link from "next/link";
import { FlagBadge } from "@/components/FlagBadge";
import { FLAG_ORDER } from "@/lib/flags";
import { dict } from "@/i18n";
import { getLang } from "@/lib/session";
import { describeReasons } from "@/lib/reasons";
import { formatAuditTime } from "@/lib/audit";
import { countByFlag, getRecords, getSyncAlerts, getSyncInfo, getTransitions } from "@/lib/records";

export async function generateMetadata() {
  return { title: dict(await getLang()).sync.metaTitle };
}

export default async function SyncResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  const { done } = await searchParams;
  const lang = await getLang();
  const t = dict(lang);
  const { latest, previousQuarter } = await getSyncInfo();
  if (!latest) {
    return (
      <main className="mx-auto flex max-w-[1360px] flex-col gap-4 px-4 pb-10 pt-7 sm:px-8">
        <Link href="/" className="text-sm font-medium text-teal no-underline">{t.common.backToDashboard}</Link>
        <h1 className="text-[26px] font-semibold">{t.sync.title}</h1>
        <p className="text-sm text-muted">{t.sync.notSynced}</p>
      </main>
    );
  }
  const records = await getRecords();
  const before = countByFlag(records, "previous");
  const after = countByFlag(records, "current");
  const transitions = await getTransitions();
  const alerts = await getSyncAlerts(latest.quarter, t);

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 pb-10 pt-7 sm:px-8">
      <Link href="/" className="text-sm font-medium text-teal no-underline">{t.common.backToDashboard}</Link>

      {done === "1" && (
        <div role="status" className="rounded-xl border border-[#cde6e3] bg-teal-soft px-5 py-4 text-sm text-teal-dark">
          <strong className="font-semibold">{t.sync.completeStrong}</strong>
          {t.sync.completeRest(latest.quarter)}
        </div>
      )}

      <div>
        <h1 className="text-[26px] font-semibold">
          {t.sync.title} · {previousQuarter ? `${previousQuarter} → ` : ""}{latest.quarter}
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          {t.sync.sources(formatAuditTime(latest.finishedAt, t))}
        </p>
      </div>

      <section aria-label={t.sync.summary} className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">{t.sync.unitsRecalculated}</div>
          <div className="text-[30px] font-semibold">{records.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">{t.sync.flagsChanged}</div>
          <div className="text-[30px] font-semibold">{transitions.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">{t.sync.alertsSent}</div>
          <div className="text-[30px] font-semibold">{alerts.length}</div>
        </div>
      </section>

      <section aria-labelledby="counts-title" className="rounded-xl border border-line bg-white p-5">
        <h2 id="counts-title" className="mb-3 text-base font-semibold">{t.sync.countsTitle}</h2>
        <div className="flex flex-wrap gap-3">
          {FLAG_ORDER.map((f) => (
            <div key={f} className="flex min-w-36 flex-1 items-center justify-between gap-3 rounded-lg bg-canvas px-4 py-3">
              <FlagBadge flag={f} lang={lang} />
              <span className="font-mono text-sm">
                {before[f]} → <strong className="font-semibold">{after[f]}</strong>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="changes-title" className="overflow-hidden rounded-xl border border-line bg-white">
        <h2 id="changes-title" className="border-b border-line-soft px-5 py-4 text-base font-semibold">
          {t.sync.changesTitle}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
                <th scope="col" className="px-5 py-2.5 font-medium">{t.common.unit}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t.common.tenant}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t.sync.change}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t.sync.why}</th>
                <th scope="col" className="px-5 py-2.5"><span className="sr-only">{t.common.action}</span></th>
              </tr>
            </thead>
            <tbody>
              {transitions.length === 0 && (
                <tr className="border-t border-line-soft">
                  <td colSpan={5} className="px-5 py-4 text-muted">{t.sync.noChanges}</td>
                </tr>
              )}
              {transitions.map(({ record, from, to }) => (
                <tr key={record.tenant.id} className="border-t border-line-soft align-top">
                  <td className="px-5 py-3 font-mono text-[13px]">{record.tenant.unit}</td>
                  <td className="px-3 py-3">{record.tenant.name}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="inline-flex items-center gap-2">
                      <FlagBadge flag={from} lang={lang} /> <span aria-label={t.sync.to}>→</span> <FlagBadge flag={to} lang={lang} />
                    </span>
                  </td>
                  <td className="px-3 py-3 text-muted">{describeReasons(record.current.reasons, t)[0]}</td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`/tenants/${record.tenant.id}`} className="font-medium text-teal no-underline">
                      {t.common.openDossier}<span className="sr-only">{t.common.forTenant(record.tenant.name)}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="alerts-title" className="rounded-xl border border-line bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="alerts-title" className="text-base font-semibold">{t.sync.alertsTitle}</h2>
          <Link href="/manager" className="text-sm font-medium text-teal no-underline">{t.sync.openManager}</Link>
        </div>
        {alerts.length === 0 && <p className="text-sm text-muted">{t.sync.noAlerts}</p>}
        <ul className="flex flex-col gap-2 text-sm">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-flag-red-bg px-2 py-0.5 text-[11px] font-semibold text-flag-red-fg">{t.priority[a.priority]}</span>
              <span className="font-medium">{t.alertKind[a.kind]}</span>
              <span className="text-muted">· {a.title}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{t.sync.redNote(t.flags.RED.label)}</p>
      </section>
    </main>
  );
}
