-- Version 3.9 tables remain the primary profile. Additional profiles use a separate namespace.
create table public.eve_child_profiles (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(name) <= 30),
  archived boolean not null default false,
  primary key (owner_id, id)
);
alter table public.eve_child_profiles enable row level security;
revoke all on public.eve_child_profiles from public, anon, authenticated;
grant select on public.eve_child_profiles to authenticated;
create policy child_catalog_owner on public.eve_child_profiles for select to authenticated
  using (owner_id = (select auth.uid()));

create function public.eve_put_child_profile(child uuid, nickname text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or child is null or child='00000000-0000-0000-0000-000000000000'
    or char_length(trim(coalesce(nickname, ''))) not between 1 and 30 then
    raise exception 'Invalid profile' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text, 4));
  if not exists (select 1 from public.eve_child_profiles where owner_id=auth.uid() and id=child)
    and (select count(*) from public.eve_child_profiles where owner_id=auth.uid() and not archived) >= 9 then
    raise exception 'Profile limit reached' using errcode = '22023';
  end if;
  insert into public.eve_child_profiles as p(owner_id,id,name) values (auth.uid(), child, trim(nickname))
  on conflict (owner_id,id) do update set name=excluded.name where not p.archived;
  if not found then raise exception 'Profile archived' using errcode = '42501'; end if;
end
$$;

create function public.eve_has_active_child(child uuid) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from public.eve_child_profiles where owner_id=(select auth.uid()) and id=child and not archived) $$;

create function public.eve_lock_active_child() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.owner_id is distinct from auth.uid() then return new; end if;
  perform 1 from public.eve_child_profiles where owner_id=new.owner_id and id=new.profile_id and not archived for share;
  if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
  return new;
end
$$;
revoke execute on function public.eve_lock_active_child() from public;

do $$
declare
  entry text[];
begin
  foreach entry slice 1 in array array[
    ['workspace','device_workspace'], ['events','device_events'], ['marks','device_marks'],
    ['deletions','device_history_deletions'], ['turns','chat_turns'], ['memories','chat_memories']
  ] loop
    execute format('create table public.%I (like public.%I including defaults including generated including constraints)',
      'eve_profile_' || entry[1], 'eve_' || entry[2]);
    execute format('alter table public.%I add column profile_id uuid not null, add foreign key (owner_id, profile_id) references public.eve_child_profiles(owner_id,id) on delete cascade, add primary key (owner_id, profile_id%s)',
      'eve_profile_' || entry[1], case entry[1] when 'events' then ',id' when 'turns' then ',id'
        when 'memories' then ',id' when 'marks' then ',item_id,local_day' else '' end);
    execute format('alter table public.%I enable row level security', 'eve_profile_' || entry[1]);
    execute format('revoke all on public.%I from public, anon, authenticated', 'eve_profile_' || entry[1]);
    if entry[1]='deletions' then
      execute 'grant select on public.eve_profile_deletions to authenticated';
    else
      execute format('grant select, insert, update, delete on public.%I to authenticated', 'eve_profile_' || entry[1]);
      execute format('create trigger eve_lock_child before insert or update on public.%I
        for each row execute function public.eve_lock_active_child()', 'eve_profile_' || entry[1]);
    end if;
    execute format('create policy owner_only on public.%I to authenticated using
      (owner_id=(select auth.uid()) and public.eve_has_active_child(profile_id))
      with check (owner_id=(select auth.uid()) and public.eve_has_active_child(profile_id))', 'eve_profile_' || entry[1]);
  end loop;
end $$;

create index eve_profile_events_by_day on public.eve_profile_events(owner_id,profile_id,local_day);
create index eve_profile_turns_cursor on public.eve_profile_turns(owner_id,profile_id,server_updated,id);
create index eve_profile_memories_cursor on public.eve_profile_memories(owner_id,profile_id,server_updated,id);

create trigger eve_profile_workspace_revision before insert or update on public.eve_profile_workspace
  for each row execute function public.eve_workspace_revision();
create trigger eve_profile_marks_revision before insert or update on public.eve_profile_marks
  for each row execute function public.eve_workspace_revision();
create trigger eve_profile_turns_revision before insert or update on public.eve_profile_turns
  for each row execute function public.eve_chat_revision();
create trigger eve_profile_memories_revision before insert or update on public.eve_profile_memories
  for each row execute function public.eve_chat_revision();

create trigger eve_profile_pilot_workspace after insert or update or delete on public.eve_profile_workspace
  for each row execute function public.eve_signal_pilot_revision();
create trigger eve_profile_pilot_events after insert or update or delete on public.eve_profile_events
  for each row execute function public.eve_signal_pilot_revision();
create trigger eve_profile_pilot_marks after insert or update or delete on public.eve_profile_marks
  for each row execute function public.eve_signal_pilot_revision();

create function public.eve_clear_profile_history(child uuid, cutoff bigint) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare cleared bigint;
begin
  if not public.eve_has_active_child(child) then raise exception 'Profile unavailable' using errcode='42501'; end if;
  if cutoff is null or cutoff < 0 or cutoff > extract(epoch from clock_timestamp())::bigint + 300 then
    raise exception 'Invalid cutoff' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || child::text, 0));
  insert into public.eve_profile_deletions as d(owner_id,profile_id,through) values(auth.uid(),child,cutoff)
    on conflict(owner_id,profile_id) do update set through=greatest(d.through,excluded.through)
    returning through into cleared;
  delete from public.eve_profile_events where owner_id=auth.uid() and profile_id=child and created_at<=cleared;
  return cleared;
