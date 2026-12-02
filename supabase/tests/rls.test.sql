-- RLS- und RPC-Tests. Ausführen mit: pnpm db:test (supabase test db)
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

-- Testnutzer ---------------------------------------------------------------

insert into auth.users (id, email, aud, role)
values
  ('a0000000-0000-4000-8000-00000000000a', 'test-alice@example.com', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-00000000000b', 'test-bob@example.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-00000000000c', 'test-carol@example.com', 'authenticated', 'authenticated');

select is(
  (select count(*)::int from public.profiles
   where user_id in ('a0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-00000000000b',
                     'c0000000-0000-4000-8000-00000000000c')),
  3,
  'Trigger legt für jede neue Person ein Profil an'
);

create function pg_temp.login(_uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.logout() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- Alice gründet eine Gruppe ------------------------------------------------

select pg_temp.login('a0000000-0000-4000-8000-00000000000a');

create temp table t_group on commit drop as select * from public.create_group('  Testrunde  ');
grant select on t_group to authenticated;

select is((select name from t_group), 'Testrunde', 'create_group legt die Gruppe mit getrimmtem Namen an');
select matches((select invite_code from t_group), '^[A-HJ-KM-NP-Z2-9]{10}$', 'Einladungscode hat 10 eindeutige Zeichen');
select is(
  (select role::text from public.members where group_id = (select id from t_group)),
  'owner',
  'Gründerin ist Besitzerin'
);

insert into public.giveaways (group_id, url, shortcode, gewinn, ends_at)
select id, 'https://www.instagram.com/p/TestPost01/', 'TestPost01', 'Testgewinn', now() + interval '2 hours'
from t_group;

select is((select count(*)::int from public.giveaways), 1, 'Alice sieht ihr Gewinnspiel');

select throws_ok(
  $$insert into public.giveaways (group_id, url, shortcode) select id, 'https://www.instagram.com/p/TestPost01/', 'TestPost01' from t_group$$,
  '23505',
  null,
  'Derselbe Shortcode in derselben Gruppe ist eine Dublette'
);

select throws_ok(
  $$insert into public.giveaways (group_id, url, created_by) select id, 'https://x', 'b0000000-0000-4000-8000-00000000000b' from t_group$$,
  '42501',
  null,
  'Niemand kann im Namen einer anderen Person eintragen'
);

-- Bob ist noch kein Mitglied -----------------------------------------------

select pg_temp.login('b0000000-0000-4000-8000-00000000000b');

select is((select count(*)::int from public.groups where id = (select id from t_group)), 0, 'Bob sieht fremde Gruppe nicht');
select is((select count(*)::int from public.giveaways), 0, 'Bob sieht fremde Gewinnspiele nicht');
select is(
  (select count(*)::int from public.profiles where user_id = 'a0000000-0000-4000-8000-00000000000a'),
  0,
  'Bob sieht Alices Profil nicht ohne gemeinsame Gruppe'
);

select throws_ok(
  $$insert into public.giveaways (group_id, url) select id, 'https://x' from t_group$$,
  '42501',
  null,
  'Bob kann nicht in fremde Gruppe eintragen'
);

select throws_ok(
  $$select public.join_group('FALSCH1234')$$,
  'P0002',
  'Einladungscode unbekannt',
  'Unbekannter Code wird abgelehnt'
);

-- Bob tritt bei (Kleinschreibung und Leerzeichen werden toleriert)
select lives_ok(
  format('select public.join_group(%L)', lower(' ' || (select invite_code from t_group) || ' ')),
  'Bob tritt per Code bei'
);
select lives_ok(
  format('select public.join_group(%L)', (select invite_code from t_group)),
  'Erneutes Beitreten ist folgenlos'
);

select is((select count(*)::int from public.giveaways), 1, 'Bob sieht nach dem Beitritt das Gewinnspiel');
select is(
  (select count(*)::int from public.profiles where user_id = 'a0000000-0000-4000-8000-00000000000a'),
  1,
  'Bob sieht Alices Profil mit gemeinsamer Gruppe'
);

-- Status pro Person
insert into public.participations (giveaway_id, status)
select id, 'teilgenommen' from public.giveaways;

select throws_ok(
  $$insert into public.participations (giveaway_id, user_id, status) select id, 'a0000000-0000-4000-8000-00000000000a', 'ignoriert' from public.giveaways$$,
  '42501',
  null,
  'Bob kann keinen Status für Alice setzen'
);

-- Bob darf korrigieren, aber nicht löschen und Ersteller nicht ändern
update public.giveaways set gewinn = 'Korrigierter Gewinn', created_by = 'b0000000-0000-4000-8000-00000000000b';
select pg_temp.logout();
select is(
  (select gewinn || '|' || created_by::text from public.giveaways where shortcode = 'TestPost01'),
  'Korrigierter Gewinn|a0000000-0000-4000-8000-00000000000a',
  'Mitglieder korrigieren Felder, created_by bleibt fest'
);
select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
delete from public.giveaways;
select pg_temp.logout();
select is((select count(*)::int from public.giveaways where shortcode = 'TestPost01'), 1, 'Bob kann Alices Eintrag nicht löschen');

-- Carol bleibt außen vor ---------------------------------------------------

select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select is((select count(*)::int from public.participations), 0, 'Carol sieht keine fremden Status');

select throws_ok(
  $$select * from public.reminders_sent$$,
  '42501',
  null,
  'Clients haben keinen Zugriff auf reminders_sent'
);

select throws_ok(
  $$select * from public.due_reminders()$$,
  '42501',
  null,
  'Clients dürfen due_reminders nicht aufrufen'
);

-- Erinnerungen --------------------------------------------------------------

select pg_temp.logout();

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values
  ('a0000000-0000-4000-8000-00000000000a', 'https://push.example/alice', 'k', 'a'),
  ('b0000000-0000-4000-8000-00000000000b', 'https://push.example/bob', 'k', 'a');

select results_eq(
  $$select user_id from public.due_reminders() where giveaway_id = (select id from public.giveaways where shortcode = 'TestPost01')$$,
  $$values ('a0000000-0000-4000-8000-00000000000a'::uuid)$$,
  'Nur wer noch „offen“ hat, wird erinnert (Bob hat teilgenommen)'
);

insert into public.reminders_sent (giveaway_id, user_id)
select id, 'a0000000-0000-4000-8000-00000000000a' from public.giveaways where shortcode = 'TestPost01';

select is(
  (select count(*)::int from public.due_reminders() where giveaway_id = (select id from public.giveaways where shortcode = 'TestPost01')),
  0,
  'Bereits erinnerte Personen kommen nicht noch einmal'
);

select * from finish();
rollback;
