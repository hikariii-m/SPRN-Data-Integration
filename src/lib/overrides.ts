// What an override form may send, checked on the server with Zod.

import { z } from "zod";
import { en, type Dict } from "@/i18n/en";

export const REASON_MIN = 20;
export const REASON_MAX = 1000;
const IC_PATTERN = /[0-9]{6}-?[0-9]{2}-?[0-9]{4}/;
const flag = z.enum(["GREEN", "YELLOW", "AMBER", "PURPLE", "RED"]);

/** The override schema, with its messages in the chosen language. */
export const makeOverrideForm = (t: Dict) => z
  .object({
    unitId: z.string().regex(/^ls2-[a-z]-\d{2}-\d{2}$/, t.validation.unknownUnit),
    submitKey: z.uuid(t.validation.expired),
    /** The engine flag the pop-up showed, so a sync in between is caught. */
    flagShown: flag,
    proposedFlag: flag,
    reason: z
      .string()
      .trim()
      // Counted in characters, as Postgres length() counts them (not UTF-16 units).
      .refine((v) => [...v].length >= REASON_MIN, t.validation.reasonMin(REASON_MIN))
      .refine((v) => [...v].length <= REASON_MAX, t.validation.reasonMax(REASON_MAX))
      .refine((v) => !IC_PATTERN.test(v), t.validation.icRecorded),
  })
  .refine((f) => f.proposedFlag !== f.flagShown, { path: ["proposedFlag"], message: t.validation.differentFlag });

export const overrideForm = makeOverrideForm(en);

export type OverrideForm = z.infer<typeof overrideForm>;

export interface OverrideFormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"proposedFlag" | "reason" | "form", string>>;
  values?: { proposedFlag: string; reason: string };
  attempt?: number;
}
