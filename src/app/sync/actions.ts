"use server";

// The Sync button's server action. The browser only asks "run the sync"; the
// server picks the quarter, computes every flag and saves it in one transaction
// (src/db/sync.ts). Until ticket 8 the sync always runs as the Officer.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { runSync, type SyncResult } from "@/db/sync";

export async function runSyncAction(): Promise<void> {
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
