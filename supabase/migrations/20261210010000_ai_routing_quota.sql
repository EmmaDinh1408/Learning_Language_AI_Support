-- One hosted Postgres ledger is shared by all gateway instances.
create table public.eve_ai_model_limits (
  model text primary key check (model ~ '^[a-z0-9][a-z0-9.-]{0,100}$'),
  rpm integer not null check (rpm between 1 and 20),
  tpm integer not null check (tpm between 1 and 250000),
  rpd integer not null check (rpd between 1 and 500),
  failures integer not null default 0 check (failures between 0 and 3),
  blocked_until timestamptz not null default '-infinity'
);
insert into public.eve_ai_model_limits(model,rpm,tpm,rpd) values
  ('gemini-3.5-flash-lite',15,250000,500),
  ('gemini-4-hydrogen',5,250000,20);

create table public.eve_ai_attempts (
  model text not null references public.eve_ai_model_limits(model),
  started_at timestamptz not null,
  tokens integer not null check (tokens between 1 and 4096)
);
create index eve_ai_attempts_time on public.eve_ai_attempts(started_at,model);

create table public.eve_ai_request_lease (
  owner_id uuid not null references public.eve_adult_demo_accounts(owner_id) on delete cascade,
  task text not null check (task ~ '^[a-z]{2}:[a-z]{1,16}$'),
  expires_at timestamptz not null,
  primary key(owner_id,task)
);
alter table public.eve_ai_model_limits enable row level security;
alter table public.eve_ai_attempts enable row level security;
alter table public.eve_ai_request_lease enable row level security;
revoke all on public.eve_ai_model_limits, public.eve_ai_attempts, public.eve_ai_request_lease
  from public,anon,authenticated;

create function public.eve_ai_claim(account uuid, task_key text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare accepted boolean;
begin
  delete from public.eve_ai_request_lease where expires_at < now() - interval '5 minutes';
  insert into public.eve_ai_request_lease(owner_id,task,expires_at)
    select account,task_key,now() + interval '20 seconds'
    from public.eve_adult_demo_accounts where owner_id=account and enabled
    on conflict(owner_id,task) do update set expires_at=excluded.expires_at
      where public.eve_ai_request_lease.expires_at <= now()
    returning true into accepted;
  return coalesce(accepted,false);
end;
$$;

create function public.eve_ai_reserve(model_id text, token_budget integer)
returns text language plpgsql security definer set search_path=''
as $$
declare
  stamp timestamptz;
  today timestamptz;
  minute_ago timestamptz;
  caps public.eve_ai_model_limits%rowtype;
  minute_project integer;
  tokens_project integer;
  minute_model integer;
  tokens_model integer;
  daily_project integer;
  daily_model integer;
begin
  if token_budget is null or token_budget not between 1 and 4096 then return 'invalid'; end if;
  perform pg_advisory_xact_lock(440155);
  stamp := clock_timestamp();
  today := date_trunc('day', stamp at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
  minute_ago := stamp - interval '60 seconds';
  select * into caps from public.eve_ai_model_limits where model=model_id;
  if not found then return 'disabled'; end if;
  if caps.blocked_until > stamp then return 'circuit'; end if;
  delete from public.eve_ai_attempts where started_at < today - interval '1 day';
  select count(*) filter(where started_at > minute_ago),
         coalesce(sum(tokens) filter(where started_at > minute_ago),0),
         count(*) filter(where started_at > minute_ago and model=model_id),
         coalesce(sum(tokens) filter(where started_at > minute_ago and model=model_id),0),
         count(*) filter(where started_at >= today),
         count(*) filter(where started_at >= today and model=model_id)
    into minute_project,tokens_project,minute_model,tokens_model,daily_project,daily_model
    from public.eve_ai_attempts where started_at >= least(today,minute_ago);
  if minute_project >= 20 or tokens_project + token_budget > 500000 or daily_project >= 100 then return 'project_limit'; end if;
  if minute_model >= caps.rpm or tokens_model + token_budget > caps.tpm or daily_model >= caps.rpd then return 'model_limit'; end if;
  insert into public.eve_ai_attempts values(model_id,stamp,token_budget);
  return 'ok';
end;
$$;

create function public.eve_ai_record(model_id text, outcome integer, wait_seconds integer)
returns void language sql security definer set search_path=''
as $$
  update public.eve_ai_model_limits
  set failures=case when outcome=200 then 0 when outcome in (0,502,503,504) then least(failures+1,3) else failures end,
      blocked_until=greatest(blocked_until, now() + make_interval(secs => greatest(
        least(coalesce(wait_seconds,0),86400),
        case when outcome=404 then 3600 when outcome=429 then 60
          when outcome in (0,502,503,504) and failures>=1 then 30 else 0 end)))
  where model=model_id;
$$;
revoke all on function public.eve_ai_claim(uuid,text),public.eve_ai_reserve(text,integer),public.eve_ai_record(text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.eve_ai_claim(uuid,text),public.eve_ai_reserve(text,integer),public.eve_ai_record(text,integer,integer)
  to service_role;
