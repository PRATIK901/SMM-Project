import type {
  CaseEventType,
  CasePriority,
  CaseStatus,
  CaseType,
} from "@/generated/prisma/enums";

export const CASE_TYPE_LABELS: Record<CaseType, string> = {
  GENERAL: "General",
  SUPPORT: "Support",
  LEAD: "Lead",
  QUESTION: "Question",
  FEEDBACK: "Feedback",
};

export const CASE_PRIORITY_LABELS: Record<CasePriority, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  UNDEFINED: "No priority",
};

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  OPEN: "Open",
  ON_HOLD: "On hold",
  CLOSED: "Closed",
};

export const CASE_STATUSES = ["OPEN", "ON_HOLD", "CLOSED"] as const;

/** Filter/value for "assigned by the queue's round-robin rule". */
export const BY_RULE = "rule";

export const CASE_EVENT_LABELS: Record<CaseEventType, string> = {
  CREATED: "Created the case",
  STATUS_CHANGED: "Changed the status",
  PRIORITY_CHANGED: "Changed the priority",
  TYPE_CHANGED: "Changed the type",
  QUEUE_CHANGED: "Moved to another queue",
  ASSIGNED: "Changed the assignees",
  TAG_ADDED: "Added a tag",
  TAG_REMOVED: "Removed a tag",
  MESSAGES_ADDED: "Added messages",
};
