create table public.eve_adult_demo_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
create table public.eve_adult_demo_total (
  day date primary key,
  calls integer not null default 0
);
create table public.eve_adult_demo_usage (
  owner_id uuid not null references public.eve_adult_demo_accounts(owner_id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  latest timestamptz,
  primary key(owner_id,day)
);
alter table public.eve_adult_demo_accounts enable row level security;
alter table public.eve_adult_demo_total enable row level security;
alter table public.eve_adult_demo_usage enable row level security;
revoke all on public.eve_adult_demo_accounts, public.eve_adult_demo_total, public.eve_adult_demo_usage
  from public, anon, authenticated;

create function public.eve_adult_demo_access(account uuid, reserve boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
  current_usage public.eve_adult_demo_usage%rowtype;
  total_count integer;
begin
  perform 1 from public.eve_adult_demo_accounts where owner_id=account and enabled for share;
  if not found then return 'denied'; end if;
  if not reserve then return 'ok'; end if;
  insert into public.eve_adult_demo_total(day) values (today) on conflict do nothing;
  select calls into total_count from public.eve_adult_demo_total where day=today for update;
  if total_count >= 100 then return 'limit'; end if;
  select * into current_usage from public.eve_adult_demo_usage where owner_id=account and day=today;
  if current_usage.calls >= 10 or current_usage.latest > now() - interval '10 seconds' then return 'limit'; end if;
  insert into public.eve_adult_demo_usage as u(owner_id,day,calls,latest) values (account,today,1,now())
    on conflict(owner_id,day) do update set calls=u.calls+1, latest=excluded.latest;
  update public.eve_adult_demo_total set calls=calls+1 where day=today;
  return 'ok';
end
$$;
revoke all on function public.eve_adult_demo_access(uuid,boolean) from public, anon, authenticated;
grant execute on function public.eve_adult_demo_access(uuid,boolean) to service_role;
