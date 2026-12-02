-- KI-Extraktion (Phase 3): Tageslimit pro Person.

-- Aufrufe seit Mitternacht deutscher Zeit, auch fehlgeschlagene. Nur die Edge Function
-- (Service-Rolle) fragt das ab, bevor sie Claude aufruft.
create function public.extractions_today(_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.extraction_log
  where user_id = _user_id
    and created_at >= (date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');
$$;

revoke execute on function public.extractions_today(uuid) from public, anon, authenticated;
grant execute on function public.extractions_today(uuid) to service_role;
