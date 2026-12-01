import { ManagerBoard, type BoardAlert } from "@/components/ManagerBoard";
import { getAlerts, getRecord } from "@/lib/records";

export const metadata = { title: "Manager centre · SPRN" };

export default function ManagerCentrePage() {
  const alerts: BoardAlert[] = getAlerts().flatMap((a) => {
    const r = getRecord(a.tenantId);
    if (!r) return [];
    return [{
      ...a,
      flag: r.current.flag,
      reasons: r.current.reasons,
      history: r.history.slice(-2).map((h) => ({ quarter: h.quarter, pchi: h.pchi, flag: h.flag })),
      quartersOverLimit: r.current.quartersOverLimit,
      arrears: r.current.input.arrearsMonths
        ? `RM ${r.current.input.arrearsRM.toLocaleString("en-MY")} · ${r.current.input.arrearsMonths} months`
        : "None",
    }];
  });

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-7 sm:px-8">
      <div>
        <h1 className="text-[26px] font-semibold">Manager notification centre</h1>
        <p className="mt-1.5 text-sm text-muted">
          Cases that need the Housing Manager&apos;s sign-off. Every decision is recorded in the audit log.
        </p>
      </div>
      <ManagerBoard alerts={alerts} />
    </main>
  );
}
