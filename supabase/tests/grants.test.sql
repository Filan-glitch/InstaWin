-- Tabellen- und Funktionsrechte der Rollen. Lokal sind die Standardrechte aus wie in der
-- Produktion (config.jsonc: api.auto_expose_new_tables = false), also prüft das die GRANTs
-- aus den Migrationen. Ausführen mit: pnpm db:test
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

create temp table t_app (t text) on commit drop;
insert into t_app values
  ('profiles'), ('groups'), ('members'), ('giveaways'), ('participations'), ('push_subscriptions');

create temp table t_dml (p text) on commit drop;
insert into t_dml values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE');

select is(
  (select count(*)::int from t_app cross join t_dml
    where not has_table_privilege('authenticated', 'public.' || t, p)),
  0,
  'authenticated darf die App-Tabellen lesen und schreiben (RLS filtert die Zeilen)'
);

select ok(
  not has_table_privilege('authenticated', 'public.extraction_log', 'SELECT')
  and not has_table_privilege('authenticated', 'public.reminders_sent', 'SELECT'),
  'authenticated sieht extraction_log und reminders_sent nicht'
);

select is(
  (select count(*)::int from pg_class c cross join t_dml
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and has_table_privilege('anon', c.oid, p)),
  0,
  'anon hat auf keine Tabelle Rechte'
);

select is(
  (select count(*)::int from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and (has_table_privilege('authenticated', c.oid, 'TRUNCATE')
        or has_table_privilege('anon', c.oid, 'TRUNCATE'))),
  0,
  'Niemand außer Service und Besitzer darf TRUNCATE (umgeht RLS)'
);

select is(
  (select count(*)::int from pg_class c cross join t_dml
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not has_table_privilege('service_role', c.oid, p)),
  0,
  'service_role darf alle Tabellen lesen und schreiben'
);

select ok(
  has_sequence_privilege('service_role', 'public.extraction_log_id_seq', 'USAGE'),
  'service_role darf in extraction_log schreiben (Sequenz)'
);

select ok(
  has_function_privilege('authenticated', 'public.is_member(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.is_owner(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.shares_group_with(uuid)', 'EXECUTE'),
  'authenticated darf die Hilfsfunktionen der Policies ausführen'
);

select ok(
  has_function_privilege('authenticated', 'public.create_group(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.join_group(text)', 'EXECUTE'),
  'authenticated darf Gruppen gründen und beitreten'
);

select ok(
  not has_function_privilege('anon', 'public.create_group(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.is_member(uuid)', 'EXECUTE'),
  'anon darf die RPCs nicht ausführen'
);

select ok(
  not has_function_privilege('authenticated', 'public.due_reminders()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.extractions_today(uuid)', 'EXECUTE'),
  'authenticated darf die Service-Funktionen nicht ausführen'
);

select ok(
  has_function_privilege('service_role', 'public.due_reminders()', 'EXECUTE')
  and has_function_privilege('service_role', 'public.extractions_today(uuid)', 'EXECUTE'),
  'service_role darf die Service-Funktionen ausführen'
);

-- Durchstich wie in der App: als angemeldete Person das eigene Profil lesen.
insert into auth.users (id, email, aud, role)
values ('c3000000-0000-4000-8000-00000000000c', 'test-grants@example.com', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c3000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.profiles where user_id = 'c3000000-0000-4000-8000-00000000000c'),
  1,
  'Angemeldet: eigenes Profil lesbar, ohne permission denied'
);

reset role;

select * from finish();
rollback;
