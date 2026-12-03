// What a referral form may send, checked on the server with Zod. The agency is
// not taken from the browser: it comes from the tenant's flag (ticket 5, A).

import { z } from "zod";

export const NOTES_MIN = 10;
export const NOTES_MAX = 1000;
const IC_PATTERN = /[0-9]{6}-?[0-9]{2}-?[0-9]{4}/;

export const referralForm = z.object({
  unitId: z.string().regex(/^ls2-[a-z]-\d{2}-\d{2}$/, "Unknown unit."),
  submitKey: z.uuid("This form has expired. Close it and open it again."),
  requests: z.array(z.string().regex(/^[A-Z_]+$/)).min(1, "Choose at least one request.").max(10, "Too many requests."),
  /** The flag the pop-up showed, so a sync in between is caught instead of guessed at. */
  flagShown: z.enum(["GREEN", "YELLOW", "AMBER", "PURPLE", "RED"]),
  notes: z
    .string()
    .trim()
    // Counted in characters, as Postgres length() counts them (not UTF-16 units).
    .refine((v) => [...v].length >= NOTES_MIN, `Add a short note for the agency (at least ${NOTES_MIN} characters).`)
    .refine((v) => [...v].length <= NOTES_MAX, `Keep the note under ${NOTES_MAX} characters.`)
    .refine((v) => !IC_PATTERN.test(v), "Remove the IC number: no full IC number may be sent to an agency."),
});

export type ReferralForm = z.infer<typeof referralForm>;

/** The state the referral form shows after each submit. */
export interface ReferralFormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"requests" | "notes" | "form", string>>;
  /** What was submitted, so a refused form shows it again instead of clearing it. */
  values?: { notes: string; requests: string[] };
  attempt?: number;
}
