"use server";

// The Manager centre's Approve / Reject. Checked again here (Zod); the decision,
// any prepared actions and the audit entry are saved together, and only while
// the alert is still open. Only the Housing Manager may decide (checked here, ticket 8).

import { revalidatePath } from "next/cache";
import { can, wrongRoleMessage } from "@/lib/roles";
import { getRole } from "@/lib/session";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { decideAlert } from "@/db/decisions";
import { formatAuditTime, PREPARED_LABEL } from "@/lib/audit";
import { decisionForm, type DecisionFormState } from "@/lib/decisions";

export async function decideAlertAction(prev: DecisionFormState, data: FormData): Promise<DecisionFormState> {
  const text = (k: string) => (typeof data.get(k) === "string" ? (data.get(k) as string) : "");
  const raw = { alertId: text("alertId"), decision: text("decision"), comment: text("comment") };
  const keep = { values: { comment: raw.comment.slice(0, 2000) }, attempt: (prev.attempt ?? 0) + 1 };
  const role = await getRole();
  if (!can(role, "decide")) {
    console.warn(`[decision] refused: acting as ${role}`); // nothing changed, so no audit entry (ticket 8, D)
    return { ok: false, fieldErrors: { form: wrongRoleMessage("decide") }, ...keep };
  }
  const parsed = decisionForm.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: DecisionFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) fieldErrors[issue.path[0] === "comment" ? "comment" : "form"] ??= issue.message;
    return { ok: false, fieldErrors, ...keep };
  }

  try {
    const result = await decideAlert(getDb(), parsed.data, role);
    switch (result.status) {
      case "decided": {
        revalidatePath("/", "layout"); // badge, Manager centre, dashboard flags, dossier, audit log
        const prepared = result.prepared.map((k) => PREPARED_LABEL[k]).join(", ");
        return {
          ok: true,
          message: result.decision === "APPROVED" ? `Approved.${prepared ? ` Prepared: ${prepared}.` : ""}` : "Rejected. The officer can see your comment.",
        };
      }
      case "already_decided":
        revalidatePath("/manager");
        return {
          ok: false,
          fieldErrors: { form: `Already ${result.decision === "APPROVED" ? "approved" : "rejected"} by the Housing Manager${result.decidedAt ? ` at ${formatAuditTime(result.decidedAt)}` : ""}.` },
          ...keep,
        };
      case "override_outdated":
        revalidatePath("/manager");
        return { ok: false, fieldErrors: { form: "A newer sync has replaced this result, so it can no longer be approved. Reject it, and ask the officer for a fresh request if needed." }, ...keep };
      case "not_found":
        revalidatePath("/manager");
        return { ok: false, fieldErrors: { form: "This alert no longer exists. Reload the page." }, ...keep };
    }
  } catch (err) {
    console.error("[decision] failed:", describeError(err));
    return { ok: false, fieldErrors: { form: "The decision could not be saved. Nothing was changed. Please try again." }, ...keep };
  }
}
