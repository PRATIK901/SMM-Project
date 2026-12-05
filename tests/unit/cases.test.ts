// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { caseFiltersSchema } from "@/lib/cases/filters";
import { CASE_STATUSES } from "@/lib/cases/labels";
import { nextRoundRobin } from "@/lib/cases/round-robin";
import { caseCommentSchema, updateCaseSchema } from "@/lib/cases/schemas";
import {
  type CaseTimes,
  caseTimesAfter,
  initialCaseTimes,
} from "@/lib/cases/times";
import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";
import {
  decodeCaseCursor,
  encodeCaseCursor,
} from "@/server/repositories/cases";

import { REFERENCE_DOC_PATH } from "../helpers/reference-metrics";

const DOC = readFileSync(REFERENCE_DOC_PATH, "utf8");

const T0 = new Date("2026-12-01T09:00:00.000Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

/** Applies activities in order, like the service does on a locked row. */
function replay(
  start: CaseTimes,
  steps: [Parameters<typeof caseTimesAfter>[1], Date][],
): CaseTimes {
  return steps.reduce(
    (times, [activity, now]) => ({
      ...times,
      ...caseTimesAfter(times, activity, now),
    }),
    start,
  );
}

describe("case time fields (the doc's definitions)", () => {
  const fresh = initialCaseTimes(T0);

  it("a new case starts with created = updated = latest activity, never closed", () => {
    expect(fresh).toEqual({
      createdTime: T0,
      updatedTime: T0,
      latestActivityTime: T0,
      lastClosedTime: null,
    });
  });

  it("metadata changes (assignee, status, …) move updated_time and latest_activity_time", () => {
    expect(caseTimesAfter(fresh, { kind: "metadata" }, at(5))).toEqual({
      updatedTime: at(5),
      latestActivityTime: at(5),
    });
  });

  it("an internal comment moves latest_activity_time only", () => {
    expect(caseTimesAfter(fresh, { kind: "comment" }, at(5))).toEqual({
      latestActivityTime: at(5),
    });
  });

  it("a new social message moves latest_activity_time only, to the message's time", () => {
    expect(
      caseTimesAfter(fresh, { kind: "message", at: at(3) }, at(10)),
    ).toEqual({ latestActivityTime: at(3) });
  });

  it("an older message never moves latest_activity_time backwards", () => {
    const later = replay(fresh, [[{ kind: "comment" }, at(20)]]);
    expect(
      caseTimesAfter(later, { kind: "message", at: at(10) }, at(30)),
    ).toEqual({});
  });

  it("created_time never changes", () => {
    const times = replay(fresh, [
      [{ kind: "metadata" }, at(1)],
      [{ kind: "comment" }, at(2)],
      [{ kind: "message", at: at(3) }, at(3)],
      [{ kind: "metadata", closed: true }, at(4)],
    ]);
    expect(times.createdTime).toEqual(T0);
  });

  it("closing sets last_closed_time; reopening keeps it; closing again moves it", () => {
    const closed = replay(fresh, [
      [{ kind: "metadata", closed: true }, at(10)],
    ]);
    expect(closed.lastClosedTime).toEqual(at(10));
    expect(closed.updatedTime).toEqual(at(10));
    const reopened = replay(closed, [[{ kind: "metadata" }, at(20)]]);
    expect(reopened.lastClosedTime).toEqual(at(10));
    const closedAgain = replay(reopened, [
      [{ kind: "metadata", closed: true }, at(30)],
    ]);
    expect(closedAgain.lastClosedTime).toEqual(at(30));
  });

  it("comments and messages after a metadata change leave updated_time where it was", () => {
    const times = replay(fresh, [
      [{ kind: "metadata" }, at(5)],
      [{ kind: "comment" }, at(15)],
      [{ kind: "message", at: at(25) }, at(26)],
    ]);
    expect(times.updatedTime).toEqual(at(5));
    expect(times.latestActivityTime).toEqual(at(25));
  });

  it("latest_activity_time is never before updated_time", () => {
    const times = replay(fresh, [
      [{ kind: "comment" }, at(5)],
      [{ kind: "metadata" }, at(8)],
    ]);
    expect(times.latestActivityTime >= times.updatedTime).toBe(true);
  });

  it("a clock that goes backwards doesn't move times backwards", () => {
    const later = replay(fresh, [[{ kind: "metadata" }, at(10)]]);
    expect(caseTimesAfter(later, { kind: "metadata" }, at(5))).toEqual({});
  });
});

describe("queue round-robin", () => {
  it("goes through the members in a stable order and wraps around", () => {
    const members = ["c", "a", "b"];
    expect(nextRoundRobin(members, null)).toBe("a");
    expect(nextRoundRobin(members, "a")).toBe("b");
    expect(nextRoundRobin(members, "b")).toBe("c");
    expect(nextRoundRobin(members, "c")).toBe("a");
  });

  it("skips a member who left and copes with an empty queue", () => {
    expect(nextRoundRobin(["a", "c"], "b")).toBe("c");
    expect(nextRoundRobin([], "a")).toBeNull();
  });
});

describe("case values match the doc's Cases filters", () => {
  const valid = (label: string) =>
    new RegExp(`Valid ${label}: ([A-Z_, ]+)`)
      .exec(DOC)![1]!
      .split(",")
      .map((v) => v.trim())
      .sort();

  it("types, priorities and statuses", () => {
    expect([...CASE_TYPES].sort()).toEqual(valid("Types"));
    expect([...CASE_PRIORITIES].sort()).toEqual(valid("Priorities"));
    expect([...CASE_STATUSES].sort()).toEqual(valid("Statuses"));
  });

  it("paging defaults like the doc: limit 50, max 100, created_time descending", () => {
    const parsed = caseFiltersSchema.parse({});
    expect(parsed.limit).toBe(50);
    expect(parsed.sort).toBe("created_time:desc");
    expect(caseFiltersSchema.safeParse({ limit: "100" }).success).toBe(true);
    expect(caseFiltersSchema.safeParse({ limit: "101" }).success).toBe(false);
  });
});

describe("case filters", () => {
  it("reads comma-separated lists, including the round-robin assigner", () => {
    const id = crypto.randomUUID();
    const parsed = caseFiltersSchema.parse({
      statuses: "OPEN,ON_HOLD",
      assignedBy: `rule,${id}`,
      sort: "updated_time:asc",
    });
    expect(parsed.statuses).toEqual(["OPEN", "ON_HOLD"]);
    expect(parsed.assignedBy).toEqual(["rule", id]);
    expect(parsed.sort).toBe("updated_time:asc");
  });

  it("refuses values outside the doc's lists", () => {
    for (const input of [
      { statuses: "IN_PROGRESS" },
      { types: "OTHER" },
      { priorities: "URGENT" },
      { sort: "latest_activity_time:desc" },
    ]) {
      expect(caseFiltersSchema.safeParse(input).success).toBe(false);
    }
  });

  it("refuses an updated or activity range that starts before the created range", () => {
    for (const key of ["updatedFrom", "activityFrom"]) {
      expect(
        caseFiltersSchema.safeParse({
          createdFrom: "2026-12-02T00:00:00Z",
          [key]: "2026-12-01T00:00:00Z",
        }).success,
      ).toBe(false);
    }
    expect(
      caseFiltersSchema.safeParse({
        createdFrom: "2026-12-01T00:00:00Z",
        updatedFrom: "2026-12-02T00:00:00Z",
      }).success,
    ).toBe(true);
  });

  it("refuses inverted ranges", () => {
    expect(
      caseFiltersSchema.safeParse({
        activityFrom: "2026-12-02T00:00:00Z",
        activityBefore: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("validates changes and comments", () => {
    const caseId = crypto.randomUUID();
    expect(updateCaseSchema.safeParse({ caseId }).success).toBe(false);
    expect(updateCaseSchema.safeParse({ caseId, type: null }).success).toBe(
      true,
    );
    expect(caseCommentSchema.safeParse({ caseId, body: "   " }).success).toBe(
      false,
    );
  });
});

describe("case cursor", () => {
  it("round-trips and belongs to one sort", () => {
    const id = crypto.randomUUID();
    const cursor = encodeCaseCursor({
      t: T0.toISOString(),
      id,
      s: "updated_time:desc",
    });
    expect(decodeCaseCursor(cursor, "updated_time:desc")).toEqual({
      time: T0,
      id,
    });
    expect(decodeCaseCursor(cursor, "created_time:desc")).toBeNull();
    expect(decodeCaseCursor("not-a-cursor", "created_time:desc")).toBeNull();
  });
});
