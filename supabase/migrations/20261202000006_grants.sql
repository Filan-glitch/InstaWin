-- Rechte ausdrücklich vergeben.
--
-- Im Produktionsprojekt ist „Default privileges for new entities“ aus: Neue Tabellen und
-- Funktionen in `public` sind für anon, authenticated und service_role nicht automatisch
-- freigegeben. Die Migrationen 0001–0005 haben sich auf diese Standardrechte verlassen, deshalb
-- bekam die App nach dem Login „permission denied“ (42501). Lokal ist die Einstellung jetzt
-- genauso (config.jsonc: api.auto_expose_new_tables = false).
--
-- Ab jetzt vergibt jede Migration die Rechte für ihre neuen Tabellen und Funktionen selbst.
-- Welche Zeilen jemand sieht oder ändert, entscheidet weiterhin RLS.

grant usage on schema public to authenticated, service_role;

-- App (angemeldete Personen) -----------------------------------------------

grant select, insert, update, delete on
  public.profiles, public.groups, public.members, public.giveaways,
  public.participations, public.push_subscriptions
to authenticated;

-- Die Hilfsfunktionen der Policies laufen mit den Rechten der aufrufenden Person.
grant execute on function public.is_member(uuid), public.is_owner(uuid),
  public.shares_group_with(uuid) to authenticated;

-- Edge Functions und Cron (Service-Key: umgeht RLS, braucht aber Tabellenrechte) ------

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- TRUNCATE umgeht RLS und wird von keinem Browser-Client gebraucht. ---------------

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
