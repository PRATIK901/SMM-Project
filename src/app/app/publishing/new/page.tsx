import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { PageHeader } from "@/components/app/page-header";
import { Composer } from "@/components/publishing/composer";
import { requirePagePermission } from "@/server/auth/responses";

import { loadComposerData } from "../composer-data";
import { PublishingFallback } from "../publishing-fallback";

export const metadata: Metadata = { title: "New post" };

async function Content() {
  const { workspace, role, allowed } =
    await requirePagePermission("publishing.manage");
  if (!allowed) {
    return (
      <NoAccess
        role={role}
        needs="Viewers can see posts but not create them."
      />
    );
  }
  const data = await loadComposerData(workspace.id, workspace.timezone);
  return <Composer {...data} initial={null} />;
}

export default function NewPostPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="New post" />
      <Suspense fallback={<PublishingFallback />}>
        <Content />
      </Suspense>
    </div>
  );
}
