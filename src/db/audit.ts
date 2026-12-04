// Reading and writing the audit log. There is no update or delete here, and the
// database refuses both anyway (migration 0003). Writes are for tickets 4 to 7,
// which call writeAudit inside the same transaction as the change it records.

import { desc, eq } from "drizzle-orm";
import { parseAuditInput, type AuditInput } from "@/lib/audit";
import type { Db } from "./connect";
import { auditLog, tenants, units } from "./schema";

/**
 * Validates the entry (Zod) and inserts it, timestamped by the database clock.
 * Pass the transaction of the change being recorded. Callers cannot set the time.
 */
export function writeAudit(db: Db, input: AuditInput): Promise<{ id: number }> {
  return insertAudit(db, input);
}

/**
 * SEED ONLY: loads an earlier entry with its original time. Owner role, demo
 * branches, or production once through the owner-run demo seed Action. Never call from app code.
 */
export function insertSeedAudit(db: Db, input: AuditInput, at: Date): Promise<{ id: number }> {
  return insertAudit(db, input, at);
}

async function insertAudit(db: Db, input: AuditInput, at?: Date): Promise<{ id: number }> {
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
      ...(at ? { at } : {}),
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
