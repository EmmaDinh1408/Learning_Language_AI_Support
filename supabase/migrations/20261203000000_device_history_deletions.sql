create table public.eve_device_history_deletions (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  through bigint not null check (through >= 0)
);

alter table public.eve_device_history_deletions enable row level security;
revoke all on public.eve_device_history_deletions from public, anon, authenticated;
grant select on public.eve_device_history_deletions to authenticated;
create policy read_own_history_deletion on public.eve_device_history_deletions
  for select to authenticated using ((select auth.uid()) = owner_id);

create function public.eve_clear_device_history(cutoff bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  cleared bigint;
begin
  if owner is null then
    raise exception 'Sign in to clear usage history' using errcode = '42501';
  end if;
  if cutoff is null or cutoff < 0 or cutoff > extract(epoch from pg_catalog.clock_timestamp()) + 300 then
    raise exception 'Invalid history cutoff' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text, 0));
  insert into public.eve_device_history_deletions as d(owner_id, through) values (owner, cutoff)
    on conflict (owner_id) do update set through = greatest(d.through, excluded.through)
    returning through into cleared;
  delete from public.eve_device_events where owner_id = owner and created_at <= cleared;
  return cleared;
end;
$$;
revoke all on function public.eve_clear_device_history(bigint) from public, anon, authenticated;
grant execute on function public.eve_clear_device_history(bigint) to authenticated;

create function public.eve_skip_cleared_device_event()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.owner_id is distinct from auth.uid() then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 0));
  if exists (select 1 from public.eve_device_history_deletions
      where owner_id = new.owner_id and through >= new.created_at) then return null; end if;
  return new;
end;
$$;
create trigger eve_skip_cleared_device_event before insert or update on public.eve_device_events
  for each row execute function public.eve_skip_cleared_device_event();