end
$$;

create function public.eve_skip_cleared_profile_event() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.owner_id is distinct from auth.uid() or not public.eve_has_active_child(new.profile_id) then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text || new.profile_id::text, 0));
  if exists (select 1 from public.eve_profile_deletions
    where owner_id=new.owner_id and profile_id=new.profile_id and through>=new.created_at) then return null; end if;
  return new;
end
$$;
revoke execute on function public.eve_skip_cleared_profile_event() from public;
create trigger eve_profile_history_tombstone before insert or update on public.eve_profile_events
  for each row execute function public.eve_skip_cleared_profile_event();

create function public.eve_check_profile_photo_refs() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(new.cards) as cards(card)
    where card ? 'photoPath' and (
      coalesce(card ->> 'photoPath','') !~ ('^' || new.owner_id::text || '/' || new.profile_id::text || '/[a-f0-9]{64}[.]jpg$')
      or card ->> 'photo' is not null
      or not exists (select 1 from storage.objects where bucket_id='eve-card-photos' and name=card ->> 'photoPath')
    )
  ) then raise exception 'Invalid profile photo reference' using errcode='23514'; end if;
  return new;
end
$$;
revoke execute on function public.eve_check_profile_photo_refs() from public;
create trigger eve_profile_photo_refs before insert or update of cards on public.eve_profile_workspace
  for each row execute function public.eve_check_profile_photo_refs();

create policy eve_profile_photos_read on storage.objects for select to authenticated using (
  bucket_id='eve-card-photos' and exists (
    select 1 from public.eve_child_profiles p where p.owner_id=(select auth.uid()) and not p.archived
      and storage.objects.name ~ ('^' || p.owner_id::text || '/' || p.id::text || '/[a-f0-9]{64}[.]jpg$')
  )
);
create policy eve_profile_photos_upload on storage.objects for insert to authenticated with check (
  bucket_id='eve-card-photos' and exists (
    select 1 from public.eve_child_profiles p where p.owner_id=(select auth.uid()) and not p.archived
      and storage.objects.name ~ ('^' || p.owner_id::text || '/' || p.id::text || '/[a-f0-9]{64}[.]jpg$')
  ) and exists (select 1 from public.eve_pilot_accounts where owner_id=(select auth.uid()) and enabled)
);

create table public.eve_specialists (
  id uuid primary key references auth.users(id) on delete cascade
);
create table public.eve_specialist_grants (
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  specialist_id uuid not null references public.eve_specialists(id) on delete cascade,
  primary key(owner_id,profile_id,specialist_id),
  check (owner_id <> specialist_id)
);
create table public.eve_specialist_proposals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  specialist_id uuid references public.eve_specialists(id) on delete set null,
  kind text not null check (kind in ('week','scenario')),
  title text not null check (char_length(title) between 1 and 80),
  detail text not null check (char_length(detail) between 1 and 800),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now()
);
create index eve_specialist_inbox on public.eve_specialist_proposals(owner_id,profile_id,created_at desc);
alter table public.eve_specialists enable row level security;
alter table public.eve_specialist_grants enable row level security;
alter table public.eve_specialist_proposals enable row level security;
revoke all on public.eve_specialists, public.eve_specialist_grants, public.eve_specialist_proposals from public, anon, authenticated;
grant select on public.eve_specialist_grants, public.eve_specialist_proposals to authenticated;
create policy grants_reader on public.eve_specialist_grants for select to authenticated
  using (owner_id=(select auth.uid()) or specialist_id=(select auth.uid()));
create policy proposals_reader on public.eve_specialist_proposals for select to authenticated
  using (owner_id=(select auth.uid()) or (specialist_id=(select auth.uid()) and exists (
    select 1 from public.eve_specialist_grants g
    where g.owner_id=eve_specialist_proposals.owner_id and g.profile_id=eve_specialist_proposals.profile_id
      and g.specialist_id=(select auth.uid())
  )));

create function public.eve_join_as_specialist() returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.eve_specialists(id) values(auth.uid()) on conflict do nothing;
  return auth.uid();
end
$$;

