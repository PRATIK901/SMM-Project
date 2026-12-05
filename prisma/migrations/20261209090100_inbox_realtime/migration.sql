-- Live inbox updates with Supabase Realtime Broadcast, following Supabase's
-- docs (Broadcast from the database, Realtime Authorization):
--   https://supabase.com/docs/guides/realtime/subscribing-to-database-changes
--   https://supabase.com/docs/guides/realtime/authorization
--
-- * Statement-level triggers on public.messages send one private broadcast
--   per workspace per statement (a sync inserting 500 messages sends one),
--   on the topic 'inbox:<workspaceId>'. The payload holds only message ids,
--   never message content: the browser refetches through the app, which
--   checks access again.
-- * Only members of that workspace may receive it: an RLS policy on
--   realtime.messages checks the signed-in user's membership through a
--   security definer function (the public tables have RLS with no policies,
--   so the authenticated role can't read them directly).
-- * realtime.send() never raises (it turns errors into a warning), so a
--   broadcast problem can't stop a message from being stored.
-- RLS on realtime.messages is already enabled by Supabase (the docs say not
-- to enable it in migrations).

create schema if not exists app_private;

-- ---------------------------------------------------------------- triggers

create or replace function app_private.broadcast_inbox_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws record;
begin
  for ws in
    select "workspaceId" as workspace_id,
           count(*)::int as total,
           (array_agg(id order by "createdTime" desc))[1:50] as ids,
           (array_agg(distinct "parentMessageId")
              filter (where "parentMessageId" is not null))[1:50] as parent_ids
      from changed_rows
     group by "workspaceId"
  loop
    perform realtime.send(
      jsonb_build_object(
        'count', ws.total,
        'messageIds', to_jsonb(ws.ids),
        'parentIds', coalesce(to_jsonb(ws.parent_ids), '[]'::jsonb)
      ),
      tg_op,
      'inbox:' || ws.workspace_id::text,
      true
    );
  end loop;
  return null;
end;
$$;

revoke all on function app_private.broadcast_inbox_changes() from public, anon, authenticated;

drop trigger if exists messages_broadcast_insert on public.messages;
create trigger messages_broadcast_insert
after insert on public.messages
referencing new table as changed_rows
for each statement
execute function app_private.broadcast_inbox_changes();

drop trigger if exists messages_broadcast_update on public.messages;
create trigger messages_broadcast_update
after update on public.messages
referencing new table as changed_rows
for each statement
execute function app_private.broadcast_inbox_changes();

-- ----------------------------------------------------------- authorization

-- True when the signed-in Supabase user (auth.uid()) is a member of the
-- workspace in an 'inbox:<workspaceId>' topic. Anything else is false.
create or replace function app_private.can_receive_inbox_topic(topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when topic ~ '^inbox:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists (
      select 1
        from public.memberships m
        join public.users u on u.id = m."userId"
       where u."authUserId" = (select auth.uid())
         and m."workspaceId" = substring(topic from 7)::uuid
    )
    else false
  end;
$$;

revoke all on function app_private.can_receive_inbox_topic(text) from public, anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.can_receive_inbox_topic(text) to authenticated;

drop policy if exists "workspace members receive inbox broadcasts" on realtime.messages;
create policy "workspace members receive inbox broadcasts"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and app_private.can_receive_inbox_topic((select realtime.topic()))
);
