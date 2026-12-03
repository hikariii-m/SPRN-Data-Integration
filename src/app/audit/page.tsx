import Link from "next/link";
import type { AuditAction } from "@/lib/audit";
import { getAuditLog, getRecords } from "@/lib/records";

export const metadata = { title: "Audit log · SPRN" };

const ACTION_LABEL: Record<AuditAction, string> = {
  SYNC_COMPLETED: "Sync completed",
  FLAG_CHANGED: "Flag changed",
  ALERT_RAISED: "Alert raised",
  REFERRAL_SUBMITTED: "Referral submitted",
  OVERRIDE_REQUESTED: "Override requested",
  ALERT_APPROVED: "Alert approved",
  ALERT_REJECTED: "Alert rejected",
};

export default async function AuditLogPage() {
  const entries = await getAuditLog();
  const units = new Map((await getRecords()).map((r) => [r.tenant.id, r.tenant.unit]));

  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 pb-10 pt-7 sm:px-8">
      <div>
        <h1 className="text-[26px] font-semibold">Audit log</h1>
        <p className="mt-1.5 text-sm text-muted">
          Read-only, newest first. Entries are never edited or deleted: the database itself refuses any change.
        </p>
      </div>

      <section aria-label="Audit entries" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
                <th scope="col" className="px-5 py-2.5 font-medium">When</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Actor</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Action</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Unit</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-line-soft align-top">
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-[13px] text-muted">{e.at}</td>
                  <td className="whitespace-nowrap px-3 py-3">{e.actor}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="rounded bg-[#e3ecf2] px-2 py-0.5 text-xs text-navy-2">{ACTION_LABEL[e.action as AuditAction] ?? e.action}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[13px]">
                    {e.tenantId ? (
                      <Link href={`/tenants/${e.tenantId}`} className="text-teal no-underline">{units.get(e.tenantId) ?? e.tenantId}</Link>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-muted">{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
