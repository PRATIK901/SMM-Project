import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { auditActionLabel } from "@/lib/audit/actions";
import {
  decodeAuditCursor,
  encodeAuditCursor,
  formatAuditDetails,
} from "@/lib/audit/format";
import { formatForUser } from "@/lib/dates";
import { requirePagePermission } from "@/server/auth/responses";
import { listAuditLogs } from "@/server/repositories/audit-logs";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 50;

async function Content({ searchParams }: PageProps<"/app/settings/audit-log">) {
  const { workspace, role, allowed } =
    await requirePagePermission("auditLog.view");
  if (!allowed) {
    return <NoAccess role={role} needs="Only owners can see the audit log." />;
  }

  const before = (await searchParams).before;
  const cursor = decodeAuditCursor(
    typeof before === "string" ? before : undefined,
  );
  // One extra row tells us whether there is an older page.
  const rows = await listAuditLogs(workspace.id, {
    take: PAGE_SIZE + 1,
    before: cursor,
  });
  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);
  const hasOlder = rows.length > PAGE_SIZE && last;

  return (
    <section className="flex flex-col gap-4" aria-labelledby="audit-heading">
      <div>
        <h2 id="audit-heading" className="text-lg font-semibold">
          Audit log
        </h2>
        <p className="text-sm text-muted-foreground">
          Every change made in this workspace, newest first. Times are in{" "}
          {workspace.timezone.replaceAll("_", " ")}.
        </p>
      </div>
      {page.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>What</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">
                  {formatForUser(row.createdAt, workspace.timezone, "PP p")}
                </TableCell>
                <TableCell>
                  {row.actor?.name ?? row.actor?.email ?? "Deleted user"}
                </TableCell>
                <TableCell>{auditActionLabel(row.action)}</TableCell>
                <TableCell className="max-w-md text-sm whitespace-normal text-muted-foreground">
                  {formatAuditDetails(row.metadata)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <nav aria-label="Audit log pages" className="flex gap-2">
        {cursor ? (
          <Link
            href="/app/settings/audit-log"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Newest
          </Link>
        ) : null}
        {hasOlder ? (
          <Link
            href={`/app/settings/audit-log?before=${encodeURIComponent(encodeAuditCursor(last))}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Older entries
          </Link>
        ) : null}
      </nav>
    </section>
  );
}

export default function AuditLogPage(
  props: PageProps<"/app/settings/audit-log">,
) {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content {...props} />
    </Suspense>
  );
}
