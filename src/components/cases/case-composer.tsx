"use client";

import { useState } from "react";

import { commentOnCaseAction } from "@/app/app/cases/actions";
import { replyAction } from "@/app/app/inbox/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { useAction } from "@/components/settings/use-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { COMMENT_MAX_LENGTH } from "@/lib/cases/schemas";

/**
 * Write in a case: an internal comment (only the team sees it), or a reply
 * to one of the case's received messages, sent through its profile and
 * added to the case as SENT.
 */
export function CaseComposer({
  caseId,
  canComment,
  replyTargets,
}: {
  caseId: string;
  canComment: boolean;
  /** Received messages that can be replied to, newest first. */
  replyTargets: { id: string; label: string }[];
}) {
  const { pending, run } = useAction();
  const [mode, setMode] = useState<"comment" | "reply">("comment");
  const [text, setText] = useState("");
  const [target, setTarget] = useState(replyTargets[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const canReply = replyTargets.length > 0;
  if (!canComment && !canReply) return null;
  const current = mode === "reply" && canReply ? "reply" : "comment";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const onError = (r: {
      error?: string;
      fieldErrors?: Record<string, string>;
    }) =>
      setError(
        r.error ??
          Object.values(r.fieldErrors ?? {})[0] ??
          "Something went wrong.",
      );
    if (current === "comment") {
      run(() => commentOnCaseAction({ caseId, body: text }), {
        success: "Comment added.",
        onSuccess: () => setText(""),
        onError,
      });
    } else {
      run(() => replyAction({ messageId: target, text }), {
        success: "Reply sent.",
        onSuccess: () => setText(""),
        onError,
      });
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Write in this case"
      className="flex flex-col gap-2 rounded-lg border p-3"
    >
      <div role="radiogroup" aria-label="What to write" className="flex gap-1">
        {canComment ? (
          <Button
            type="button"
            role="radio"
            aria-checked={current === "comment"}
            variant={current === "comment" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setMode("comment")}
          >
            Internal comment
          </Button>
        ) : null}
        {canReply ? (
          <Button
            type="button"
            role="radio"
            aria-checked={current === "reply"}
            variant={current === "reply" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setMode("reply")}
          >
            Reply
          </Button>
        ) : null}
      </div>
      <FormAlert message={error} />
      {current === "reply" ? (
        <div className="grid gap-1.5">
          <Label htmlFor="case-reply-target">Reply to</Label>
          <NativeSelect
            id="case-reply-target"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {replyTargets.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {t.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <Label htmlFor="case-text" className="sr-only">
        {current === "comment" ? "Comment" : "Reply"}
      </Label>
      <Textarea
        id="case-text"
        rows={3}
        value={text}
        maxLength={current === "comment" ? COMMENT_MAX_LENGTH : undefined}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          current === "comment"
            ? "Only your team sees internal comments."
            : "Write a reply…"
        }
      />
      <Button
        type="submit"
        className="w-fit"
        disabled={pending || text.trim() === ""}
      >
        {current === "comment"
          ? pending
            ? "Adding…"
            : "Add comment"
          : pending
            ? "Sending…"
            : "Send reply"}
      </Button>
    </form>
  );
}
