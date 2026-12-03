// Reading and writing the audit log. There is no update or delete here, and the
// database refuses both anyway (migration 0003). Writes are for tickets 4 to 7,
// which call writeAudit inside the same transaction as the change it records.

import { desc, eq } from "drizzle-orm";
import { parseAuditInput, type AuditInput } from "@/lib/audit";
import type { Db } from "./connect";
import { auditLog, tenants, units } from "./schema";

/** Validates the entry (Zod) and inserts it. Pass the transaction of the change being recorded. */
export async function writeAudit(db: Db, input: AuditInput): Promise<{ id: number }> {
  const entry = parseAuditInput(input);
  const [row] = await db
    .insert(auditLog)
    .values({
      actorRole: entry.actorRole,
      action: entry.action,
      tenantId: entry.tenantId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      detail: entry.detail,
      ...(entry.at ? { at: entry.at } : {}),
    })
    .returning({ id: auditLog.id });
  return row;
}

export interface AuditRow {
  id: number;
  at: Date;
  actorRole: string;
  action: string;
  unitCode: string | null;
  detail: unknown;
}

/** Newest first; optionally one unit's entries. Capped so the page stays light. */
export async function loadAuditLog(db: Db, opts: { unitCode?: string; limit?: number } = {}): Promise<AuditRow[]> {
  const query = db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      actorRole: auditLog.actorRole,
      action: auditLog.action,
      unitCode: units.code,
      detail: auditLog.detail,
    })
    .from(auditLog)
    .leftJoin(tenants, eq(auditLog.tenantId, tenants.id))
    .leftJoin(units, eq(tenants.unitId, units.id))
    .$dynamic();
  if (opts.unitCode) query.where(eq(units.code, opts.unitCode));
  return query.orderBy(desc(auditLog.at), desc(auditLog.id)).limit(opts.limit ?? 500);
}
