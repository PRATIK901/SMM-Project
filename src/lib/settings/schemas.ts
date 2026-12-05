/**
 * Settings form schemas, shared by the client forms and the Server Actions.
 * Length limits are this app's own choices (the reference doc sets none).
 */
import { z } from "zod";

import { ROLES } from "@/lib/auth/roles";
import { isValidTimeZone } from "@/lib/dates";
import { NETWORKS } from "@/providers/networks";

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 500;
export const TAG_TEXT_MAX = 100;

const id = z.uuid({ error: "Invalid id." });
const ids = z.array(id).max(500);

const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, { error: `Enter a ${label}.` })
    .max(NAME_MAX, { error: `Use at most ${NAME_MAX} characters.` });

const description = z
  .string()
  .trim()
  .max(DESCRIPTION_MAX, { error: `Use at most ${DESCRIPTION_MAX} characters.` })
  .transform((v) => (v === "" ? null : v));

export const workspaceGeneralSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Use at least 2 characters." })
    .max(NAME_MAX, { error: `Use at most ${NAME_MAX} characters.` }),
  timezone: z
    .string()
    .refine(isValidTimeZone, { error: "Choose a valid time zone." }),
});
export type WorkspaceGeneralInput = z.input<typeof workspaceGeneralSchema>;

export const roleSchema = z.enum(ROLES, { error: "Choose a role." });

export const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Enter a valid email address." })),
  role: roleSchema,
});
export type InviteInput = z.input<typeof inviteSchema>;

export const changeRoleSchema = z.object({ userId: id, role: roleSchema });
export const memberSchema = z.object({ userId: id });
export const idSchema = z.object({ id });

export const groupSchema = z.object({ name: name("group name") });
export type GroupInput = z.input<typeof groupSchema>;
export const renameGroupSchema = groupSchema.extend({ id });
export const groupProfilesSchema = z.object({ id, profileIds: ids });

export const TAG_TYPES = ["LABEL", "CAMPAIGN"] as const;
export type TagType = (typeof TAG_TYPES)[number];
export const TAG_TYPE_LABELS: Record<TagType, string> = {
  LABEL: "Label",
  CAMPAIGN: "Campaign",
};

/**
 * A tag is available in any group (anyGroup) or in the chosen groups, as in
 * the reference doc's tags (any_group, groups). With anyGroup off it needs at
 * least one group, otherwise nobody could use it.
 */
/**
 * Tags as the reference doc describes them: text, type LABEL or CAMPAIGN,
 * active (false = archived), and available in any group (any_group) or in
 * the chosen groups.
 */
const tagFields = z.object({
  text: z
    .string()
    .trim()
    .min(1, { error: "Enter the tag text." })
    .max(TAG_TEXT_MAX, { error: `Use at most ${TAG_TEXT_MAX} characters.` }),
  type: z.enum(TAG_TYPES, { error: "Choose a type." }),
  anyGroup: z.boolean(),
  groupIds: ids,
});

/** With anyGroup off a tag needs a group, or nobody could use it. */
function withTagRules<T extends typeof tagFields>(schema: T) {
  return schema
    .refine((v) => v.anyGroup || v.groupIds.length > 0, {
      error: "Choose at least one group, or make it available in any group.",
      path: ["groupIds"],
    })
    .transform((v) => ({ ...v, groupIds: v.anyGroup ? [] : v.groupIds }));
}

export const tagSchema = withTagRules(tagFields);
export type TagInput = z.input<typeof tagSchema>;
export const updateTagSchema = withTagRules(tagFields.extend({ id }));
export const tagActiveSchema = z.object({ id, active: z.boolean() });

/**
 * Client form for teams and queues: name, description and a set of linked
 * ids (team members or a queue's teams). The Server Actions validate with
 * teamSchema / queueSchema, which share these rules.
 */
export const linkedSetFormSchema = z.object({
  name: name("name"),
  description: z
    .string()
    .trim()
    .max(DESCRIPTION_MAX, {
      error: `Use at most ${DESCRIPTION_MAX} characters.`,
    }),
  links: ids,
  /** Queues only: assign new cases round-robin. */
  flag: z.boolean(),
});
export type LinkedSetFormInput = z.input<typeof linkedSetFormSchema>;

export const teamSchema = z.object({
  name: name("team name"),
  description,
  memberIds: ids,
});
export type TeamInput = z.input<typeof teamSchema>;
export const updateTeamSchema = teamSchema.extend({ id });

export const queueSchema = z.object({
  name: name("queue name"),
  description,
  teamIds: ids,
  /** Assign new cases round-robin to the members of the queue's teams. */
  autoAssign: z.boolean().default(false),
});
export type QueueInput = z.input<typeof queueSchema>;
export const updateQueueSchema = queueSchema.extend({ id });

/** Settings → Profiles: "Add demo profile" for one network. */
export const demoProfileSchema = z.object({
  network: z.enum(NETWORKS, { error: "Choose a network." }),
});
