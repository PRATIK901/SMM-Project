export {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
} from "@/lib/cases/labels";

/** A language name for an ISO 639-1 code ("un" = unknown, as the doc says). */
export function languageName(code: string | null): string {
  if (!code || code === "un") return "Unknown language";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}
