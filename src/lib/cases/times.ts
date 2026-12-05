/**
 * The reference doc's case time fields, as one set of rules.
 *
 * - created_time: when the case was created; never changes.
 * - updated_time: "metadata updated (i.e. assignee, status, etc) … This
 *   does not factor in new messages received or internal comments added".
 * - latest_activity_time: "latest activity (case updates, internal
 *   comments, and social messages)".
 * - last_closed_time: when the case was last closed; kept when reopened.
 *
 * Times never move backwards. Safe for client and server.
 */

export interface CaseTimes {
  createdTime: Date;
  updatedTime: Date;
  latestActivityTime: Date;
  lastClosedTime: Date | null;
}

export type CaseActivity =
  /** Assignee, status, priority, type, queue or tags changed. */
  | { kind: "metadata"; closed?: boolean }
  /** An internal comment was added. */
  | { kind: "comment" }
  /** A social message joined the case; `at` = when it happened. */
  | { kind: "message"; at: Date };

const later = (a: Date, b: Date) => (b > a ? b : a);

export function initialCaseTimes(now: Date): CaseTimes {
  return {
    createdTime: now,
    updatedTime: now,
    latestActivityTime: now,
    lastClosedTime: null,
  };
}

/** The fields that change for one activity (only those that change). */
export function caseTimesAfter(
  current: CaseTimes,
  activity: CaseActivity,
  now: Date,
): Partial<CaseTimes> {
  const changes: Partial<CaseTimes> = {};
  const at = activity.kind === "message" ? activity.at : now;
  const latest = later(current.latestActivityTime, at);
  if (latest > current.latestActivityTime) changes.latestActivityTime = latest;
  if (activity.kind === "metadata") {
    const updated = later(current.updatedTime, now);
    if (updated > current.updatedTime) changes.updatedTime = updated;
    if (activity.closed) changes.lastClosedTime = now;
  }
  return changes;
}
