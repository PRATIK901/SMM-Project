"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deletePostAction } from "@/app/app/publishing/actions";
import { ConfirmButton } from "@/components/settings/confirm-button";

/** Deletes a whole unsent post, then returns to the calendar. */
export function DeletePostButton({ postId }: { postId: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <ConfirmButton
      label="Delete post"
      variant="outline"
      title="Delete this post?"
      description="Every profile and send time on it is removed. This can't be undone."
      confirmLabel="Delete post"
      success="Post deleted."
      action={async () => {
        const result = await deletePostAction({ postId });
        if (result.ok && !done) {
          setDone(true);
          startTransition(() => router.push("/app/publishing"));
        }
        return result;
      }}
    />
  );
}
