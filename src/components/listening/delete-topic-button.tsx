"use client";

import { deleteTopicAction } from "@/app/app/listening/actions";
import { ConfirmButton } from "@/components/settings/confirm-button";

export function DeleteTopicButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      label="Delete"
      triggerLabel={`Delete topic ${name}`}
      title={`Delete “${name}”?`}
      description="The topic, its themes and every message collected for it are deleted. This can't be undone."
      confirmLabel="Delete topic"
      success="Topic deleted."
      variant="outline"
      action={() => deleteTopicAction({ id })}
    />
  );
}
