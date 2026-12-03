"use server";

// The Sync button's server action. The browser only asks "run the sync"; the
// server picks the quarter, computes every flag and saves it in one transaction
// (src/db/sync.ts). Only the Officer may run it (checked here, ticket 8).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { runSync, type SyncResult } from "@/db/sync";
import { can } from "@/lib/roles";
import { getRole } from "@/lib/session";

export async function runSyncAction(): Promise<void> {
  const role = await getRole();
  if (!can(role, "sync")) {
    console.warn(`[sync] refused: acting as ${role}`); // nothing changed, so no audit entry (ticket 8, D)
    redirect("/?sync=wrong_role");
  }
  let result: SyncResult;
  try {
    result = await runSync(getDb());
  } catch (err) {
    console.error("[sync] failed:", describeError(err));
    redirect("/?sync=error");
  }
  // redirect() works by throwing, so it stays outside the try block above.
  if (result.status === "synced") {
    revalidatePath("/", "layout"); // every page, incl. the Manager badge, shows the new quarter
    redirect("/sync?done=1");
  }
  redirect(`/?sync=${result.status}`);
}
