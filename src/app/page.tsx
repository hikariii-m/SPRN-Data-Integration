import Link from "next/link";
import { TenantRegister, type RegisterRow } from "@/components/TenantRegister";
import { B40_LIMIT_IS_PLACEHOLDER, B40_PCHI_LIMIT_SEN } from "@/config/thresholds";
import { FLAGS, FLAG_ORDER, formatSen, parseFlag } from "@/lib/flags";
import { SyncButton } from "@/components/SyncButton";
import { formatAuditTime } from "@/lib/audit";
import { countByFlag, getRecords, getSyncInfo } from "@/lib/records";

const INFO = "border-[#cde6e3] bg-teal-soft text-teal-dark";
const WARN = "border-flag-yellow/40 bg-flag-yellow-bg text-flag-yellow-fg";

/** Messages after the Sync button, keyed by the result the server sent back. */
const SYNC_NOTICE: Record<string, { tone: string; text: (quarter?: string, at?: string) => string }> = {
  nothing_to_sync: {
    tone: INFO,
    text: (q, at) => (q ? `Nothing new to sync: ${q} was already synced on ${at}.` : "Nothing to sync: no agency data has arrived yet."),
  },
  already_synced: { tone: INFO, text: (q, at) => `Another sync of ${q ?? "this quarter"} finished first (${at ?? "just now"}). Nothing was changed twice.` },
  incomplete: { tone: WARN, text: () => "Sync not run: agency data for the next quarter is missing for some units. Nothing was saved." },
  error: { tone: WARN, text: () => "The sync could not be completed and nothing was saved. Please try again; if it keeps failing, tell the system owner." },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ flag?: string; sync?: string }>;
}) {
  const { flag, sync } = await searchParams;
  const { latest, previousQuarter } = await getSyncInfo();
  const notice = SYNC_NOTICE[sync ?? ""];
  const initialFlag = parseFlag(flag);
  const records = await getRecords();
  const now = countByFlag(records, "current");
  const before = countByFlag(records, "previous");

  const rows: RegisterRow[] = records.map((r) => {
    const okuCount = r.tenant.members.filter((m) => m.oku).length;
    const notes = [okuCount ? `${okuCount} OKU` : null, r.current.input.ekasih !== "NONE" ? "eKasih" : null].filter(Boolean);
    const prev = r.previous?.flag;
    return {
      id: r.tenant.id,
      unit: r.tenant.unit,
      block: r.tenant.block,
      name: r.tenant.name,
      household: [String(r.tenant.members.length), ...notes].join(" · "),
      pchi: formatSen(r.current.pchiSen),
      arrears: r.current.input.arrearsMonths
        ? `${formatSen(r.current.input.arrearsSen)} · ${r.current.input.arrearsMonths} mo`
        : null,
      flag: r.current.flag,
      change: prev && prev !== r.current.flag ? `${FLAGS[prev].label} → ${FLAGS[r.current.flag].label}` : "No change",
    };
  });

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 pb-10 pt-7 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold">Operations dashboard</h1>
          <p className="mt-1.5 text-sm text-muted">
            {latest
              ? `Quarter ${latest.quarter} · last synced ${formatAuditTime(latest.finishedAt)} · ${records.length} units in sample`
              : "No quarter has been synced yet"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/sync"
            className="inline-flex h-11 items-center rounded-lg border border-[#c9d3dc] bg-white px-4 text-sm text-ink no-underline"
          >
            View last sync results
          </Link>
          <SyncButton />
        </div>
      </div>

      {notice && (
        <div role="status" className={`rounded-xl border px-5 py-4 text-sm ${notice.tone}`}>
          {notice.text(latest?.quarter, latest ? formatAuditTime(latest.finishedAt) : undefined)}
        </div>
      )}

      <section aria-label="Flag summary" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
        {FLAG_ORDER.map((f) => {
          const delta = now[f] - before[f];
          const active = initialFlag === f;
          return (
            <Link
              key={f}
              href={active ? "/" : `/?flag=${f.toLowerCase()}`}
              aria-current={active ? "true" : undefined}
              className={`flex flex-col gap-1.5 rounded-xl border bg-white px-4.5 py-4 text-ink no-underline ${
                active ? "border-teal ring-1 ring-teal" : "border-line hover:border-[#c9d3dc]"
              }`}
            >
              <span className={`flex items-center gap-2 text-[13px] font-medium ${FLAGS[f].text}`}>
                <span aria-hidden="true" className={`size-2.5 rounded-full ${FLAGS[f].dot}`} />
                {FLAGS[f].label}
              </span>
              <span className="text-[32px] font-semibold leading-tight">{now[f]}</span>
              <span className="text-xs text-muted">{FLAGS[f].category}</span>
              <span className={`text-xs ${FLAGS[f].text}`}>
                {!previousQuarter
                  ? "\u00a0"
                  : delta === 0
                    ? `No change since ${previousQuarter}`
                    : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} since ${previousQuarter}`}
              </span>
            </Link>
          );
        })}
      </section>

      <TenantRegister
        rows={rows}
        initialFlag={initialFlag ?? null}
        limitLabel={`${formatSen(B40_PCHI_LIMIT_SEN)}${B40_LIMIT_IS_PLACEHOLDER ? " (placeholder, not official)" : ""}`}
      />
    </main>
  );
}
