import Link from "next/link";
import { FlagBadge } from "@/components/FlagBadge";
import { FLAGS, FLAG_ORDER } from "@/lib/flags";
import { describeReasons } from "@/lib/reasons";
import { formatAuditTime } from "@/lib/audit";
import { countByFlag, getAlerts, getRecords, getSyncInfo, getTransitions } from "@/lib/records";

export const metadata = { title: "Sync results · SPRN" };

export default async function SyncResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  const { done } = await searchParams;
  const { latest, previousQuarter } = await getSyncInfo();
  if (!latest) {
    return (
      <main className="mx-auto flex max-w-[1360px] flex-col gap-4 px-4 pb-10 pt-7 sm:px-8">
        <Link href="/" className="text-sm font-medium text-teal no-underline">← Back to dashboard</Link>
        <h1 className="text-[26px] font-semibold">Sync results</h1>
        <p className="text-sm text-muted">No quarter has been synced yet. Run the sync from the dashboard.</p>
      </main>
    );
  }
  const records = await getRecords();
  const before = countByFlag(records, "previous");
  const after = countByFlag(records, "current");
  const transitions = await getTransitions();
  const alerts = (await getAlerts()).filter((a) => a.kind !== "OVERRIDE_APPROVAL" && a.quarter === latest.quarter);

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 pb-10 pt-7 sm:px-8">
      <Link href="/" className="text-sm font-medium text-teal no-underline">← Back to dashboard</Link>

      {done === "1" && (
        <div role="status" className="rounded-xl border border-[#cde6e3] bg-teal-soft px-5 py-4 text-sm text-teal-dark">
          <strong className="font-semibold">Sync complete.</strong> {latest.quarter} was computed on the server from the
          mocked PADU, LHDN, eKasih and SPRN data and saved, with every change in the audit log.
        </div>
      )}

      <div>
        <h1 className="text-[26px] font-semibold">
          Sync results · {previousQuarter ? `${previousQuarter} → ` : ""}{latest.quarter}
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Quarterly MyGDX sync, {formatAuditTime(latest.finishedAt)}. Sources: PADU, LHDN, eKasih, SPRN arrears.
        </p>
      </div>

      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">Units recalculated</div>
          <div className="text-[30px] font-semibold">{records.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">Flags changed</div>
          <div className="text-[30px] font-semibold">{transitions.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-xs text-muted">Alerts sent to Manager</div>
          <div className="text-[30px] font-semibold">{alerts.length}</div>
        </div>
      </section>

      <section aria-labelledby="counts-title" className="rounded-xl border border-line bg-white p-5">
        <h2 id="counts-title" className="mb-3 text-base font-semibold">Flag counts, before and after</h2>
        <div className="flex flex-wrap gap-3">
          {FLAG_ORDER.map((f) => (
            <div key={f} className="flex min-w-36 flex-1 items-center justify-between gap-3 rounded-lg bg-canvas px-4 py-3">
              <FlagBadge flag={f} />
              <span className="font-mono text-sm">
                {before[f]} → <strong className="font-semibold">{after[f]}</strong>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="changes-title" className="overflow-hidden rounded-xl border border-line bg-white">
        <h2 id="changes-title" className="border-b border-line-soft px-5 py-4 text-base font-semibold">
          Tenants whose flag changed
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
                <th scope="col" className="px-5 py-2.5 font-medium">Unit</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Tenant</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Change</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Why</th>
                <th scope="col" className="px-5 py-2.5"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {transitions.length === 0 && (
                <tr className="border-t border-line-soft">
                  <td colSpan={5} className="px-5 py-4 text-muted">No tenant changed flag in this sync.</td>
                </tr>
              )}
              {transitions.map(({ record, from, to }) => (
                <tr key={record.tenant.id} className="border-t border-line-soft align-top">
                  <td className="px-5 py-3 font-mono text-[13px]">{record.tenant.unit}</td>
                  <td className="px-3 py-3">{record.tenant.name}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="inline-flex items-center gap-2">
                      <FlagBadge flag={from} /> <span aria-label="to">→</span> <FlagBadge flag={to} />
                    </span>
                  </td>
                  <td className="px-3 py-3 text-muted">{describeReasons(record.current.reasons)[0]}</td>
                  <td className="px-5 py-3 text-right">
                    <Link href={`/tenants/${record.tenant.id}`} className="font-medium text-teal no-underline">
                      Open dossier<span className="sr-only"> for {record.tenant.name}</span>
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
          <h2 id="alerts-title" className="text-base font-semibold">Alerts raised for the Housing Manager</h2>
          <Link href="/manager" className="text-sm font-medium text-teal no-underline">Open Manager centre →</Link>
        </div>
        {alerts.length === 0 && <p className="text-sm text-muted">No alerts were raised in this sync.</p>}
        <ul className="flex flex-col gap-2 text-sm">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-flag-red-bg px-2 py-0.5 text-[11px] font-semibold text-flag-red-fg">{a.priority}</span>
              <span className="font-medium">{a.kind === "RED_TRANSITION" ? "Red transition" : "Arrears escalation"}</span>
              <span className="text-muted">· {a.title}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{FLAGS.RED.label} transitions need Manager sign-off before any notice goes out.</p>
      </section>
    </main>
  );
}
