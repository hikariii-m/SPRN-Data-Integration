"use server";

// The referral form's server action. Everything is checked again here (Zod),
// the agency comes from the tenant's saved flag, and the referral and its audit
// entry are saved together. Until ticket 8 the submitter is always the Officer.

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { submitReferral } from "@/db/referrals";
import { AGENCIES } from "@/lib/flags";
import { referralForm, type ReferralFormState } from "@/lib/referrals";

export async function submitReferralAction(_prev: ReferralFormState, data: FormData): Promise<ReferralFormState> {
  const parsed = referralForm.safeParse({
    unitId: data.get("unitId"),
    submitKey: data.get("submitKey"),
    requests: data.getAll("requests"),
    notes: data.get("notes") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: ReferralFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      const key = field === "requests" || field === "notes" ? field : "form";
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }

  try {
    const result = await submitReferral(getDb(), parsed.data);
    switch (result.status) {
      case "submitted":
        revalidatePath(`/tenants/${parsed.data.unitId}`);
        revalidatePath("/audit");
        return { ok: true, message: `Referral to ${AGENCIES[result.agency].name} submitted.` };
      case "already_referred":
        return { ok: false, fieldErrors: { form: `This result was already referred to ${AGENCIES[result.agency].name}.` } };
      case "no_referral_for_flag":
        return { ok: false, fieldErrors: { form: "This tenant's current flag has no referral route." } };
      case "bad_requests":
        return { ok: false, fieldErrors: { requests: "Choose requests from this agency's list." } };
      case "not_found":
        return { ok: false, fieldErrors: { form: "Unknown unit." } };
    }
  } catch (err) {
    console.error("[referral] failed:", describeError(err));
    return { ok: false, fieldErrors: { form: "The referral could not be saved. Nothing was sent. Please try again." } };
  }
}
