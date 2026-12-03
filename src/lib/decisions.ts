// What a Manager decision form may send, checked on the server with Zod.

import { z } from "zod";

export const COMMENT_MIN = 10;
export const COMMENT_MAX = 1000;
const IC_PATTERN = /[0-9]{6}-?[0-9]{2}-?[0-9]{4}/;
const chars = (v: string) => [...v].length; // as Postgres length() counts

export const decisionForm = z
  .object({
    alertId: z.uuid("Unknown alert."),
    decision: z.enum(["APPROVE", "REJECT"]),
    comment: z
      .string()
      .trim()
      .refine((v) => v === "" || chars(v) >= COMMENT_MIN, `A comment needs at least ${COMMENT_MIN} characters.`)
      .refine((v) => chars(v) <= COMMENT_MAX, `Keep the comment under ${COMMENT_MAX} characters.`)
      .refine((v) => !IC_PATTERN.test(v), "Remove the IC number: no full IC number may be recorded."),
  })
  .refine((f) => f.decision !== "REJECT" || f.comment !== "", {
    path: ["comment"],
    message: `A comment of at least ${COMMENT_MIN} characters is required to reject.`,
  });

export type DecisionForm = z.infer<typeof decisionForm>;

export interface DecisionFormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"comment" | "form", string>>;
  values?: { comment: string };
  attempt?: number;
}
