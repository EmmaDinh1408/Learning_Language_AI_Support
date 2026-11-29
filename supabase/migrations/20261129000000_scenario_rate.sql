create table public.eve_scenario_requests (
  subject uuid not null,
  requested_at timestamptz not null
);

create index eve_scenario_requests_subject_time
  on public.eve_scenario_requests (subject, requested_at);

alter table public.eve_scenario_requests enable row level security;
revoke all on public.eve_scenario_requests from public, anon, authenticated;

create function public.eve_take_scenario_slot(p_subject uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  checked_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject::text, 0));
  checked_at := pg_catalog.clock_timestamp();
  delete from public.eve_scenario_requests
    where subject = p_subject and requested_at <= checked_at - interval '60 seconds';
  if (select count(*) from public.eve_scenario_requests where subject = p_subject) >= 10 then
    return false;
  end if;
  insert into public.eve_scenario_requests (subject, requested_at) values (p_subject, checked_at);
  return true;
end
$$;

revoke execute on function public.eve_take_scenario_slot(uuid) from public, anon, authenticated;
grant execute on function public.eve_take_scenario_slot(uuid) to service_role;
