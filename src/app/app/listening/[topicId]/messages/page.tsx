import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { ListeningFilters } from "@/components/listening/listening-filters";
import { ListeningMessageCard } from "@/components/listening/message-card";
import { MessageListControls } from "@/components/listening/message-list-controls";
import { buttonVariants } from "@/components/ui/button";
import { formatMetricValue } from "@/lib/metrics/formulas";
import { cn } from "@/lib/utils";
import {
  ListeningRequestError,
  MESSAGE_SORTS,
  topicMessages,
} from "@/server/services/listening/view";

import { loadTopicScope } from "../scope";

export const metadata: Metadata = { title: "Topic messages" };

async function Content({
  params,
  searchParams,
}: PageProps<"/app/listening/[topicId]/messages">) {
  const { topicId } = await params;
  const scope = await loadTopicScope(topicId, await searchParams);
  let error = scope.error;
  let page: Awaited<ReturnType<typeof topicMessages>> | null = null;
  try {
    page = await topicMessages(
      scope.ctx.workspace.id,
      topicId,
      scope.view,
      scope.timeZone,
      {
        sort: scope.params.sort,
        page: scope.params.page,
        limit: scope.params.limit,
      },
    );
  } catch (e) {
    if (!(e instanceof ListeningRequestError)) throw e;
    error = e.message;
  }
  const link = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(scope.params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    return `/app/listening/${topicId}/messages?${next.toString()}`;
  };
  return (
    <>
      <ListeningFilters
        idPrefix="listening-messages-filters"
        key={JSON.stringify(scope.params)}
        params={scope.params}
        view={scope.view}
        networks={scope.networks}
        timeZone={scope.timeZone}
      />
      <FormAlert message={error} />
      {page ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {formatMetricValue(page.total)} message
              {page.total === 1 ? "" : "s"} · page {page.paging.current_page} of{" "}
              {page.paging.total_pages}
            </p>
            <MessageListControls
              params={scope.params}
              sort={page.sort}
              limit={page.limit}
              sorts={MESSAGE_SORTS.map((s) => ({ ...s }))}
            />
          </div>
          {page.messages.length === 0 ? (
            <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No messages match these filters.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {page.messages.map((m) => (
                <ListeningMessageCard
                  key={m.id}
                  message={m}
                  timeZone={scope.timeZone}
                  themeNames={scope.themeNames}
                />
              ))}
            </div>
          )}
          <nav aria-label="Pages" className="flex items-center gap-2">
            {page.paging.current_page > 1 ? (
              <Link
                href={link({ page: String(page.paging.current_page - 1) })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Previous
              </Link>
            ) : null}
            {page.paging.current_page < page.paging.total_pages ? (
              <Link
                href={link({ page: String(page.paging.current_page + 1) })}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                Next
              </Link>
            ) : null}
          </nav>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Filters sent</summary>
            <pre className="mt-1 overflow-x-auto font-mono whitespace-pre-wrap">
              {page.filters.join("\n")}
            </pre>
          </details>
        </>
      ) : null}
    </>
  );
}

export default function TopicMessagesPage(
  props: PageProps<"/app/listening/[topicId]/messages">,
) {
  return (
    <section aria-label="Messages" className="flex flex-col gap-4">
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading messages…</p>
        }
      >
        <Content {...props} />
      </Suspense>
    </section>
  );
}
