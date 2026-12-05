import { formatInTimeZone } from "date-fns-tz";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { PageHeader } from "@/components/app/page-header";
import { FormAlert } from "@/components/forms/form-alert";
import { Composer } from "@/components/publishing/composer";
import { DeletePostButton } from "@/components/publishing/delete-post-button";
import { buttonVariants } from "@/components/ui/button";
import { requirePagePermission } from "@/server/auth/responses";
import { findPostForEdit } from "@/server/repositories/publishing";

import { loadComposerData } from "../../composer-data";
import { PublishingFallback } from "../../publishing-fallback";

export const metadata: Metadata = { title: "Edit post" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Content({
  params,
}: PageProps<"/app/publishing/posts/[postId]">) {
  const { postId } = await params;
  const { workspace, role, allowed } =
    await requirePagePermission("publishing.manage");
  if (!allowed) {
    return (
      <NoAccess role={role} needs="Viewers can see posts but not edit them." />
    );
  }
  if (!UUID.test(postId)) notFound();
  const post = await findPostForEdit(workspace.id, postId);
  if (!post) notFound();

  const sent = post.deliveries.some(
    (d) =>
      d.deliveryStatus === "PUBLISHED" || d.deliveryStatus === "PUBLISHING",
  );
  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert message="This post has already been sent to at least one profile, so it can't be edited. You can still reschedule or delete its other deliveries on the calendar." />
        <div>
          <Link
            href="/app/publishing"
            className={buttonVariants({ variant: "outline" })}
          >
            Back to the calendar
          </Link>
        </div>
      </div>
    );
  }

  const data = await loadComposerData(workspace.id, workspace.timezone);
  const times = [
    ...new Set(post.deliveries.map((d) => d.scheduledTime.getTime())),
  ].map((t) =>
    formatInTimeZone(new Date(t), workspace.timezone, "yyyy-MM-dd'T'HH:mm"),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <DeletePostButton postId={post.id} />
      </div>
      <Composer
        {...data}
        initial={{
          postId: post.id,
          groupId: post.groupId,
          profileIds: post.profiles.map((p) => p.profileId),
          text: post.text ?? "",
          networkTexts: post.networkTexts,
          media: post.media.map((m) => ({
            mediaId: m.mediaAssetId,
            universalVideoId: m.facebookUniversalVideoId ?? "",
            customLabels: m.facebookCustomLabels,
          })),
          tagIds: post.tags.map((t) => t.tagId),
          scheduledTimes: times,
        }}
      />
    </div>
  );
}

export default function EditPostPage(
  props: PageProps<"/app/publishing/posts/[postId]">,
) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Edit post" />
      <Suspense fallback={<PublishingFallback />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
