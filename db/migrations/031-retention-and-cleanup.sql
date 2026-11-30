-- Signed-in event retention (18 months / 540 days) and unused legacy table cleanup.
-- Run once in the Supabase SQL editor (safe to re-run; idempotent).
-- One transaction: if any statement fails, nothing changes.

begin;

-- 1. Extend public.exhibit_prune_anon() to also prune signed-in exhibit_events
--    older than 18 months (540 days) so Free-tier DB storage cannot grow unboundedly.
--    Preserves all existing unsigned event / rate_limited / survey pruning rules
--    and all SECURITY DEFINER, search_path, and privilege revocation invariants.
create or replace function public.exhibit_prune_anon()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.exhibit_events
   where user_id is null
     and created_at < now() - interval '90 days';
  delete from public.exhibit_events
   where id in (
     select id from public.exhibit_events
      where user_id is null
      order by created_at desc
      offset 200000
   );
  delete from public.exhibit_events
   where event = 'rate_limited'
     and created_at < now() - interval '7 days';
  delete from public.exhibit_events
   where user_id is not null
     and created_at < now() - interval '540 days';
  delete from public.exhibit_surveys
   where user_id is null
     and created_at < now() - interval '180 days';
end;
$$;

revoke all on function public.exhibit_prune_anon() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'exhibit-prune-anon') then
    perform cron.unschedule('exhibit-prune-anon');
  end if;
end;
$$;

select cron.schedule('exhibit-prune-anon', '17 3 * * *', 'select public.exhibit_prune_anon()');

-- 2. Drop the unused legacy public.site_notices table (zero active code references
--    in the repository; removes its 4 stale RLS policies and remaining advisor warnings).
drop table if exists public.site_notices;

notify pgrst, 'reload schema';

commit;
