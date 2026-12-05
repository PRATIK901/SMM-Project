/**
 * SQL for the media bucket's storage policies (see setup-storage.ts).
 * Bucket names are restricted so they can be written into policy SQL safely.
 */
export const BUCKET_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** Roles that may upload and delete media ("publishing.manage"). */
const WRITE_ROLES = "('OWNER', 'ADMIN', 'MEMBER')";

export function storageSetupSql(bucket: string): string[] {
  if (!BUCKET_NAME_PATTERN.test(bucket)) {
    throw new Error(
      `Invalid bucket name "${bucket}": use 3-63 lowercase letters, digits and hyphens.`,
    );
  }
  const name = (op: string) => `"media ${bucket} ${op}"`;
  const inBucket = `bucket_id = '${bucket}'`;
  const role = `app_private.storage_workspace_role((storage.foldername(name))[1])`;

  return [
    // A schema PostgREST does not expose, so the helper can't be called
    // through the Data API.
    `create schema if not exists app_private`,
    `revoke all on schema app_private from public`,
    `grant usage on schema app_private to authenticated`,
    // The signed-in user's role in the workspace named by the first folder of
    // an object path, or null. SECURITY DEFINER because the public tables have
    // RLS on with no policies (the app reaches them only through Prisma).
    `create or replace function app_private.storage_workspace_role(workspace_folder text)
     returns text
     language plpgsql
     stable
     security definer
     set search_path = ''
     as $$
     begin
       return (
         select m."role"::text
         from public.memberships m
         join public.users u on u."id" = m."userId"
         where u."authUserId" = (select auth.uid())
           and m."workspaceId"::text = workspace_folder
       );
     end;
     $$`,
    `revoke all on function app_private.storage_workspace_role(text) from public`,
    `grant execute on function app_private.storage_workspace_role(text) to authenticated`,

    `drop policy if exists ${name("select")} on storage.objects`,
    `create policy ${name("select")} on storage.objects
       for select to authenticated
       using (${inBucket} and ${role} is not null)`,

    `drop policy if exists ${name("insert")} on storage.objects`,
    `create policy ${name("insert")} on storage.objects
       for insert to authenticated
       with check (${inBucket} and ${role} in ${WRITE_ROLES})`,

    `drop policy if exists ${name("delete")} on storage.objects`,
    `create policy ${name("delete")} on storage.objects
       for delete to authenticated
       using (${inBucket} and ${role} in ${WRITE_ROLES})`,
  ];
}
