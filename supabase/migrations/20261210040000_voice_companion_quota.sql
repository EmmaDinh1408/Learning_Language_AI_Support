-- Per-account rate limits for child-safe Hybrid VoiceBot gateway (EVE 5.1).
create table public.eve_voice_companion_usage (
  owner_id uuid not null references auth.users(id) on delete cascade,
  minute_bucket timestamptz not null,
  calls integer not null default 0 check (calls between 0 and 100),
  primary key(owner_id, minute_bucket)
);

create table public.eve_voice_companion_daily (
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls between 0 and 500),
  primary key(owner_id, day)
);

alter table public.eve_voice_companion_usage enable row level security;
alter table public.eve_voice_companion_daily enable row level security;
revoke all on public.eve_voice_companion_usage, public.eve_voice_companion_daily
  from public, anon, authenticated;

create function public.eve_voice_companion_access(account uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  now_utc timestamptz := clock_timestamp();
  bucket timestamptz := date_trunc('minute', now_utc);
  today date := (now_utc at time zone 'UTC')::date;
  minute_calls integer;
  day_calls integer;
begin
  if account is null then
    return 'denied';
  end if;
  delete from public.eve_voice_companion_usage where minute_bucket < bucket - interval '10 minutes';
  delete from public.eve_voice_companion_daily where day < today - interval '2 days';

  insert into public.eve_voice_companion_usage as u(owner_id, minute_bucket, calls)
    values (account, bucket, 0) on conflict do nothing;
  select calls into minute_calls from public.eve_voice_companion_usage
    where owner_id = account and minute_bucket = bucket for update;
  if minute_calls >= 6 then
    return 'limit';
  end if;

  insert into public.eve_voice_companion_daily as d(owner_id, day, calls)
    values (account, today, 0) on conflict do nothing;
  select calls into day_calls from public.eve_voice_companion_daily
    where owner_id = account and day = today for update;
  if day_calls >= 60 then
    return 'limit';
  end if;

  update public.eve_voice_companion_usage set calls = calls + 1
    where owner_id = account and minute_bucket = bucket;
  update public.eve_voice_companion_daily set calls = calls + 1
    where owner_id = account and day = today;
  return 'ok';
end;
$$;

revoke all on function public.eve_voice_companion_access(uuid) from public, anon, authenticated;
grant execute on function public.eve_voice_companion_access(uuid) to service_role;
