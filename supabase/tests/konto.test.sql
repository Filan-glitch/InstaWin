-- Konto löschen und Aufbewahrung der KI-Protokolle. Ausführen mit: pnpm db:test
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email, aud, role)
values
  ('d1000000-0000-4000-8000-0000000000d1', 'test-konto-alice@example.com', 'authenticated', 'authenticated'),
  ('d2000000-0000-4000-8000-0000000000d2', 'test-konto-bob@example.com', 'authenticated', 'authenticated');

create function pg_temp.login(_uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.logout() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- Rechte -------------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.delete_account()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.delete_account()', 'EXECUTE'),
  'Nur angemeldete Personen dürfen ihr Konto löschen'
);

select throws_ok(
  'select public.delete_account()',
  '28000',
  'Nicht angemeldet',
  'Ohne Anmeldung wird nichts gelöscht'
);

-- Alice hat eine Gruppe für sich allein und eine mit Bob ----------------------

select pg_temp.login('d1000000-0000-4000-8000-0000000000d1');

create temp table t_allein on commit drop as select * from public.create_group('Nur Alice');
create temp table t_gemeinsam on commit drop as select * from public.create_group('Mit Bob');
grant select on t_allein, t_gemeinsam to authenticated;

insert into public.giveaways (group_id, url, shortcode, gewinn)
select id, 'https://www.instagram.com/p/KontoAllein/', 'KontoAllein', 'Nur für Alice' from t_allein;
insert into public.giveaways (group_id, url, shortcode, gewinn, rohtext)
select id, 'https://www.instagram.com/p/KontoGemein/', 'KontoGemein', 'Für alle', 'Posttext'
from t_gemeinsam;

insert into public.participations (giveaway_id, status)
select id, 'teilgenommen' from public.giveaways where shortcode = 'KontoGemein';

select pg_temp.login('d2000000-0000-4000-8000-0000000000d2');
select public.join_group((select invite_code from t_gemeinsam));
insert into public.participations (giveaway_id, status)
select id, 'ignoriert' from public.giveaways where shortcode = 'KontoGemein';

-- Bob darf den Eintrag korrigieren, aber Alice nicht als Erstellerin austragen.
update public.giveaways set created_by = null, gewinn = 'Für alle!' where shortcode = 'KontoGemein';

select pg_temp.logout();

select is(
  (select created_by from public.giveaways where shortcode = 'KontoGemein'),
  'd1000000-0000-4000-8000-0000000000d1'::uuid,
  'Den Ersteller kann niemand von Hand entfernen'
);

insert into public.extraction_log (user_id, model, ok)
values
  ('d1000000-0000-4000-8000-0000000000d1', 'test', true),
  ('d2000000-0000-4000-8000-0000000000d2', 'test', true);
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values ('d1000000-0000-4000-8000-0000000000d1', 'https://push.example/konto-alice', 'k', 'a');

-- Alice löscht ihr Konto ---------------------------------------------------

select pg_temp.login('d1000000-0000-4000-8000-0000000000d1');
select lives_ok('select public.delete_account()', 'Alice kann ihr Konto löschen');
select pg_temp.logout();

select is(
  (select count(*)::int from auth.users where id = 'd1000000-0000-4000-8000-0000000000d1'),
  0,
  'Das Konto ist weg'
);

select is(
  (select count(*)::int from public.profiles where user_id = 'd1000000-0000-4000-8000-0000000000d1')
  + (select count(*)::int from public.members where user_id = 'd1000000-0000-4000-8000-0000000000d1'),
  0,
  'Profil und Mitgliedschaften sind weg'
);

select is(
  (select count(*)::int from public.participations where user_id = 'd1000000-0000-4000-8000-0000000000d1')
  + (select count(*)::int from public.extraction_log where user_id = 'd1000000-0000-4000-8000-0000000000d1')
  + (select count(*)::int from public.push_subscriptions where user_id = 'd1000000-0000-4000-8000-0000000000d1'),
  0,
  'Status, KI-Protokoll und Push-Abos sind weg'
);

select is(
  (select count(*)::int from public.groups where id = (select id from t_allein))
  + (select count(*)::int from public.giveaways where shortcode = 'KontoAllein'),
  0,
  'Die Gruppe, in der nur Alice war, ist samt Gewinnspiel gelöscht'
);

select is(
  (select array_agg(user_id) from public.members where group_id = (select id from t_gemeinsam)),
  array['d2000000-0000-4000-8000-0000000000d2'::uuid],
  'Die gemeinsame Gruppe bleibt für Bob'
);

select is(
  (select created_by from public.giveaways where shortcode = 'KontoGemein'),
  null,
  'Alices Eintrag bleibt für Bob, aber ohne Bezug zu ihr'
);

select is(
  (select status::text from public.participations
   where user_id = 'd2000000-0000-4000-8000-0000000000d2'
     and giveaway_id = (select id from public.giveaways where shortcode = 'KontoGemein')),
  'ignoriert',
  'Bobs eigener Status bleibt'
);

select is(
  (select count(*)::int from public.extraction_log where user_id = 'd2000000-0000-4000-8000-0000000000d2'),
  1,
  'Bobs Daten bleiben unberührt'
);

-- Aufbewahrung -------------------------------------------------------------

select ok(
  exists (
    select 1 from cron.job
    where jobname = 'extraction-log-aufraeumen' and command like '%interval ''30 days''%'
  ),
  'KI-Protokolle werden nach 30 Tagen gelöscht'
);

select * from finish();
rollback;
