-- Datenschutz: Konto selbst löschen (Art. 17 DSGVO) und KI-Protokolle nicht länger als nötig
-- aufbewahren (Art. 5 Abs. 1 lit. e DSGVO).

-- Löscht das eigene Konto. Profil, Mitgliedschaften, Teilnahme-Status, Push-Abos, Erinnerungen
-- und KI-Protokoll hängen per ON DELETE CASCADE an auth.users und verschwinden mit. Gruppen, in
-- denen sonst niemand ist, werden samt ihren Gewinnspielen gelöscht. Was man in Gruppen mit
-- anderen eingetragen hat, bleibt für sie erhalten, aber ohne Bezug zur Person
-- (created_by wird NULL).
create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;

  delete from public.groups g
  where exists (select 1 from public.members m where m.group_id = g.id and m.user_id = _uid)
    and not exists (select 1 from public.members m where m.group_id = g.id and m.user_id <> _uid);

  delete from auth.users where id = _uid;
end;
$$;

revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- Das Tageslimit braucht nur den heutigen Tag; 30 Tage reichen für einen Blick auf die Kosten.
select cron.schedule(
  'extraction-log-aufraeumen',
  '17 3 * * *',
  $$delete from public.extraction_log where created_at < now() - interval '30 days'$$
);
