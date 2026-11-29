create table public.eve_chat_turns (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  session_id uuid not null,
  created_at timestamptz not null,
  changed_at text not null,
  server_updated timestamptz not null default clock_timestamp(),
  locale text not null check (locale in ('vi', 'en')),
  child text not null check (char_length(child) <= 500),
  eve text not null check (char_length(eve) <= 500),
  provider text not null check (provider in ('local', 'gemini', 'fallback', 'safeguard')),
  audio text check (char_length(audio) <= 345000),
  has_audio boolean generated always as (audio is not null) stored,
  deleted boolean not null default false,
  primary key(owner_id, id),
  check (not deleted or (child = '' and eve = '' and audio is null))
);

create table public.eve_chat_memories (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  fact text not null check (char_length(fact) <= 45),
  changed_at text not null,
  server_updated timestamptz not null default clock_timestamp(),
  deleted boolean not null default false,
  primary key(owner_id, id),
  check (not deleted or fact = '')
);

create index eve_chat_turn_updates on public.eve_chat_turns(owner_id,server_updated,id);
create index eve_chat_turn_history on public.eve_chat_turns(owner_id,created_at desc,id desc);
create index eve_chat_memory_updates on public.eve_chat_memories(owner_id,server_updated,id);

alter table public.eve_chat_turns enable row level security;
alter table public.eve_chat_memories enable row level security;
revoke all on public.eve_chat_turns, public.eve_chat_memories from public, anon, authenticated;
grant select, insert, update on public.eve_chat_turns, public.eve_chat_memories to authenticated;

create policy chat_turn_read on public.eve_chat_turns
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy chat_turn_insert on public.eve_chat_turns
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy chat_turn_update on public.eve_chat_turns
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy chat_memory_read on public.eve_chat_memories
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy chat_memory_insert on public.eve_chat_memories
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy chat_memory_update on public.eve_chat_memories
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create function public.eve_chat_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.deleted or (not new.deleted and old.changed_at >= new.changed_at) then
      return old;
    end if;
  end if;
  new.server_updated := pg_catalog.clock_timestamp();
  return new;
end
$$;

create trigger eve_chat_turn_revision before insert or update on public.eve_chat_turns
  for each row execute function public.eve_chat_revision();
create trigger eve_chat_memory_revision before insert or update on public.eve_chat_memories
  for each row execute function public.eve_chat_revision();
