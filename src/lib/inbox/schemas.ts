/** Inputs of the inbox actions (same schemas on client and server). */
import { z } from "zod";

const id = z.uuid({ error: "Invalid id." });
/** Bulk actions take at most a page of messages. */
const messageIds = z
  .array(id)
  .min(1, { error: "Select at least one message." })
  .max(100, { error: "Select at most 100 messages." });

/** App limit to keep stored replies sane; networks may allow less. */
export const REPLY_MAX_LENGTH = 10_000;

export const replySchema = z.object({
  messageId: id,
  text: z
    .string()
    .trim()
    .min(1, { error: "Write a reply." })
    .max(REPLY_MAX_LENGTH, {
      error: `Keep it under ${REPLY_MAX_LENGTH.toLocaleString("en")} characters.`,
    }),
});

export const messageIdSchema = z.object({ messageId: id });

export const tagMessagesSchema = z.object({
  messageIds,
  tagIds: z.array(id).min(1, { error: "Pick a tag." }).max(20),
});

export const untagMessageSchema = z.object({ messageId: id, tagId: id });

export const completeMessagesSchema = z.object({ messageIds });

export const CASE_TYPES = [
  "GENERAL",
  "SUPPORT",
  "LEAD",
  "QUESTION",
  "FEEDBACK",
] as const;
export const CASE_PRIORITIES = [
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
  "UNDEFINED",
] as const;

export const createCaseSchema = z.object({
  messageIds,
  type: z.enum(CASE_TYPES).nullable().default(null),
  priority: z.enum(CASE_PRIORITIES).default("UNDEFINED"),
  groupId: id.nullable().default(null),
  /** The case's queue; may assign it round-robin (queue setting). */
  queueId: id.nullable().default(null),
});

export const addToCaseSchema = z.object({ messageIds, caseId: id });
