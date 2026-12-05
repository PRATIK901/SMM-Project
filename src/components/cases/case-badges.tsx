import { Badge } from "@/components/ui/badge";
import type {
  CasePriority,
  CaseStatus,
  CaseType,
} from "@/generated/prisma/enums";
import {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
} from "@/lib/cases/labels";

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  return (
    <Badge variant={status === "OPEN" ? "default" : "secondary"}>
      {CASE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function CasePriorityBadge({ priority }: { priority: CasePriority }) {
  if (priority === "UNDEFINED") return null;
  return (
    <Badge
      variant={
        priority === "CRITICAL" || priority === "HIGH"
          ? "destructive"
          : "outline"
      }
    >
      {CASE_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

export function CaseTypeLabel({ type }: { type: CaseType | null }) {
  return <>{type ? CASE_TYPE_LABELS[type] : "No type"}</>;
}
