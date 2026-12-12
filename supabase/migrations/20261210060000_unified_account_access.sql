-- Unified Account Architecture: auto-enroll authenticated users for full feature access
-- without manual allowlist entries, while preserving explicit revocation, RLS, and quotas.

create or replace function public.eve_adult_demo_access(account uuid, reserve boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
  current_usage public.eve_adult_demo_usage%rowtype;
  total_count integer;
begin
  if account is null then
    return 'denied';
  end if;
  insert into public.eve_adult_demo_accounts(owner_id, enabled)
    values (account, true)
    on conflict do nothing;
  perform 1 from public.eve_adult_demo_accounts where owner_id = account and enabled for share;
  if not found then
    return 'denied';
  end if;
  if not reserve then
    return 'ok';
  end if;
  insert into public.eve_adult_demo_total(day) values (today) on conflict do nothing;
  select calls into total_count from public.eve_adult_demo_total where day = today for update;
  if total_count >= 100 then
    return 'limit';
  end if;
  select * into current_usage from public.eve_adult_demo_usage where owner_id = account and day = today;
  if current_usage.calls >= 10 or current_usage.latest > now() - interval '10 seconds' then
    return 'limit';
  end if;
  insert into public.eve_adult_demo_usage as u(owner_id, day, calls, latest) values (account, today, 1, now())
    on conflict(owner_id, day) do update set calls = u.calls + 1, latest = excluded.latest;
  update public.eve_adult_demo_total set calls = calls + 1 where day = today;
  return 'ok';
end
$$;

create or replace function public.eve_ai_claim(account uuid, task_key text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  accepted boolean;
begin
  if account is null then
    return false;
  end if;
  insert into public.eve_adult_demo_accounts(owner_id, enabled)
    values (account, true)
    on conflict do nothing;
  delete from public.eve_ai_request_lease where expires_at < now() - interval '5 minutes';
  insert into public.eve_ai_request_lease(owner_id, task, expires_at)
    select account, task_key, now() + interval '20 seconds'
    from public.eve_adult_demo_accounts where owner_id = account and enabled
    on conflict(owner_id, task) do update set expires_at = excluded.expires_at
      where public.eve_ai_request_lease.expires_at <= now()
    returning true into accepted;
  return coalesce(accepted, false);
end;
$$;

revoke all on function public.eve_adult_demo_access(uuid, boolean), public.eve_ai_claim(uuid, text)
  from public, anon, authenticated;
grant execute on function public.eve_adult_demo_access(uuid, boolean), public.eve_ai_claim(uuid, text)
  to service_role;
