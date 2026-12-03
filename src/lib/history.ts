// Builds a tenant's quarter history: stored snapshots as they are, then any
// quarter that has agency inputs but no snapshot yet, computed on read. Until
// the sync stores it (ticket 4), the current quarter is such a computed one.

import { classifyQuarter, DEFAULT_CONFIG, streakBefore, type EngineConfig, type MemberLike } from "@/lib/statusEngine";
import type { QuarterInput, Snapshot, SnapshotValues } from "@/types/sprn";

export function buildHistory(
  members: MemberLike[],
  inputs: QuarterInput[],
  stored: SnapshotValues[],
  cfg: EngineConfig = DEFAULT_CONFIG,
): Snapshot[] {
  const byQuarter = new Map(stored.map((s) => [s.quarter, s]));
  const quarters = [...new Set([...inputs.map((i) => i.quarter), ...stored.map((s) => s.quarter)])].sort();
  const inputByQuarter = new Map(inputs.map((i) => [i.quarter, i]));
  const out: Snapshot[] = [];
  for (const quarter of quarters) {
    const saved = byQuarter.get(quarter);
    if (saved) {
      out.push({ ...saved, stored: true });
      continue;
    }
    const input = inputByQuarter.get(quarter)!;
    out.push({ ...classifyQuarter(input, members, streakBefore(quarter, out.at(-1)), cfg), stored: false });
  }
  return out;
}
