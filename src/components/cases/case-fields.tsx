"use client";

import { XIcon } from "lucide-react";

import {
  assignCaseAction,
  tagCaseAction,
  untagCaseAction,
  updateCaseAction,
} from "@/app/app/cases/actions";
import { FilterMenu } from "@/components/inbox/filter-menu";
import { useAction } from "@/components/settings/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_STATUSES,
  CASE_TYPE_LABELS,
} from "@/lib/cases/labels";
import type { CaseDetailDto, CaseOptions } from "@/lib/cases/types";
import { formatForUser } from "@/lib/dates";
import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";

/** Status, priority, type, queue and assignees; each change saves at once. */
export function CaseFields({
  detail,
  options,
}: {
  detail: CaseDetailDto;
  options: CaseOptions;
}) {
  const { pending, run } = useAction();
  const disabled = !detail.canManage || pending;
  const save = (changes: Record<string, string | null>, success: string) =>
    run(() => updateCaseAction({ caseId: detail.id, ...changes }), {
      success,
    });

  const assignable = options.members.filter(
    (m) => m.canWork || detail.assignees.some((a) => a.id === m.id),
  );

  return (
    <section
      aria-label="Case fields"
      aria-busy={pending}
      className="flex flex-col gap-3"
    >
      <div className="grid gap-1.5">
        <Label htmlFor="case-status">Status</Label>
        <NativeSelect
          id="case-status"
          value={detail.status}
          disabled={disabled}
          onChange={(e) => save({ status: e.target.value }, "Status changed.")}
        >
          {CASE_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {CASE_STATUS_LABELS[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="case-priority">Priority</Label>
        <NativeSelect
          id="case-priority"
          value={detail.priority}
          disabled={disabled}
          onChange={(e) =>
            save({ priority: e.target.value }, "Priority changed.")
          }
        >
          {CASE_PRIORITIES.map((p) => (
            <NativeSelectOption key={p} value={p}>
              {CASE_PRIORITY_LABELS[p]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="case-type">Type</Label>
        <NativeSelect
          id="case-type"
          value={detail.type ?? ""}
          disabled={disabled}
          onChange={(e) =>
            save({ type: e.target.value || null }, "Type changed.")
          }
        >
          <NativeSelectOption value="">No type</NativeSelectOption>
          {CASE_TYPES.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {CASE_TYPE_LABELS[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="case-queue">Queue</Label>
        <NativeSelect
          id="case-queue"
          value={detail.queue?.id ?? ""}
          disabled={disabled}
          onChange={(e) =>
            save({ queueId: e.target.value || null }, "Moved to the queue.")
          }
        >
          <NativeSelectOption value="">No queue</NativeSelectOption>
          {options.queues.map((q) => (
            <NativeSelectOption key={q.id} value={q.id}>
              {q.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium" id="case-assignees-label">
          Assigned to
        </span>
        <p className="text-sm" aria-labelledby="case-assignees-label">
          {detail.assignees.length === 0
            ? "Nobody"
            : detail.assignees.map((a) => a.name).join(", ")}
        </p>
        {detail.canManage ? (
          <FilterMenu
            label="Change assignees"
            options={assignable.map((m) => ({ value: m.id, label: m.name }))}
            selected={detail.assignees.map((a) => a.id)}
            onChange={(userIds) =>
              run(() => assignCaseAction({ caseId: detail.id, userIds }), {
                success: "Assignees saved.",
              })
            }
            emptyText="No members can work cases."
          />
        ) : null}
      </div>
    </section>
  );
}

/** The case's tags, with who added each and when (the doc's tags[]). */
export function CaseTags({
  detail,
  options,
  timeZone,
}: {
  detail: CaseDetailDto;
  options: CaseOptions;
  timeZone: string;
}) {
  const { pending, run } = useAction();
  return (
    <section aria-label="Tags" className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Tags</h2>
      {detail.tags.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tags</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {detail.tags.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-2">
              <div className="flex flex-col">
                <Badge variant="outline" className="w-fit">
                  {t.text}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  Added by {t.updatedBy?.name ?? "a former member"},{" "}
                  {formatForUser(t.updatedTime, timeZone, "PP p")}
                </span>
              </div>
              {detail.canManage ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove tag ${t.text}`}
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => untagCaseAction({ caseId: detail.id, tagId: t.id }),
                      { success: `Removed “${t.text}”.` },
                    )
                  }
                >
                  <XIcon aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {detail.canManage ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="outline" size="sm" className="w-fit" />}
            disabled={pending}
          >
            Add tag
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-72">
            {options.tags.length === 0 ? (
              <p className="p-2 text-sm text-muted-foreground">
                No more tags to add.
              </p>
            ) : (
              options.tags.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onClick={() =>
                    run(
                      () => tagCaseAction({ caseId: detail.id, tagId: t.id }),
                      { success: `Tagged “${t.text}”.` },
                    )
                  }
                >
                  {t.text}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </section>
  );
}
