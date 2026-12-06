-- Datenschutz: Konto selbst löschen (Art. 17 DSGVO) und KI-Protokolle nicht länger als nötig
-- aufbewahren (Art. 5 Abs. 1 lit. e DSGVO).

-- Der Ersteller eines Gewinnspiels bleibt fest (sonst könnte jemand aus der Gruppe ihn auf NULL
-- setzen und der Person das Löschen ihres Eintrags nehmen). Bisher hat der Trigger aber auch
-- ON DELETE SET NULL zurückgedreht: Nach dem Löschen eines Kontos zeigte created_by weiter auf
-- die gelöschte Person (ohne Fehler, weil Postgres den Fremdschlüssel bei unverändertem Wert
-- nicht neu prüft). Jetzt darf created_by NULL werden, sobald es das Konto nicht mehr gibt.
-- security definer, weil angemeldete Personen auth.users nicht lesen dürfen.
create or replace function public.protect_giveaway_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.group_id := old.group_id;
  new.created_at := old.created_at;
  if new.created_by is distinct from old.created_by then
    if new.created_by is null
       and old.created_by is not null
       and not exists (select 1 from auth.users u where u.id = old.created_by) then
      return new;
    end if;
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_giveaway_columns() from public, anon, authenticated;

-- Verweise auf schon gelöschte Konten nachträglich entfernen.
update public.giveaways g
set created_by = null
where g.created_by is not null
  and not exists (select 1 from auth.users u where u.id = g.created_by);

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
