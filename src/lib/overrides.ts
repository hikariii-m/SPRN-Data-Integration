// What an override form may send, checked on the server with Zod.

import { z } from "zod";

export const REASON_MIN = 20;
export const REASON_MAX = 1000;
const IC_PATTERN = /[0-9]{6}-?[0-9]{2}-?[0-9]{4}/;
const flag = z.enum(["GREEN", "YELLOW", "AMBER", "PURPLE", "RED"]);

export const overrideForm = z
  .object({
    unitId: z.string().regex(/^ls2-[a-z]-\d{2}-\d{2}$/, "Unknown unit."),
    submitKey: z.uuid("This form has expired. Close it and open it again."),
    /** The engine flag the pop-up showed, so a sync in between is caught. */
    flagShown: flag,
    proposedFlag: flag,
    reason: z
      .string()
      .trim()
      // Counted in characters, as Postgres length() counts them (not UTF-16 units).
      .refine((v) => [...v].length >= REASON_MIN, `Explain the reason in at least ${REASON_MIN} characters. The Manager and the audit log rely on it.`)
      .refine((v) => [...v].length <= REASON_MAX, `Keep the reason under ${REASON_MAX} characters.`)
      .refine((v) => !IC_PATTERN.test(v), "Remove the IC number: no full IC number may be recorded."),
  })
  .refine((f) => f.proposedFlag !== f.flagShown, { path: ["proposedFlag"], message: "Choose a flag different from the engine's result." });

export type OverrideForm = z.infer<typeof overrideForm>;

export interface OverrideFormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"proposedFlag" | "reason" | "form", string>>;
  values?: { proposedFlag: string; reason: string };
  attempt?: number;
}
