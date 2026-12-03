"use server";

// The referral form's server action. Everything is checked again here (Zod),
// the agency comes from the tenant's saved flag, and the referral and its audit
// entry are saved together. Only the Officer may submit (checked here, ticket 8).

import { revalidatePath } from "next/cache";
import { can, wrongRoleMessage } from "@/lib/roles";
import { getRole } from "@/lib/session";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { submitReferral } from "@/db/referrals";
import { AGENCIES } from "@/lib/flags";
import { referralForm, type ReferralFormState } from "@/lib/referrals";

export async function submitReferralAction(prev: ReferralFormState, data: FormData): Promise<ReferralFormState> {
  const raw = {
    unitId: data.get("unitId"),
    submitKey: data.get("submitKey"),
    flagShown: data.get("flagShown"),
    requests: data.getAll("requests").filter((x): x is string => typeof x === "string"),
    notes: typeof data.get("notes") === "string" ? (data.get("notes") as string) : "",
  };
  // Shown again on any refusal, so nothing the officer typed is lost.
  const keep = { values: { notes: raw.notes.slice(0, 2000), requests: raw.requests.slice(0, 10) }, attempt: (prev.attempt ?? 0) + 1 };
  const role = await getRole();
  if (!can(role, "refer")) {
    console.warn(`[referral] refused: acting as ${role}`); // nothing changed, so no audit entry (ticket 8, D)
    return { ok: false, fieldErrors: { form: wrongRoleMessage("refer") }, ...keep };
  }
  const parsed = referralForm.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: ReferralFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      const key = field === "requests" || field === "notes" ? field : "form";
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, fieldErrors, ...keep };
  }

  try {
    const result = await submitReferral(getDb(), parsed.data);
    switch (result.status) {
      case "submitted":
        revalidatePath(`/tenants/${parsed.data.unitId}`);
        revalidatePath("/audit");
        return { ok: true, message: `Referral to ${AGENCIES[result.agency].name} submitted.` };
      case "already_referred":
        return { ok: false, fieldErrors: { form: `This result was already referred to ${AGENCIES[result.agency].name}.` }, ...keep };
      case "flag_changed":
        return { ok: false, fieldErrors: { form: "This tenant's flag has changed since you opened this form (a sync ran). Close it and open the dossier again." }, ...keep };
      case "no_referral_for_flag":
        return { ok: false, fieldErrors: { form: "This tenant's current flag has no referral route." }, ...keep };
      case "bad_requests":
        return { ok: false, fieldErrors: { form: "Those requests do not belong to this agency. Close the form and open it again." }, ...keep };
      case "stale_form":
      case "not_found":
        return { ok: false, fieldErrors: { form: "This form is out of date. Close it and open the dossier again." }, ...keep };
    }
  } catch (err) {
    console.error("[referral] failed:", describeError(err));
    return { ok: false, fieldErrors: { form: "The referral could not be saved. Nothing was sent. Please try again." }, ...keep };
  }
}
