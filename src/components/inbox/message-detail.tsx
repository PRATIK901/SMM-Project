"use client";

import Link from "next/link";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  ExternalLinkIcon,
  HeartIcon,
  PlusIcon,
  TagIcon,
  UserSearchIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import {
  completeMessagesAction,
  likeAction,
  replyAction,
  tagMessagesAction,
  untagMessageAction,
} from "@/app/app/inbox/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { NetworkBadge } from "@/components/publishing/network-badge";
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
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { formatForUser } from "@/lib/dates";
import {
  ACTION_LABELS,
  FIRST_ACTION_LABELS,
  formatElapsed,
} from "@/lib/inbox/activity";
import { REPLY_MAX_LENGTH } from "@/lib/inbox/schemas";
import type {
  InboxMessageDetailDto,
  InboxThreadMessage,
} from "@/lib/inbox/types";
import { cn } from "@/lib/utils";
import { NETWORK_LABELS, POST_TYPES } from "@/providers/networks";

import { fetchInboxJson, inboxKeys } from "./api";
import { AuthorAvatar } from "./author-avatar";
import { CaseDialog } from "./case-dialog";
import {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
  languageName,
} from "./labels";
import { MessageMedia } from "./message-media";

export function MessageDetail({
  messageId,
  timeZone,
  groups,
  queues,
  currentGroupId,
  onFilterSender,
}: {
  messageId: string;
  timeZone: string;
  groups: { id: string; name: string }[];
  queues: { id: string; name: string; autoAssign: boolean }[];
  currentGroupId: string | null;
  onFilterSender: (guid: string) => void;
}) {
  const query = useQuery({
    queryKey: inboxKeys.message(messageId),
    queryFn: () =>
      fetchInboxJson<InboxMessageDetailDto>(`/api/inbox/messages/${messageId}`),
  });

  if (query.isPending) {
    return (
      <p className="p-4 text-sm text-muted-foreground">Loading message…</p>
    );
  }
  if (query.isError) {
    return (
      <div className="p-4">
        <FormAlert message={query.error.message} />
      </div>
    );
  }
  return (
    <Detail
      message={query.data}
      timeZone={timeZone}
      groups={groups}
      queues={queues}
      currentGroupId={currentGroupId}
      onFilterSender={onFilterSender}
    />
  );
}

