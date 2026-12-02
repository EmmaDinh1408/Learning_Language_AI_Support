create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.eve_parent_pins (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failures integer not null default 0 check (failures >= 0),
  locked_until timestamptz
);

alter table public.eve_parent_pins enable row level security;
revoke all on public.eve_parent_pins from public, anon, authenticated;

create or replace function public.eve_parent_pin_status()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.eve_parent_pins
    where owner_id = (select auth.uid())
  )
$$;

create or replace function public.eve_parent_pin_authorize(p_pin text, p_confirmation text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := (select auth.uid());
  current_pin public.eve_parent_pins%rowtype;
  inserted integer;
  failures integer;
  retry_after integer;
begin
  if account_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    return pg_catalog.jsonb_build_object('ok', false, 'needsConfirmation', true);
  end if;

  select * into current_pin
  from public.eve_parent_pins
  where owner_id = account_id
  for update;

  if not found then
    if p_confirmation is null or p_confirmation <> p_pin then
      return pg_catalog.jsonb_build_object('ok', false, 'needsConfirmation', true);
    end if;
    insert into public.eve_parent_pins (owner_id, pin_hash)
    values (account_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)))
    on conflict (owner_id) do nothing;
    get diagnostics inserted = row_count;
    select * into current_pin
    from public.eve_parent_pins
    where owner_id = account_id
    for update;
    if inserted = 1 then
      return pg_catalog.jsonb_build_object('ok', true, 'created', true);
    end if;
  end if;

  if current_pin.locked_until is not null and current_pin.locked_until > pg_catalog.clock_timestamp() then
    retry_after := pg_catalog.ceil(pg_catalog.date_part('epoch', current_pin.locked_until - pg_catalog.clock_timestamp()))::integer;
    return pg_catalog.jsonb_build_object('ok', false, 'retryAfter', retry_after);
  end if;

  if extensions.crypt(p_pin, current_pin.pin_hash) = current_pin.pin_hash then
    update public.eve_parent_pins
    set failures = 0, locked_until = null
    where owner_id = account_id;
    return pg_catalog.jsonb_build_object('ok', true, 'created', false);
  end if;

  failures := current_pin.failures + 1;
  update public.eve_parent_pins
  set failures = case when failures >= 5 then 0 else failures end,
      locked_until = case when failures >= 5 then pg_catalog.clock_timestamp() + interval '30 seconds' else null end
  where owner_id = account_id;
  if failures >= 5 then
    return pg_catalog.jsonb_build_object('ok', false, 'retryAfter', 30);
  end if;
  return pg_catalog.jsonb_build_object('ok', false, 'attemptsLeft', 5 - failures);
end
$$;

revoke all on function public.eve_parent_pin_status() from public, anon;
revoke all on function public.eve_parent_pin_authorize(text, text) from public, anon;
grant execute on function public.eve_parent_pin_status() to authenticated;
grant execute on function public.eve_parent_pin_authorize(text, text) to authenticated;
