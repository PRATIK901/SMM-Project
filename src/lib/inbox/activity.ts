/**
 * The doc's activity_metadata ("information about the first of each Sprout
 * Action(s) taken on a message, such as actor and timestamp", e.g.
 * activity_metadata.first_like.time_elapsed) and action_last_update_time,
 * computed from MessageAction rows. Only the doc's four actions count
 * (Reply, Tag, Like, Complete); the app's CASE action does not.
 * Safe for client and server.
 */
import type { MessageActionType } from "@/generated/prisma/enums";

export const DOC_ACTION_TYPES = ["REPLY", "TAG", "LIKE", "COMPLETE"] as const;
export type DocActionType = (typeof DOC_ACTION_TYPES)[number];

export const ACTION_LABELS: Record<MessageActionType, string> = {
  REPLY: "Replied",
  TAG: "Tagged",
  LIKE: "Liked",
  COMPLETE: "Completed",
  CASE: "Added to a case",
};

export const FIRST_ACTION_LABELS: Record<DocActionType, string> = {
  REPLY: "First reply",
  TAG: "First tag",
  LIKE: "First like",
  COMPLETE: "First complete",
};

export interface ActionInput {
  type: MessageActionType;
  actionTime: Date | string;
  actorName: string | null;
}

export interface FirstAction {
  type: DocActionType;
  /** The doc's key: first_reply, first_tag, first_like, first_complete. */
  key: `first_${Lowercase<DocActionType>}`;
  actionTime: Date;
  actorName: string | null;
  /** Seconds from the message's created_time to the action. */
  timeElapsed: number;
}

export function isDocAction(type: MessageActionType): type is DocActionType {
  return (DOC_ACTION_TYPES as readonly string[]).includes(type);
}

export function activityMetadata(
  createdTime: Date | string,
  actions: ActionInput[],
): { first: FirstAction[]; lastUpdate: Date | null } {
  const created = new Date(createdTime).getTime();
  const firsts = new Map<DocActionType, FirstAction>();
  let last: number | null = null;
  for (const action of actions) {
    if (!isDocAction(action.type)) continue;
    const time = new Date(action.actionTime);
    last = last === null ? time.getTime() : Math.max(last, time.getTime());
    const current = firsts.get(action.type);
    if (!current || time < current.actionTime) {
      firsts.set(action.type, {
        type: action.type,
        key: `first_${action.type.toLowerCase() as Lowercase<DocActionType>}`,
        actionTime: time,
        actorName: action.actorName,
        timeElapsed: Math.max(0, Math.round((time.getTime() - created) / 1000)),
      });
    }
  }
  return {
    first: DOC_ACTION_TYPES.flatMap((t) => {
      const f = firsts.get(t);
      return f ? [f] : [];
    }),
    lastUpdate: last === null ? null : new Date(last),
  };
}

/** "45 s", "12 min", "3 h 5 min", "2 d 4 h". */
export function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}
