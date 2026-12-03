import Link from "next/link";
import { TenantRegister, type RegisterRow } from "@/components/TenantRegister";
import { B40_LIMIT_IS_PLACEHOLDER, B40_PCHI_LIMIT_SEN } from "@/config/thresholds";
import { CURRENT_QUARTER, LAST_SYNC_AT } from "@/data/seed";
import { FLAGS, FLAG_ORDER, formatSen, parseFlag } from "@/lib/flags";
import { countByFlag, getRecords } from "@/lib/records";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ flag?: string }>;
}) {
  const { flag } = await searchParams;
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
            Quarter {CURRENT_QUARTER} · last synced {LAST_SYNC_AT} · {records.length} units in sample
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/sync"
            className="inline-flex h-11 items-center rounded-lg border border-[#c9d3dc] bg-white px-4 text-sm text-ink no-underline"
          >
            View last sync results
          </Link>
          <Link
            href="/sync?run=1"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-teal px-4 text-sm font-medium text-white no-underline hover:bg-teal-dark"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 11a8 8 0 0 0-14.9-4M4 13a8 8 0 0 0 14.9 4" />
              <path d="M4 4v4h4M20 20v-4h-4" />
            </svg>
            Run Quarterly MyGDX Sync
          </Link>
        </div>
      </div>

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
                {delta === 0 ? "No change since Q3" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} since Q3`}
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
