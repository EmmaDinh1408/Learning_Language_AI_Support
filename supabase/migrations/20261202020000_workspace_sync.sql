create table public.eve_device_workspace (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  child_name text not null default '' check (char_length(child_name) <= 30),
  settings jsonb not null default '{"columns":3,"rate":1,"autoRead":true,"translations":false}'::jsonb,
  cards jsonb not null default '[]'::jsonb,
  schedule jsonb not null default '[]'::jsonb,
  history_enabled boolean not null default false,
  ai_enabled boolean not null default false,
  updated_at text not null default '',
  server_updated timestamptz not null default clock_timestamp()
);

create table public.eve_device_events (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('aac', 'practice', 'scenario')),
  outcome text check (outcome is null or outcome in ('matched', 'other', 'unavailable')),
  local_day text not null check (local_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  created_at bigint not null,
  primary key (owner_id, id)
);

create table public.eve_device_marks (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text not null check (char_length(item_id) <= 80),
  local_day text not null check (local_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  done boolean not null default true,
  updated_at text not null default '',
  server_updated timestamptz not null default clock_timestamp(),
  primary key (owner_id, item_id, local_day)
);

create index eve_device_events_day on public.eve_device_events(owner_id, local_day desc);
create index eve_device_marks_day on public.eve_device_marks(owner_id, local_day desc);

alter table public.eve_device_workspace enable row level security;
alter table public.eve_device_events enable row level security;
alter table public.eve_device_marks enable row level security;

revoke all on public.eve_device_workspace, public.eve_device_events, public.eve_device_marks from public, anon, authenticated;
grant select, insert, update, delete on public.eve_device_workspace, public.eve_device_events, public.eve_device_marks to authenticated;

create policy workspace_read on public.eve_device_workspace
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy workspace_insert on public.eve_device_workspace
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy workspace_update on public.eve_device_workspace
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy workspace_delete on public.eve_device_workspace
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy event_read on public.eve_device_events
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy event_insert on public.eve_device_events
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy event_update on public.eve_device_events
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy event_delete on public.eve_device_events
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy mark_read on public.eve_device_marks
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy mark_insert on public.eve_device_marks
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy mark_update on public.eve_device_marks
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy mark_delete on public.eve_device_marks
  for delete to authenticated using ((select auth.uid()) = owner_id);

create or replace function public.eve_workspace_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.updated_at <> '' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.server_updated := pg_catalog.clock_timestamp();
  return new;
end
$$;

create trigger eve_device_workspace_revision before insert or update on public.eve_device_workspace
  for each row execute function public.eve_workspace_revision();
create trigger eve_device_marks_revision before insert or update on public.eve_device_marks
  for each row execute function public.eve_workspace_revision();