function Detail({
  message,
  timeZone,
  groups,
  queues,
  currentGroupId,
  onFilterSender,
}: {
  message: InboxMessageDetailDto;
  timeZone: string;
  groups: { id: string; name: string }[];
  queues: { id: string; name: string; autoAssign: boolean }[];
  currentGroupId: string | null;
  onFilterSender: (guid: string) => void;
}) {
  const queryClient = useQueryClient();
  const { pending, run } = useAction();
  const [caseMode, setCaseMode] = useState<"new" | "existing" | null>(null);
  const time = (iso: string) => formatForUser(iso, timeZone, "PP p");
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: inboxKeys.all });
  const isDm = POST_TYPES[message.postType].kind === "DM";

  return (
    <article aria-label="Message details" className="flex flex-col gap-5 p-4">
      {message.ancestors.length > 0 ? (
        <section
          aria-label="Earlier in the conversation"
          className="flex flex-col gap-2"
        >
          {message.ancestors.map((m) => (
            <ThreadItem key={m.id} message={m} time={time} />
          ))}
        </section>
      ) : null}

      <header className="flex items-start gap-3">
        <AuthorAvatar
          name={message.fromName ?? message.fromScreenName}
          picture={message.fromProfilePicture}
          className="size-10"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-medium">
            {message.fromName ?? message.fromScreenName ?? "Unknown author"}
            {message.fromScreenName && message.fromName ? (
              <span className="ml-1 font-normal text-muted-foreground">
                @{message.fromScreenName}
              </span>
            ) : null}
          </p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <NetworkBadge network={message.network} />
            <span>{POST_TYPES[message.postType].description}</span>
            <span aria-hidden="true">·</span>
            <span>{message.profile.name}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={message.createdTime}>
              {time(message.createdTime)}
            </time>
            {message.languageCode ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{languageName(message.languageCode)}</span>
              </>
            ) : null}
          </p>
          {message.sentByName ? (
            <p className="text-xs text-muted-foreground">
              Sent by {message.sentByName}
            </p>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-3">
        {message.title ? <p className="font-medium">{message.title}</p> : null}
        {message.text ? (
          <p className="text-sm whitespace-pre-wrap">{message.text}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No text</p>
        )}
        {message.reviewRatings?.map((r, i) => (
          <p key={i} className="text-sm">
            Rating: {r.value} of {r.scale}
          </p>
        ))}
        <MessageMedia media={message.visualMedia} isDirectMessage={isDm} />
        {message.clickthroughLink?.long ? (
          <a
            href={message.clickthroughLink.long}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm underline"
          >
            {message.clickthroughLink.name ?? message.clickthroughLink.long}
          </a>
        ) : null}
        {message.hashtags.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            {message.hashtags.map((h) => `#${h}`).join(" ")}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {message.permaLink ? (
            <a
              href={message.permaLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm underline"
            >
              View on {NETWORK_LABELS[message.network]}
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
          {message.fromGuid ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onFilterSender(message.fromGuid!)}
            >
              <UserSearchIcon aria-hidden="true" />
              More from this sender
            </Button>
          ) : null}
        </div>
      </div>

      <Separator />

      {/* Actions */}
      <section aria-label="Actions" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {message.completed ? (
            <Badge variant="secondary">
              <CheckIcon aria-hidden="true" />
              Completed
            </Badge>
          ) : message.can.complete ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(
                  () => completeMessagesAction({ messageIds: [message.id] }),
                  { success: "Marked complete.", onSuccess: refresh },
                )
              }
            >
              <CheckIcon aria-hidden="true" />
              Complete
            </Button>
          ) : null}
          {message.liked ? (
            <Badge variant="secondary">
              <HeartIcon aria-hidden="true" />
              Liked
            </Badge>
          ) : message.can.like ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => likeAction({ messageId: message.id }), {
                  success: "Liked.",
                  onSuccess: refresh,
                })
              }
            >
              <HeartIcon aria-hidden="true" />
              Like
            </Button>
          ) : null}
          {message.can.case ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCaseMode("new")}
              >
                Create case
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCaseMode("existing")}
              >
                Add to case
              </Button>
            </>
          ) : null}
        </div>

        {message.can.reply ? (
          <ReplyForm key={message.id} messageId={message.id} onSent={refresh} />
        ) : message.replyUnavailable ? (
          <p className="text-sm text-muted-foreground">
            {message.replyUnavailable}
          </p>
        ) : null}
      </section>

      {/* Tags */}
      <section aria-label="Tags" className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Tags</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {message.tags.length === 0 ? (
            <span className="text-sm text-muted-foreground">No tags</span>
          ) : null}
          {message.tags.map((tag) => (
            <Badge key={tag.id} variant="outline" className="gap-1">
              <TagIcon aria-hidden="true" />
              {tag.text}
              {message.can.tag ? (
                <button
                  type="button"
                  aria-label={`Remove tag ${tag.text}`}
                  className="rounded-sm hover:bg-muted"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () =>
                        untagMessageAction({
                          messageId: message.id,
                          tagId: tag.id,
                        }),
                      { onSuccess: refresh },
                    )
                  }
                >
                  <XIcon className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </Badge>
          ))}
          {message.can.tag ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button size="xs" variant="ghost" />}
              >
                <PlusIcon aria-hidden="true" />
                Add tag
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56">
                {message.availableTags.length === 0 ? (
                  <p className="p-2 text-sm text-muted-foreground">
                    No more tags can be used here.
                  </p>
                ) : (
                  message.availableTags.map((tag) => (
                    <DropdownMenuItem
                      key={tag.id}
                      onClick={() =>
                        run(
                          () =>
                            tagMessagesAction({
                              messageIds: [message.id],
                              tagIds: [tag.id],
                            }),
                          {
                            success: `Tagged “${tag.text}”.`,
                            onSuccess: refresh,
                          },
                        )
                      }
                    >
                      {tag.text}
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </section>

      {/* Case */}
      <section aria-label="Case" className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Case</h3>
        {message.case ? (
          <p className="text-sm">
            <Link
              href={`/app/cases/${message.case.id}`}
              className="font-medium underline-offset-4 hover:underline"
            >
              {message.case.type ? CASE_TYPE_LABELS[message.case.type] : "Case"}
            </Link>{" "}
            · {CASE_STATUS_LABELS[message.case.status]} ·{" "}
            {CASE_PRIORITY_LABELS[message.case.priority]} ·{" "}
            {message.case.messageCount}{" "}
            {message.case.messageCount === 1 ? "message" : "messages"} · opened{" "}
            {time(message.case.createdTime)}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Not in a case</p>
        )}
      </section>

      {/* Activity (the doc's activity_metadata) */}
      <section aria-label="Response times" className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Response times</h3>
        {message.activity.first.length === 0 ? (
          <p className="text-sm text-muted-foreground">No actions yet</p>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {message.activity.first.map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-muted-foreground">
                  {FIRST_ACTION_LABELS[f.type]}
                </dt>
                <dd>
                  {formatElapsed(f.timeElapsed)} after the message
                  {f.actorName ? `, by ${f.actorName}` : ""}
                </dd>
              </div>
            ))}
            {message.activity.lastUpdate ? (
              <div className="contents">
                <dt className="text-muted-foreground">Last action</dt>
                <dd>{time(message.activity.lastUpdate)}</dd>
              </div>
            ) : null}
          </dl>
        )}
      </section>

      {/* Action history */}
      <section aria-label="Action history" className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">History</h3>
        {message.actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet</p>
        ) : (
          <ol className="flex flex-col gap-1 text-sm">
            {message.actions.map((a) => (
              <li key={a.id}>
                {ACTION_LABELS[a.type]}
                {a.actorName ? ` by ${a.actorName}` : ""}
                <span className="text-muted-foreground">
                  {" "}
                  · {time(a.actionTime)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {message.replies.length > 0 ? (
        <section aria-label="Replies" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">
            Replies ({message.replies.length})
          </h3>
          {message.replies.map((m) => (
            <ThreadItem key={m.id} message={m} time={time} />
          ))}
        </section>
      ) : null}

      {caseMode ? (
        <CaseDialog
          open
          onOpenChange={(open) => !open && setCaseMode(null)}
          mode={caseMode}
          messageIds={[message.id]}
          groups={groups}
          queues={queues}
          defaultGroupId={currentGroupId}
        />
      ) : null}
    </article>
  );
}

function ThreadItem({
  message,
  time,
}: {
  message: InboxThreadMessage;
  time: (iso: string) => string;
}) {
  return (
    <div
      className={cn(
        "flex gap-2 rounded-md border p-2 text-sm",
        message.sentByName ? "bg-muted/50" : "",
      )}
    >
      <AuthorAvatar
        name={message.fromName ?? message.fromScreenName}
        picture={message.fromProfilePicture}
        className="size-6"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            {message.fromName ?? message.fromScreenName ?? "Unknown author"}
          </span>{" "}
          · {time(message.createdTime)}
          {message.sentByName ? ` · sent by ${message.sentByName}` : ""}
        </p>
        <p className="whitespace-pre-wrap">{message.text ?? "No text"}</p>
        <MessageMedia
          media={message.visualMedia}
          isDirectMessage={POST_TYPES[message.postType].kind === "DM"}
        />
      </div>
    </div>
  );
}

function ReplyForm({
  messageId,
  onSent,
}: {
  messageId: string;
  onSent: () => void;
}) {
  const { pending, run } = useAction();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(() => replyAction({ messageId, text }), {
          success: "Reply sent.",
          onSuccess: () => {
            setText("");
            onSent();
          },
          onError: (r) =>
            setError(
              r.error ??
                Object.values(r.fieldErrors ?? {})[0] ??
                "Something went wrong.",
            ),
        });
      }}
    >
      <Label htmlFor={`reply-${messageId}`}>Reply</Label>
      <Textarea
        id={`reply-${messageId}`}
        value={text}
        maxLength={REPLY_MAX_LENGTH}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write a reply…"
      />
      <FormAlert message={error} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          Send reply
        </Button>
      </div>
    </form>
  );
}
