-- A server revision protects snapshots from stale writes across devices.
create function public.eve_store_workspace_v5(child uuid, base timestamptz, snapshot jsonb)
returns timestamptz language plpgsql set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  revision timestamptz;
  stamp text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
begin
  if owner is null then return null; end if;
  if child is null then
    if base is null then
      insert into public.eve_device_workspace(owner_id,child_name,settings,cards,schedule,updated_at)
        values(owner,snapshot->>'child_name',snapshot->'settings',snapshot->'cards',snapshot->'schedule',stamp)
        on conflict(owner_id) do nothing returning server_updated into revision;
    else
      update public.eve_device_workspace set child_name=snapshot->>'child_name',settings=snapshot->'settings',
        cards=snapshot->'cards',schedule=snapshot->'schedule',updated_at=greatest(stamp,updated_at)
        where owner_id=owner and server_updated=base returning server_updated into revision;
    end if;
  else
    if base is null then
      insert into public.eve_profile_workspace(owner_id,profile_id,child_name,settings,cards,schedule,updated_at)
        values(owner,child,snapshot->>'child_name',snapshot->'settings',snapshot->'cards',snapshot->'schedule',stamp)
        on conflict(owner_id,profile_id) do nothing returning server_updated into revision;
    else
      update public.eve_profile_workspace set child_name=snapshot->>'child_name',settings=snapshot->'settings',
        cards=snapshot->'cards',schedule=snapshot->'schedule',updated_at=greatest(stamp,updated_at)
        where owner_id=owner and profile_id=child and server_updated=base returning server_updated into revision;
    end if;
  end if;
  return revision;
end;
$$;
revoke all on function public.eve_store_workspace_v5(uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.eve_store_workspace_v5(uuid,timestamptz,jsonb) to authenticated;

create table public.eve_vocab_reviews (
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  locale text not null check (locale in ('vi','en')),
  card_id text not null check (length(card_id) between 1 and 80),
  local_day date not null,
  rating text not null check (rating in ('again','remembered')),
  interval_days integer not null check (interval_days between 1 and 30),
  due_day date not null,
  created_at bigint not null check (created_at >= 0),
  primary key (owner_id,profile_id,locale,card_id,local_day)
);
alter table public.eve_vocab_reviews enable row level security;
create index eve_vocab_reviews_recent on public.eve_vocab_reviews(owner_id,profile_id,local_day desc,locale,card_id);
revoke all on public.eve_vocab_reviews from public,anon,authenticated;
grant select, insert, update on public.eve_vocab_reviews to authenticated;
create policy vocab_owner on public.eve_vocab_reviews for all to authenticated
  using (owner_id=(select auth.uid()) and (
    profile_id='00000000-0000-0000-0000-000000000000' or exists (
      select 1 from public.eve_child_profiles c where c.owner_id=eve_vocab_reviews.owner_id
        and c.id=eve_vocab_reviews.profile_id and not c.archived
    )));

create function public.eve_review_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cutoff bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text || new.profile_id::text, 526));
  if new.profile_id='00000000-0000-0000-0000-000000000000' then
    select through into cutoff from public.eve_device_history_deletions where owner_id=new.owner_id;
  else
    select through into cutoff from public.eve_profile_deletions where owner_id=new.owner_id and profile_id=new.profile_id;
  end if;
  if new.created_at <= coalesce(cutoff,-1) then return null; end if;
  if tg_op='UPDATE' and (old.rating='again' or new.rating=old.rating) then return old; end if;
  return new;
end;
$$;
revoke all on function public.eve_review_guard() from public,anon,authenticated;
create trigger eve_review_guard before insert or update on public.eve_vocab_reviews
  for each row execute function public.eve_review_guard();

create function public.eve_clear_reviews_at_tombstone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare child uuid := '00000000-0000-0000-0000-000000000000';
begin
  if tg_table_name='eve_profile_deletions' then child := new.profile_id; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text || child::text, 526));
  delete from public.eve_vocab_reviews
    where owner_id=new.owner_id and profile_id=child and created_at<=new.through;
  return new;
end;
$$;
revoke all on function public.eve_clear_reviews_at_tombstone() from public,anon,authenticated;
create trigger eve_clear_device_reviews after insert or update on public.eve_device_history_deletions
  for each row execute function public.eve_clear_reviews_at_tombstone();
create trigger eve_clear_profile_reviews after insert or update on public.eve_profile_deletions
  for each row execute function public.eve_clear_reviews_at_tombstone();
