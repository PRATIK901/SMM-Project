"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { addToCaseAction, createCaseAction } from "@/app/app/inbox/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { FormDialog } from "@/components/settings/form-dialog";
import { useAction } from "@/components/settings/use-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";
import type { InboxCaseOption } from "@/lib/inbox/types";

import { fetchInboxJson, inboxKeys } from "./api";
import {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
} from "./labels";

type Mode = "new" | "existing";

/** Create a case from messages, or add them to an open case. */
export function CaseDialog({
  open,
  onOpenChange,
  mode,
  messageIds,
  groups,
  queues,
  defaultGroupId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: Mode;
  messageIds: string[];
  groups: { id: string; name: string }[];
  queues: { id: string; name: string; autoAssign: boolean }[];
  defaultGroupId: string | null;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const { pending, run } = useAction();
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState("");
  const [priority, setPriority] = useState<string>("UNDEFINED");
  const [groupId, setGroupId] = useState(defaultGroupId ?? "");
  const [queueId, setQueueId] = useState("");
  const queue = queues.find((q) => q.id === queueId);
  const [caseId, setCaseId] = useState("");
  const cases = useQuery({
    queryKey: inboxKeys.cases,
    queryFn: () => fetchInboxJson<InboxCaseOption[]>("/api/inbox/cases"),
    enabled: open && mode === "existing",
  });
  const count = messageIds.length;
  const what = count === 1 ? "this message" : `${count} messages`;

  const finish = () => {
    void queryClient.invalidateQueries({ queryKey: inboxKeys.all });
    onOpenChange(false);
    onDone?.();
  };
  const onError = (result: {
    error?: string;
    fieldErrors?: Record<string, string>;
  }) =>
    setError(
      result.error ??
        Object.values(result.fieldErrors ?? {})[0] ??
        "Something went wrong.",
    );

  function submit() {
    setError(null);
    if (mode === "new") {
      run(
        () =>
          createCaseAction({
            messageIds,
            type: type || null,
            priority,
            groupId: groupId || null,
            queueId: queueId || null,
          }),
        { success: "Case created.", onSuccess: finish, onError },
      );
    } else {
      if (!caseId) {
        setError("Pick a case.");
        return;
      }
      run(() => addToCaseAction({ messageIds, caseId }), {
        success: "Added to the case.",
        onSuccess: finish,
        onError,
      });
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "new" ? "Create case" : "Add to case"}
      description={
        mode === "new"
          ? `Start a case with ${what}.`
          : `Add ${what} to an open case.`
      }
    >
      <div className="flex flex-col gap-4">
        <FormAlert message={error} />
        {mode === "new" ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="case-type">Type</Label>
              <NativeSelect
                id="case-type"
                value={type}
                onChange={(e) => setType(e.target.value)}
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
              <Label htmlFor="case-priority">Priority</Label>
              <NativeSelect
                id="case-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {CASE_PRIORITIES.map((p) => (
                  <NativeSelectOption key={p} value={p}>
                    {CASE_PRIORITY_LABELS[p]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="case-group">Group</Label>
              <NativeSelect
                id="case-group"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <NativeSelectOption value="">No group</NativeSelectOption>
                {groups.map((g) => (
                  <NativeSelectOption key={g.id} value={g.id}>
                    {g.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="case-queue">Queue</Label>
              <NativeSelect
                id="case-queue"
                value={queueId}
                onChange={(e) => setQueueId(e.target.value)}
                aria-describedby="case-queue-hint"
              >
                <NativeSelectOption value="">No queue</NativeSelectOption>
                {queues.map((q) => (
                  <NativeSelectOption key={q.id} value={q.id}>
                    {q.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <p id="case-queue-hint" className="text-xs text-muted-foreground">
                {queue?.autoAssign
                  ? "This queue assigns new cases in turn to its teams' members."
                  : "Optional."}
              </p>
            </div>
          </>
        ) : cases.isPending ? (
          <p className="text-sm text-muted-foreground">Loading cases…</p>
        ) : cases.isError ? (
          <FormAlert message={cases.error.message} />
        ) : cases.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            There are no open cases. Create one instead.
          </p>
        ) : (
          <fieldset className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            <legend className="sr-only">Open cases</legend>
            {cases.data.map((c) => (
              <label
                key={c.id}
                className="flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm has-checked:border-primary"
              >
                <input
                  type="radio"
                  name="case"
                  value={c.id}
                  checked={caseId === c.id}
                  onChange={() => setCaseId(c.id)}
                  className="mt-1"
                />
                <span className="flex flex-col">
                  <span className="font-medium">
                    {c.type ? CASE_TYPE_LABELS[c.type] : "Case"} ·{" "}
                    {CASE_STATUS_LABELS[c.status]} ·{" "}
                    {CASE_PRIORITY_LABELS[c.priority]}
                  </span>
                  <span className="line-clamp-1 text-muted-foreground">
                    {c.summary}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {c.messageCount}{" "}
                    {c.messageCount === 1 ? "message" : "messages"}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {mode === "new" ? "Create case" : "Add to case"}
          </Button>
        </div>
      </div>
    </FormDialog>
  );
}
