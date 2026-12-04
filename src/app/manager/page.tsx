import { ManagerBoard, type BoardAlert } from "@/components/ManagerBoard";
import { formatSen } from "@/lib/flags";
import { describeReasons } from "@/lib/reasons";
import { getAlerts, getDecidedAlerts, getRecords } from "@/lib/records";
import type { ManagerAlert } from "@/types/sprn";
import { overrideWarning } from "@/lib/overrideWarning";
import { can } from "@/lib/roles";
import { getLang, getRole } from "@/lib/session";
import { dict } from "@/i18n";

export async function generateMetadata() {
  return { title: dict(await getLang()).manager.metaTitle };
}

export default async function ManagerCentrePage() {
  const lang = await getLang();
  const t = dict(lang);
  const records = new Map((await getRecords()).map((r) => [r.tenant.id, r]));
  const toBoard = (list: ManagerAlert[]): BoardAlert[] => list.flatMap((a) => {
    const r = records.get(a.tenantId);
    if (!r) return [];
    // Everything on the card describes the result of the alert's own quarter, which may be older than the latest.
    const i = r.history.findIndex((h) => h.quarter === a.quarter);
    const at = i >= 0 ? i : r.history.length - 1;
    const snap = r.history[at];
    return [{
      ...a,
      flag: snap.flag,
      reasons: describeReasons(snap.reasons, t),
      history: r.history.slice(Math.max(0, at - 1), at + 1).map((h) => ({ quarter: h.quarter, pchiSen: h.pchiSen, flag: h.flag })),
      quartersOverLimit: snap.quartersOverLimit,
      arrears: snap.input.arrearsMonths ? t.common.arrearsMonths(formatSen(snap.input.arrearsSen), snap.input.arrearsMonths) : t.common.none,
      overrideWarning: overrideWarning(a, r.display, snap, r.current.quarter, t),
    }];
  });
  const open = toBoard(await getAlerts(t));
  const decided = toBoard(await getDecidedAlerts(t));

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-7 sm:px-8">
      <div>
        <h1 className="text-[26px] font-semibold">{t.manager.title}</h1>
        <p className="mt-1.5 text-sm text-muted">
          {t.manager.intro}
        </p>
      </div>
      <ManagerBoard key={lang} open={open} decided={decided} canDecide={can(await getRole(), "decide")} lang={lang} />
    </main>
  );
}
