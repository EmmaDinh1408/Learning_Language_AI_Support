-- EVE 5.1.1: Server-side parental consent ledger, GroqCloud child model quota, and groq turn provider.

-- 1) Allow 'groq' in synced chat turns alongside 'local', 'gemini', 'fallback', 'safeguard'.
do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.eve_chat_turns'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%provider%';
  if cname is not null then
    execute format('alter table public.eve_chat_turns drop constraint %I', cname);
  end if;
end $$;

alter table public.eve_chat_turns
  add constraint eve_chat_turns_provider_check
  check (provider in ('local', 'gemini', 'groq', 'fallback', 'safeguard'));

-- 2) Server-side parental consent ledger per account and child profile.
create table public.eve_child_consents (
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null default '00000000-0000-0000-0000-000000000000'::uuid,
  granted boolean not null default false,
  policy_version text not null default 'eve-5.1.1-child-safety',
  purpose text not null default 'voicebot_language_support',
  data_scope text not null default 'text_only_age_group_zero_pii',
  approved_provider text not null default 'groq',
  granted_at timestamptz,
  revoked_at timestamptz,
  evidence_hash text not null default '',
  updated_at timestamptz not null default now(),
  primary key (owner_id, profile_id)
);

alter table public.eve_child_consents enable row level security;
revoke all on public.eve_child_consents from public, anon, authenticated;
grant select on public.eve_child_consents to authenticated;

create policy child_consent_owner_select on public.eve_child_consents
  for select to authenticated using ((select auth.uid()) = owner_id);

