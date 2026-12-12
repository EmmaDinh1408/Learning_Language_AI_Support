-- EVE 4.2.2 Milestone I: Forward-only removal of Specialist Mode access & RPC permissions.
-- Business model is strictly 2 roles: Child and Parent (owner_id = auth.uid()).
-- Historical migrations remain untouched and legacy tables are NOT dropped to avoid destructive data loss.

-- 1. Revoke all active specialist access grants safely
delete from public.eve_specialist_grants;

-- 2. Revoke direct table privileges for specialist tables from client roles
revoke all on public.eve_specialists, public.eve_specialist_grants, public.eve_specialist_proposals
  from public, anon, authenticated;

-- 3. Tighten RLS policies to strictly parent owner_id = auth.uid() (zero cross-owner specialist visibility)
drop policy if exists grants_reader on public.eve_specialist_grants;
drop policy if exists proposals_reader on public.eve_specialist_proposals;

create policy grants_owner_only on public.eve_specialist_grants
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy proposals_owner_only on public.eve_specialist_proposals
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- 4. Revoke EXECUTE on all Specialist RPCs from public, anon, and authenticated
do $$
declare signature text;
begin
  foreach signature in array array[
    'eve_join_as_specialist()',
    'eve_manage_specialist(uuid,uuid,boolean)',
    'eve_shared_progress(uuid,uuid)',
    'eve_submit_proposal(uuid,uuid,text,text,text)',
    'eve_decide_proposal(uuid,boolean)'
  ] loop
    if to_regprocedure('public.' || signature) is not null then
      execute 'revoke all on function public.' || signature || ' from public, anon, authenticated';
    end if;
  end loop;
end
$$;
