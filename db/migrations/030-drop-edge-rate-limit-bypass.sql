-- Drop the legacy edge-rate-limit bypass from exhibit_require_human_pass().
-- Deploy ONLY AFTER functions/_middleware.js is live calling exhibit_report_edge().
-- Safe to re-run (idempotent).

begin;

create or replace function public.exhibit_require_human_pass()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is not null then
    return new;
  end if;

  if tg_table_name = 'exhibit_events'
     and coalesce(current_setting('exhibit.edge_report', true), '') = '1' then
    return new;
  end if;

  if exists (
    select 1
    from public.exhibit_human_passes p
    where p.anon_id = new.anon_id
      and p.expires_at > now()
  ) then
    return new;
  end if;

  raise exception 'human_check';
end;
$$;

revoke all on function public.exhibit_require_human_pass() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
