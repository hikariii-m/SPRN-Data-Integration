import Link from "next/link";
import { TenantRegister, type RegisterRow } from "@/components/TenantRegister";
import { B40_LIMIT_IS_PLACEHOLDER, B40_PCHI_LIMIT_SEN } from "@/config/thresholds";
import { PILOT_SITE } from "@/data/seed";
import { FLAGS, FLAG_ORDER, formatSen, parseFlag } from "@/lib/flags";
import { SyncButton } from "@/components/SyncButton";
import { syncNotice } from "@/lib/syncNotice";
import { can } from "@/lib/roles";
import { getLang, getRole } from "@/lib/session";
import { dict } from "@/i18n";
import { formatAuditTime } from "@/lib/audit";
import { countByFlag, getAlerts, getRecords, getSyncInfo, getTransitions } from "@/lib/records";
import type { FlagStatus } from "@/types/sprn";

const card = "rounded-[18px] border border-line bg-white shadow-card";

/**
 * A line naming a quarter, e.g. "No change since 2026-Q3". On screen the quarter's hyphen does not break
 * (a narrow card never splits "2026-" from "Q3"); screen readers, search and copy get the plain text.
 */
function Quarterly({ text, quarter }: { text: (quarter: string) => string; quarter: string }) {
  return (
    <>
      <span aria-hidden="true">{text(quarter.replace("-", "\u2011"))}</span>
      <span className="sr-only">{text(quarter)}</span>
    </>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ flag?: string; sync?: string }>;
}) {
  const { flag, sync } = await searchParams;
  const { latest, previousQuarter } = await getSyncInfo();
  const role = await getRole();
  const lang = await getLang();
  const t = dict(lang);
  // A refusal notice is stale once the person has switched to a role that may sync.
  const notice = sync === "wrong_role" && can(role, "sync") ? undefined : syncNotice(sync, t);
  const initialFlag = parseFlag(flag);
  const records = await getRecords();
  const now = countByFlag(records, "displayed"); // approved overrides applied (current_flags)
  // The "since last quarter" change compares the engine's results only, so an approved override is not read as a change.
  const engineNow = countByFlag(records, "current");
  const before = countByFlag(records, "previous");
  const changed = (await getTransitions()).length;
  const alerts = await getAlerts(t);
  const shownFlag = new Map(records.map((r) => [r.tenant.id, r.display.flag]));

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
        ? t.dashboard.arrearsShort(formatSen(r.current.input.arrearsSen), r.current.input.arrearsMonths)
        : null,
      flag: r.display.flag,
      overridden: r.display.overridden,
      change: prev && prev !== r.current.flag ? `${t.flags[prev].label} → ${t.flags[r.current.flag].label}` : t.dashboard.noChange,
    };
  });

  const bars = [
    ...(previousQuarter ? [{ quarter: previousQuarter, counts: before }] : []),
    ...(latest ? [{ quarter: latest.quarter, counts: engineNow }] : []),
  ];
  const describeBar = (counts: Record<FlagStatus, number>) => FLAG_ORDER.map((f) => `${t.flags[f].label} ${counts[f]}`).join(", ");

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-7 px-5 pb-12 pt-8 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {latest && <span className="text-[13px] text-muted">{t.dashboard.eyebrow(PILOT_SITE, latest.quarter)}</span>}
          <h1 className="text-[30px] font-semibold tracking-tight">{t.dashboard.title}</h1>
          <p className="text-sm text-muted">
            {latest ? t.dashboard.lastSynced(formatAuditTime(latest.finishedAt, t), records.length) : t.dashboard.notSynced}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/sync"
            className="inline-flex h-11 items-center rounded-xl border border-accent-border bg-white px-[18px] text-sm font-medium text-ink no-underline hover:border-dusty"
          >
            {t.dashboard.viewLastSync}
          </Link>
          {can(role, "sync") ? <SyncButton lang={lang} /> : <span className="text-sm text-muted">{t.dashboard.officerRunsSync}</span>}
        </div>
      </div>

      {notice && (
        <div role="status" className={`rounded-2xl border px-5 py-4 text-sm ${notice.tone}`}>
          {notice.text(latest?.quarter, latest ? formatAuditTime(latest.finishedAt, t) : undefined)}
        </div>
      )}

      <section aria-label={t.dashboard.flagSummary} className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
        {FLAG_ORDER.map((f) => {
          const delta = engineNow[f] - before[f];
          const active = initialFlag === f;
          return (
            <Link
              key={f}
              href={active ? "/" : `/?flag=${f.toLowerCase()}`}
              aria-current={active ? "true" : undefined}
              className={`flex flex-col gap-2.5 rounded-2xl border bg-white px-[18px] pb-4 pt-[18px] text-ink no-underline shadow-card transition-colors ${
                active ? "border-accent ring-1 ring-accent" : "border-line hover:border-accent-border"
              }`}
            >
              <span className={`flex items-center gap-2 text-[13px] font-semibold ${FLAGS[f].text}`}>
                <span aria-hidden="true" className={`size-2 rounded-full ${FLAGS[f].dot}`} />
                {t.flags[f].label}
              </span>
              <span className="text-[34px] font-semibold leading-none tracking-tight">{now[f]}</span>
              <span className="min-h-8 text-xs text-muted">{t.flags[f].category}</span>
              <span className={`text-xs font-medium ${delta === 0 ? "text-muted" : "text-accent"}`}>
                {!previousQuarter
                  ? "\u00a0"
                  : delta === 0
                    ? <Quarterly text={(q) => t.dashboard.noChangeSince(q)} quarter={previousQuarter} />
                    : <Quarterly text={(q) => t.dashboard.changeSince(`${delta > 0 ? "+" : "−"}${Math.abs(delta)}`, q)} quarter={previousQuarter} />}
              </span>
            </Link>
          );
        })}
      </section>

      <div className="flex flex-wrap gap-4">
        <section aria-labelledby="dist-title" className={`flex min-w-0 flex-[3_1_420px] flex-col gap-[18px] px-6 py-[22px] ${card}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="dist-title" className="text-[17px] font-semibold">{t.dashboard.distributionTitle}</h2>
            <span className="text-xs text-muted">{t.dashboard.distributionNote(records.length)}</span>
          </div>
          {bars.map((b) => (
            <div key={b.quarter} className="flex flex-col gap-2">
              <span className="text-[13px] text-muted">{b.quarter}</span>
              <div role="img" aria-label={`${b.quarter}: ${describeBar(b.counts)}`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-line-soft">
                {FLAG_ORDER.filter((f) => b.counts[f] > 0).map((f) => (
                  <div key={f} title={`${t.flags[f].label}: ${b.counts[f]}`} style={{ flexGrow: b.counts[f] }} className={FLAGS[f].dot} />
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-4 text-xs text-ink-soft">
            {FLAG_ORDER.map((f) => (
              <span key={f} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${FLAGS[f].dot}`} />
                {t.flags[f].label}
              </span>
            ))}
          </div>
          {previousQuarter && <p className="text-[13px] leading-relaxed text-muted">{t.dashboard.changedSummary(changed)}</p>}
        </section>

        <section
          aria-labelledby="waiting-title"
          className="flex min-w-0 flex-[2_1_320px] flex-col gap-1 rounded-[18px] border border-dusty/55 bg-white/80 px-6 py-[22px] backdrop-blur-md"
        >
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="waiting-title" className="text-[17px] font-semibold">{t.dashboard.waitingTitle}</h2>
            <Link href="/manager" className="text-[13px] font-medium text-accent no-underline hover:text-accent-strong">{t.dashboard.openCentre} <span aria-hidden="true">→</span></Link>
          </div>
          {alerts.length === 0 && <p className="py-2 text-sm text-muted">{t.dashboard.noWaiting}</p>}
          {alerts.slice(0, 5).map((a) => {
            const f = shownFlag.get(a.tenantId);
            return (
              <Link key={a.id} href="/manager" className="flex items-center gap-3 rounded-[10px] px-2 py-2.5 text-ink no-underline hover:bg-accent-tint/60">
                <span aria-hidden="true" className={`size-2 flex-none rounded-full ${f ? FLAGS[f].dot : "bg-dusty"}`} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium">{a.title}</span>
                  <span className="text-xs text-muted">{t.alertKind[a.kind]}</span>
                </span>
                <span
                  className={`ml-auto rounded-md px-2 py-[3px] text-[11px] font-semibold tracking-wide ${
                    a.priority === "HIGH" ? "bg-flag-red-bg text-flag-red-fg" : "bg-flag-yellow-bg text-flag-yellow-fg"
                  }`}
                >
                  {t.priority[a.priority]}
                </span>
              </Link>
            );
          })}
        </section>
      </div>

      <TenantRegister
        rows={rows}
        initialFlag={initialFlag ?? null}
        limitLabel={`${formatSen(B40_PCHI_LIMIT_SEN)}${B40_LIMIT_IS_PLACEHOLDER ? t.common.placeholderLimit : ""}`}
        lang={lang}
      />

      <div aria-hidden="true" className="h-0.5 rounded-full bg-gradient-to-r from-transparent via-kpkt/55 to-transparent" />
    </main>
  );
}
