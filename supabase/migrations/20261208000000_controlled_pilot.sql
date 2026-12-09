create table public.eve_pilot_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);

create table public.eve_pilot_revisions (
  owner_id uuid primary key references public.eve_pilot_accounts(owner_id) on delete cascade,
  revision bigint not null default 1
);

alter table public.eve_pilot_accounts enable row level security;
alter table public.eve_pilot_revisions enable row level security;
revoke all on public.eve_pilot_accounts, public.eve_pilot_revisions from anon, authenticated;
grant select on public.eve_pilot_accounts, public.eve_pilot_revisions to authenticated;
create policy pilot_enrollment_read on public.eve_pilot_accounts
  for select to authenticated using (owner_id = (select auth.uid()));
create policy pilot_revision_read on public.eve_pilot_revisions
  for select to authenticated using (
    owner_id = (select auth.uid()) and exists (
      select 1 from public.eve_pilot_accounts where owner_id = (select auth.uid()) and enabled
    )
  );

-- Only invalidation counters enter the publication. Clients reload through the existing RLS.
alter publication supabase_realtime add table public.eve_pilot_revisions;

create function public.eve_signal_pilot_revision() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare account_id uuid;
begin
  account_id := case when tg_op = 'DELETE' then old.owner_id else new.owner_id end;
  insert into public.eve_pilot_revisions(owner_id)
    select owner_id from public.eve_pilot_accounts where owner_id = account_id and enabled
    on conflict (owner_id) do update set revision = eve_pilot_revisions.revision + 1;
  return null;
end
$$;
revoke execute on function public.eve_signal_pilot_revision() from public;

create trigger eve_pilot_workspace after insert or update or delete on public.eve_device_workspace
  for each row execute function public.eve_signal_pilot_revision();
create trigger eve_pilot_events after insert or update or delete on public.eve_device_events
  for each row execute function public.eve_signal_pilot_revision();
create trigger eve_pilot_marks after insert or update or delete on public.eve_device_marks
  for each row execute function public.eve_signal_pilot_revision();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('eve-card-photos', 'eve-card-photos', false, 200000, array['image/jpeg']);

create policy eve_photos_read on storage.objects for select to authenticated using (
  bucket_id = 'eve-card-photos'
  and name ~ ('^' || (select auth.uid())::text || '/[a-f0-9]{64}[.]jpg$')
);
create policy eve_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'eve-card-photos'
  and name ~ ('^' || (select auth.uid())::text || '/[a-f0-9]{64}[.]jpg$')
  and exists (select 1 from public.eve_pilot_accounts where owner_id = (select auth.uid()) and enabled)
);

create function public.eve_check_photo_refs() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(new.cards) as cards(card)
    where card ? 'photoPath' and (
      coalesce(card ->> 'photoPath', '') !~ ('^' || new.owner_id::text || '/[a-f0-9]{64}[.]jpg$')
      or card ->> 'photo' is not null
      or not exists (select 1 from storage.objects
                     where bucket_id = 'eve-card-photos' and name = card ->> 'photoPath')
    )
  ) then
    raise exception 'Invalid card photo reference' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke execute on function public.eve_check_photo_refs() from public;
create trigger eve_workspace_photo_refs before insert or update of cards on public.eve_device_workspace
  for each row execute function public.eve_check_photo_refs();
