"use server";

// The Manager centre's Approve / Reject. Checked again here (Zod); the decision,
// any prepared actions and the audit entry are saved together, and only while
// the alert is still open. Only the Housing Manager may decide (checked here, ticket 8).

import { revalidatePath } from "next/cache";
import { can, wrongRoleMessage } from "@/lib/roles";
import { getLang, getRole } from "@/lib/session";
import { dict } from "@/i18n";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { decideAlert } from "@/db/decisions";
import { formatAuditTime } from "@/lib/audit";
import { makeDecisionForm, type DecisionFormState } from "@/lib/decisions";

export async function decideAlertAction(prev: DecisionFormState, data: FormData): Promise<DecisionFormState> {
  const text = (k: string) => (typeof data.get(k) === "string" ? (data.get(k) as string) : "");
  const raw = { alertId: text("alertId"), decision: text("decision"), comment: text("comment") };
  const keep = { values: { comment: raw.comment.slice(0, 2000) }, attempt: (prev.attempt ?? 0) + 1 };
  const role = await getRole();
  const t = dict(await getLang());
  if (!can(role, "decide")) {
    console.warn(`[decision] refused: acting as ${role}`); // nothing changed, so no audit entry (ticket 8, D)
    return { ok: false, fieldErrors: { form: wrongRoleMessage("decide", t) }, ...keep };
  }
  const parsed = makeDecisionForm(t).safeParse(raw);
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
        const prepared = result.prepared.map((k) => t.prepared[k]).join(", ");
        return { ok: true, message: result.decision === "APPROVED" ? t.messages.approved(prepared) : t.messages.rejected };
      }
      case "already_decided":
        revalidatePath("/manager");
        return {
          ok: false,
          fieldErrors: {
            form: t.messages.alreadyDecided(result.decision === "APPROVED", result.decidedAt ? formatAuditTime(result.decidedAt, t) : undefined),
          },
          ...keep,
        };
      case "override_outdated":
        revalidatePath("/manager");
        return { ok: false, fieldErrors: { form: t.messages.overrideOutdated }, ...keep };
      case "not_found":
        revalidatePath("/manager");
        return { ok: false, fieldErrors: { form: t.messages.alertGone }, ...keep };
    }
  } catch (err) {
    console.error("[decision] failed:", describeError(err));
    return { ok: false, fieldErrors: { form: t.messages.decisionFailed }, ...keep };
  }
}
