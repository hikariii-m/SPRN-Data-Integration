import { ManagerBoard, type BoardAlert } from "@/components/ManagerBoard";
import { formatSen } from "@/lib/flags";
import { describeReasons } from "@/lib/reasons";
import { getAlerts, getDecidedAlerts, getRecords } from "@/lib/records";
import type { ManagerAlert } from "@/types/sprn";

export const metadata = { title: "Manager centre · SPRN" };

export default async function ManagerCentrePage() {
  const records = new Map((await getRecords()).map((r) => [r.tenant.id, r]));
  const toBoard = (list: ManagerAlert[]): BoardAlert[] => list.flatMap((a) => {
    const r = records.get(a.tenantId);
    if (!r) return [];
    return [{
      ...a,
      flag: r.current.flag,
      reasons: describeReasons(r.current.reasons),
      history: r.history.slice(-2).map((h) => ({ quarter: h.quarter, pchiSen: h.pchiSen, flag: h.flag })),
      quartersOverLimit: r.current.quartersOverLimit,
      arrears: r.current.input.arrearsMonths
        ? `${formatSen(r.current.input.arrearsSen)} · ${r.current.input.arrearsMonths} months`
        : "None",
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
      <ManagerBoard open={open} decided={decided} />
    </main>
  );
}
