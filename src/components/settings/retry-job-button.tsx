"use client";

import { retryJobAction } from "@/app/app/settings/actions";

import { ConfirmButton } from "./confirm-button";

/** Settings > System: retry one failed job. */
export function RetryJobButton({
  jobId,
  jobLabel,
  publishes,
}: {
  jobId: string;
  jobLabel: string;
  /** A publish job: retrying sends the post. */
  publishes: boolean;
}) {
  return (
    <ConfirmButton
      label="Retry"
      triggerLabel={`Retry ${jobLabel}`}
      title="Retry this job?"
      description={
        publishes
          ? "The post is sent on the next run, within a minute. If the failure said sending was interrupted, check the network first: the post may already be there and would appear twice."
          : "It runs again on the next run, within a minute, with a fresh set of attempts."
      }
      confirmLabel="Retry"
      success="Queued to run again."
      destructive={false}
      variant="outline"
      action={() => retryJobAction({ id: jobId })}
    />
  );
}
