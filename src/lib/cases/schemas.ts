/** Case detail actions. Safe for client and server. */
import { z } from "zod";

import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";

import { CASE_STATUSES } from "./labels";

const id = z.uuid({ error: "Invalid id." });

export const COMMENT_MAX_LENGTH = 5_000;

/** Change one or more metadata fields; omitted fields stay as they are. */
export const updateCaseSchema = z
  .object({
    caseId: id,
    status: z.enum(CASE_STATUSES).optional(),
    priority: z.enum(CASE_PRIORITIES).optional(),
    /** null = no type (the doc: type may be null). */
    type: z.enum(CASE_TYPES).nullable().optional(),
    /** null = no queue. */
    queueId: id.nullable().optional(),
  })
  .refine(
    (v) =>
      v.status !== undefined ||
      v.priority !== undefined ||
      v.type !== undefined ||
      v.queueId !== undefined,
    { error: "Nothing to change." },
  );
export type UpdateCaseInput = z.input<typeof updateCaseSchema>;

export const assignCaseSchema = z.object({
  caseId: id,
  userIds: z.array(id).max(20, { error: "Assign at most 20 people." }),
});

export const caseTagSchema = z.object({ caseId: id, tagId: id });

export const caseCommentSchema = z.object({
  caseId: id,
  body: z
    .string()
    .trim()
    .min(1, { error: "Write a comment." })
    .max(COMMENT_MAX_LENGTH, {
      error: `Use at most ${COMMENT_MAX_LENGTH.toLocaleString("en")} characters.`,
    }),
});