create function public.eve_manage_specialist(child uuid, specialist uuid, enabled boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if enabled then
    if child='00000000-0000-0000-0000-000000000000' then
      if not exists (select 1 from public.eve_device_workspace where owner_id=auth.uid()) then
        raise exception 'Profile unavailable' using errcode='42501';
      end if;
    else
      perform 1 from public.eve_child_profiles where owner_id=auth.uid() and id=child and not archived for share;
      if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
    end if;
    insert into public.eve_specialist_grants(owner_id,profile_id,specialist_id) values(auth.uid(),child,specialist)
      on conflict do nothing;
  else
    delete from public.eve_specialist_grants where owner_id=auth.uid() and profile_id=child and specialist_id=specialist;
  end if;
end
$$;

create function public.eve_shared_progress(parent uuid, child uuid)
returns table(local_day text, kind text, total bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.eve_specialist_grants g
    where g.owner_id=parent and g.profile_id=child and g.specialist_id=auth.uid()) then
    raise exception 'Profile unavailable' using errcode='42501';
  end if;
  if child='00000000-0000-0000-0000-000000000000' then
    return query select e.local_day,e.kind,count(*) from public.eve_device_events e
      where e.owner_id=parent and e.local_day >= (current_date-29)::text group by e.local_day,e.kind
      order by e.local_day,e.kind;
  else
    return query select e.local_day,e.kind,count(*) from public.eve_profile_events e
      where e.owner_id=parent and e.profile_id=child and e.local_day >= (current_date-29)::text group by e.local_day,e.kind
      order by e.local_day,e.kind;
  end if;
end
$$;

create function public.eve_submit_proposal(parent uuid, child uuid, proposal_kind text, proposal_title text, proposal_detail text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.eve_specialist_grants g where g.owner_id=parent and g.profile_id=child and g.specialist_id=auth.uid() for share;
  if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
  insert into public.eve_specialist_proposals(owner_id,profile_id,specialist_id,kind,title,detail)
    values(parent,child,auth.uid(),proposal_kind,trim(proposal_title),trim(proposal_detail));
end
$$;

create function public.eve_decide_proposal(proposal uuid, approve boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.eve_specialist_proposals p set status=case when approve then 'approved' else 'declined' end
    where p.id=proposal and p.owner_id=auth.uid() and p.status='pending'
      and exists (select 1 from public.eve_specialist_grants g where g.owner_id=p.owner_id
        and g.profile_id=p.profile_id and g.specialist_id=p.specialist_id);
  if not found then raise exception 'Proposal unavailable' using errcode='42501'; end if;
end
$$;

create function public.eve_archive_child_profile(child uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare collection text;
begin
  if child='00000000-0000-0000-0000-000000000000' then
    insert into public.eve_child_profiles(owner_id,id,name,archived) values(auth.uid(),child,'',true)
      on conflict(owner_id,id) do update set name='', archived=true;
    delete from public.eve_specialist_grants where owner_id=auth.uid() and profile_id=child;
    delete from public.eve_specialist_proposals where owner_id=auth.uid() and profile_id=child;
    foreach collection in array array['device_workspace','device_events','device_marks','device_history_deletions','chat_turns','chat_memories'] loop
      execute format('delete from public.%I where owner_id=$1','eve_'||collection) using auth.uid();
    end loop;
    return;
  end if;
  update public.eve_child_profiles set archived=true,name='' where owner_id=auth.uid() and id=child;
  if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
  delete from public.eve_specialist_grants where owner_id=auth.uid() and profile_id=child;
  delete from public.eve_specialist_proposals where owner_id=auth.uid() and profile_id=child;
  foreach collection in array array['workspace','events','marks','deletions','turns','memories'] loop
    execute format('delete from public.%I where owner_id=$1 and profile_id=$2','eve_profile_'||collection)
      using auth.uid(),child;
  end loop;
end
$$;

create function public.eve_primary_available() returns boolean
language sql stable set search_path = ''
as $$ select not exists (select 1 from public.eve_child_profiles
  where owner_id=(select auth.uid()) and id='00000000-0000-0000-0000-000000000000' and archived) $$;

do $$
declare collection text;
begin
  foreach collection in array array['device_workspace','device_events','device_marks','device_history_deletions','chat_turns','chat_memories'] loop
    execute format('create policy active_primary on public.%I as restrictive to authenticated
      using (public.eve_primary_available()) with check (public.eve_primary_available())', 'eve_'||collection);
  end loop;
end $$;

create policy active_primary_photos on storage.objects as restrictive to authenticated
  using (bucket_id <> 'eve-card-photos' or name !~ '^[0-9a-f-]{36}/[a-f0-9]{64}[.]jpg$' or public.eve_primary_available())
  with check (bucket_id <> 'eve-card-photos' or name !~ '^[0-9a-f-]{36}/[a-f0-9]{64}[.]jpg$' or public.eve_primary_available());

do $$
declare signature text;
begin
  foreach signature in array array[
    'eve_put_child_profile(uuid,text)','eve_has_active_child(uuid)','eve_clear_profile_history(uuid,bigint)',
    'eve_join_as_specialist()','eve_manage_specialist(uuid,uuid,boolean)','eve_shared_progress(uuid,uuid)',
    'eve_submit_proposal(uuid,uuid,text,text,text)','eve_decide_proposal(uuid,boolean)','eve_archive_child_profile(uuid)',
    'eve_primary_available()'
  ] loop
    execute 'revoke all on function public.' || signature || ' from public, anon';
    execute 'grant execute on function public.' || signature || ' to authenticated';
  end loop;
end
$$;
