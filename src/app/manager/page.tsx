import { ManagerBoard, type BoardAlert } from "@/components/ManagerBoard";
import { formatSen } from "@/lib/flags";
import { describeReasons } from "@/lib/reasons";
import { getAlerts, getDecidedAlerts, getRecords } from "@/lib/records";
import type { ManagerAlert } from "@/types/sprn";
import { overrideWarning } from "@/lib/overrideWarning";
import { can } from "@/lib/roles";
import { getRole } from "@/lib/session";

export const metadata = { title: "Manager centre · SPRN" };

export default async function ManagerCentrePage() {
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
      reasons: describeReasons(snap.reasons),
      history: r.history.slice(Math.max(0, at - 1), at + 1).map((h) => ({ quarter: h.quarter, pchiSen: h.pchiSen, flag: h.flag })),
      quartersOverLimit: snap.quartersOverLimit,
      arrears: snap.input.arrearsMonths ? `${formatSen(snap.input.arrearsSen)} · ${snap.input.arrearsMonths} months` : "None",
      overrideWarning: overrideWarning(a, r.display, snap, r.current.quarter),
    }];
  });
  const open = toBoard(await getAlerts());
  const decided = toBoard(await getDecidedAlerts());

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-7 sm:px-8">
      <div>
        <h1 className="text-[26px] font-semibold">Manager notification centre</h1>
        <p className="mt-1.5 text-sm text-muted">
          Cases that need the Housing Manager&apos;s sign-off. Every decision is recorded in the audit log.
        </p>
      </div>
      <ManagerBoard open={open} decided={decided} canDecide={can(await getRole(), "decide")} />
    </main>
  );
}
