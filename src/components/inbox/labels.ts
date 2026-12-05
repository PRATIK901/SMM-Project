import type {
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

/** A language name for an ISO 639-1 code ("un" = unknown, as the doc says). */
export function languageName(code: string | null): string {
  if (!code || code === "un") return "Unknown language";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}