create function public.eve_set_child_consent(
  profile uuid default '00000000-0000-0000-0000-000000000000'::uuid,
  is_granted boolean default false,
  policy_ver text default 'eve-5.1.1-child-safety',
  provider_scope text default 'groq',
  evidence text default ''
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_profile uuid := coalesce(profile, '00000000-0000-0000-0000-000000000000'::uuid);
  now_utc timestamptz := clock_timestamp();
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if target_profile <> '00000000-0000-0000-0000-000000000000'::uuid then
    perform 1 from public.eve_child_profiles
      where id = target_profile and owner_id = actor and not archived;
    if not found then
      raise exception 'Profile not owned by caller' using errcode = '42501';
    end if;
  end if;
  if provider_scope is distinct from 'groq' then
    raise exception 'Unsupported child provider scope' using errcode = '22023';
  end if;
  insert into public.eve_child_consents(
    owner_id, profile_id, granted, policy_version, purpose, data_scope,
    approved_provider, granted_at, revoked_at, evidence_hash, updated_at
  ) values (
    actor, target_profile, is_granted,
    left(coalesce(nullif(trim(policy_ver), ''), 'eve-5.1.1-child-safety'), 64),
    'voicebot_language_support',
    'text_only_age_group_zero_pii',
    'groq',
    case when is_granted then now_utc else null end,
    case when is_granted then null else now_utc end,
    left(coalesce(evidence, ''), 128),
    now_utc
  )
  on conflict (owner_id, profile_id) do update set
    granted = excluded.granted,
    policy_version = excluded.policy_version,
    approved_provider = excluded.approved_provider,
    granted_at = case when excluded.granted then now_utc else public.eve_child_consents.granted_at end,
    revoked_at = case when excluded.granted then null else now_utc end,
    evidence_hash = excluded.evidence_hash,
    updated_at = now_utc;
  return is_granted;
end;
$$;

create function public.eve_verify_child_consent(
  account uuid,
  profile uuid default '00000000-0000-0000-0000-000000000000'::uuid
)
returns boolean language sql security definer set search_path = ''
as $$
  select exists(
    select 1 from public.eve_child_consents
    where owner_id = account
      and profile_id = coalesce(profile, '00000000-0000-0000-0000-000000000000'::uuid)
      and granted = true
      and revoked_at is null
      and approved_provider = 'groq'
  );
$$;

revoke all on function public.eve_set_child_consent(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.eve_set_child_consent(uuid, boolean, text, text, text) to authenticated;
revoke all on function public.eve_verify_child_consent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.eve_verify_child_consent(uuid, uuid) to service_role;

-- 3) Dedicated GroqCloud child model rate limiter & circuit breaker (hard-blocks Gemini IDs).
create table public.eve_child_model_limits (
  model text primary key check (model ~ '^(qwen/[a-z0-9][a-z0-9._-]{1,60}|openai/gpt-oss-[a-z0-9._-]{1,40})$'),
  rpm integer not null check (rpm between 1 and 30),
  tpm integer not null check (tpm between 100 and 250000),
  rpd integer not null check (rpd between 1 and 1000),
  failures integer not null default 0 check (failures between 0 and 3),
  blocked_until timestamptz not null default '-infinity'
);

insert into public.eve_child_model_limits(model, rpm, tpm, rpd) values
  ('qwen/qwen3.8-27b', 20, 6000, 500),
  ('openai/gpt-oss-20b', 20, 6000, 500)
on conflict (model) do nothing;

create table public.eve_child_ai_attempts (
  model text not null references public.eve_child_model_limits(model) on delete cascade,
  started_at timestamptz not null,
  tokens integer not null check (tokens between 1 and 1024)
);
create index eve_child_ai_attempts_time on public.eve_child_ai_attempts(started_at, model);

alter table public.eve_child_model_limits enable row level security;
alter table public.eve_child_ai_attempts enable row level security;
revoke all on public.eve_child_model_limits, public.eve_child_ai_attempts
  from public, anon, authenticated;

create function public.eve_child_ai_reserve(model_id text, token_budget integer)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  stamp timestamptz;
  today timestamptz;
  minute_ago timestamptz;
  caps public.eve_child_model_limits%rowtype;
  minute_project integer;
  tokens_project integer;
  minute_model integer;
  tokens_model integer;
  daily_project integer;
  daily_model integer;
begin
  if token_budget is null or token_budget not between 1 and 1024 then
    return 'invalid';
  end if;
  if model_id is null or model_id !~ '^(qwen/[a-z0-9][a-z0-9._-]{1,60}|openai/gpt-oss-[a-z0-9._-]{1,40})$' then
    return 'disabled';
  end if;
  perform pg_advisory_xact_lock(550266);
  stamp := clock_timestamp();
  today := date_trunc('day', stamp at time zone 'UTC') at time zone 'UTC';
  minute_ago := stamp - interval '60 seconds';

  insert into public.eve_child_model_limits(model, rpm, tpm, rpd)
    values (model_id, 20, 6000, 500)
    on conflict (model) do nothing;

  select * into caps from public.eve_child_model_limits where model = model_id;
  if caps.blocked_until > stamp then
    return 'circuit';
  end if;

  delete from public.eve_child_ai_attempts where started_at < today - interval '1 day';
  select count(*) filter(where started_at > minute_ago),
         coalesce(sum(tokens) filter(where started_at > minute_ago), 0),
         count(*) filter(where started_at > minute_ago and model = model_id),
         coalesce(sum(tokens) filter(where started_at > minute_ago and model = model_id), 0),
         count(*) filter(where started_at >= today),
         count(*) filter(where started_at >= today and model = model_id)
    into minute_project, tokens_project, minute_model, tokens_model, daily_project, daily_model
    from public.eve_child_ai_attempts where started_at >= least(today, minute_ago);

  -- Organization-level conservative ceiling below Groq Free Tier (30 RPM / 8K TPM / 1K RPD).
  if minute_project >= 20 or tokens_project + token_budget > 6000 or daily_project >= 500 then
    return 'project_limit';
  end if;
  if minute_model >= caps.rpm or tokens_model + token_budget > caps.tpm or daily_model >= caps.rpd then
    return 'model_limit';
  end if;

  insert into public.eve_child_ai_attempts(model, started_at, tokens) values (model_id, stamp, token_budget);
  return 'ok';
end;
$$;

create function public.eve_child_ai_record(model_id text, outcome integer, wait_seconds integer)
returns void language sql security definer set search_path = ''
as $$
  update public.eve_child_model_limits
  set failures = case when outcome = 200 then 0 when outcome in (0, 502, 503, 504) then least(failures + 1, 3) else failures end,
      blocked_until = greatest(blocked_until, now() + make_interval(secs => greatest(
        least(coalesce(wait_seconds, 0), 86400),
        case when outcome in (400, 404) then 3600
             when outcome = 429 then 60
             when outcome in (0, 502, 503, 504) and failures >= 1 then 30
             else 0 end)))
  where model = model_id;
$$;

revoke all on function public.eve_child_ai_reserve(text, integer), public.eve_child_ai_record(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.eve_child_ai_reserve(text, integer), public.eve_child_ai_record(text, integer, integer)
  to service_role;
