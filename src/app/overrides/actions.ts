"use server";

// The override form's server action. Checked again here (Zod); the override,
// its Manager alert and the audit entry are saved together. The engine's result
// is never changed. Only the Officer may request (checked here, ticket 8).

import { revalidatePath } from "next/cache";
import { can, wrongRoleMessage } from "@/lib/roles";
import { getRole } from "@/lib/session";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { submitOverride } from "@/db/overrides";
import { FLAGS } from "@/lib/flags";
import { overrideForm, type OverrideFormState } from "@/lib/overrides";

export async function submitOverrideAction(prev: OverrideFormState, data: FormData): Promise<OverrideFormState> {
  const text = (k: string) => (typeof data.get(k) === "string" ? (data.get(k) as string) : "");
  const raw = {
    unitId: text("unitId"),
    submitKey: text("submitKey"),
    flagShown: text("flagShown"),
    proposedFlag: text("proposedFlag"),
    reason: text("reason"),
  };
  const keep = { values: { proposedFlag: raw.proposedFlag.slice(0, 10), reason: raw.reason.slice(0, 2000) }, attempt: (prev.attempt ?? 0) + 1 };
  const role = await getRole();
  if (!can(role, "override")) {
    console.warn(`[override] refused: acting as ${role}`); // nothing changed, so no audit entry (ticket 8, D)
    return { ok: false, fieldErrors: { form: wrongRoleMessage("override") }, ...keep };
  }
  const parsed = overrideForm.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: OverrideFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      const key = field === "proposedFlag" || field === "reason" ? field : "form";
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, fieldErrors, ...keep };
  }

  try {
    const result = await submitOverride(getDb(), parsed.data);
    switch (result.status) {
      case "submitted":
        revalidatePath("/", "layout"); // dossier, Manager centre and its badge, audit log
        return { ok: true, message: `Override to ${FLAGS[result.proposedFlag].label} requested. It is now in the Manager centre, waiting for the Housing Manager.` };
      case "already_pending":
        revalidatePath(`/tenants/${parsed.data.unitId}`); // show the pending one instead of the button
        return { ok: false, fieldErrors: { form: "An override for this tenant is already waiting for the Housing Manager." }, ...keep };
      case "flag_changed":
        return { ok: false, fieldErrors: { form: "This tenant's flag has changed since you opened this form (a sync ran). Close it and open the dossier again." }, ...keep };
      case "stale_form":
      case "not_found":
        return { ok: false, fieldErrors: { form: "This form is out of date. Close it and open the dossier again." }, ...keep };
    }
  } catch (err) {
    console.error("[override] failed:", describeError(err));
    return { ok: false, fieldErrors: { form: "The override request could not be saved. Please try again." }, ...keep };
  }
}
