// What a Manager decision form may send, checked on the server with Zod.

import { z } from "zod";
import { en, type Dict } from "@/i18n/en";

export const COMMENT_MIN = 10;
export const COMMENT_MAX = 1000;
const IC_PATTERN = /[0-9]{6}-?[0-9]{2}-?[0-9]{4}/;
const chars = (v: string) => [...v].length; // as Postgres length() counts

/** The decision schema, with its messages in the chosen language. */
export const makeDecisionForm = (t: Dict) => z
  .object({
    alertId: z.uuid(t.validation.unknownAlert),
    decision: z.enum(["APPROVE", "REJECT"]),
    comment: z
      .string()
      .trim()
      .refine((v) => v === "" || chars(v) >= COMMENT_MIN, t.validation.commentMin(COMMENT_MIN))
      .refine((v) => chars(v) <= COMMENT_MAX, t.validation.commentMax(COMMENT_MAX))
      .refine((v) => !IC_PATTERN.test(v), t.validation.icRecorded),
  })
  .refine((f) => f.decision !== "REJECT" || f.comment !== "", {
    path: ["comment"],
    message: t.validation.commentToReject(COMMENT_MIN),
  });

export const decisionForm = makeDecisionForm(en);

export type DecisionForm = z.infer<typeof decisionForm>;

export interface DecisionFormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"comment" | "form", string>>;
  values?: { comment: string };
  attempt?: number;
}
