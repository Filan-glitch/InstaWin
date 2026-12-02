-- Gewinnspiele und Status im Zusammenspiel (Phase 2). Ausführen mit: pnpm db:test
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (id, email, aud, role)
values
  ('a1000000-0000-4000-8000-00000000000a', 'test-anna@example.com', 'authenticated', 'authenticated'),
  ('b1000000-0000-4000-8000-00000000000b', 'test-ben@example.com', 'authenticated', 'authenticated');

update public.profiles set display_name = 'Anna' where user_id = 'a1000000-0000-4000-8000-00000000000a';
update public.profiles set display_name = 'Ben' where user_id = 'b1000000-0000-4000-8000-00000000000b';

create function pg_temp.login(_uid uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims',
                    json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.logout() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- Anna gründet eine Gruppe und trägt ein, Ben tritt bei --------------------

select pg_temp.login('a1000000-0000-4000-8000-00000000000a');
create temp table t_runde on commit drop as select * from public.create_group('Runde');
grant select on t_runde to authenticated;

insert into public.giveaways (group_id, url, shortcode, gewinn, ends_at)
select id, 'https://www.instagram.com/p/AnnaPost1/', 'AnnaPost1', 'Kopfhörer', now() + interval '1 day'
from t_runde;

select throws_ok(
  $$insert into public.giveaways (group_id, url, shortcode) select id, 'https://x', 'kein shortcode!' from t_runde$$,
  '23514',
  null,
  'Ungültige Shortcodes lehnt die Datenbank ab'
);

insert into public.participations (giveaway_id, status)
select id, 'teilgenommen' from public.giveaways where shortcode = 'AnnaPost1';

select pg_temp.login('b1000000-0000-4000-8000-00000000000b');
select public.join_group((select invite_code from t_runde));

-- Status setzen wie die App (Upsert) ---------------------------------------

select lives_ok(
  $$insert into public.participations (giveaway_id, status)
    select id, 'ignoriert' from public.giveaways where shortcode = 'AnnaPost1'
    on conflict (giveaway_id, user_id) do update set status = excluded.status$$,
  'Ben legt seinen Status per Upsert an'
);
select lives_ok(
  $$insert into public.participations (giveaway_id, status)
    select id, 'teilgenommen' from public.giveaways where shortcode = 'AnnaPost1'
    on conflict (giveaway_id, user_id) do update set status = excluded.status$$,
  'Ben ändert seinen Status per Upsert'
);
select is(
  (select status::text from public.participations where user_id = 'b1000000-0000-4000-8000-00000000000b'),
  'teilgenommen',
  'Der zweite Upsert überschreibt den ersten'
);

select is(
  (select count(*)::int from public.participations p
   join public.profiles pr on pr.user_id = p.user_id
   where p.status = 'teilgenommen' and pr.display_name in ('Anna', 'Ben')),
  2,
  'Ben sieht, wer in der Gruppe mitgemacht hat, samt Namen'
);

update public.participations set status = 'offen'
where user_id = 'a1000000-0000-4000-8000-00000000000a';
select pg_temp.logout();
select is(
  (select status::text from public.participations where user_id = 'a1000000-0000-4000-8000-00000000000a'),
  'teilgenommen',
  'Ben kann Annas Status nicht ändern'
);

-- Gruppe bleibt fest --------------------------------------------------------

select pg_temp.login('b1000000-0000-4000-8000-00000000000b');
create temp table t_bens on commit drop as select * from public.create_group('Bens Runde');
update public.giveaways set group_id = (select id from t_bens), gewinn = 'Kopfhörer (Over-Ear)'
where shortcode = 'AnnaPost1';
select pg_temp.logout();
select is(
  (select (group_id = (select id from t_runde))::text || '|' || gewinn
   from public.giveaways where shortcode = 'AnnaPost1'),
  'true|Kopfhörer (Over-Ear)',
  'Bearbeiten ändert Felder, verschiebt aber nicht in eine andere Gruppe'
);

-- Derselbe Post darf in verschiedenen Gruppen stehen
select pg_temp.login('b1000000-0000-4000-8000-00000000000b');
select lives_ok(
  $$insert into public.giveaways (group_id, url, shortcode)
    select id, 'https://www.instagram.com/p/AnnaPost1/', 'AnnaPost1' from t_bens$$,
  'Derselbe Shortcode in einer anderen Gruppe ist keine Dublette'
);

-- Löschen --------------------------------------------------------------------

select pg_temp.login('a1000000-0000-4000-8000-00000000000a');
select is(
  (select count(*)::int from public.giveaways where shortcode = 'AnnaPost1'),
  1,
  'Anna sieht nur den Eintrag ihrer Gruppe'
);
delete from public.giveaways where shortcode = 'AnnaPost1';
select pg_temp.logout();
select is(
  (select count(*)::int from public.giveaways where group_id = (select id from t_runde)),
  0,
  'Die Erstellerin kann ihren Eintrag löschen'
);
select is(
  (select count(*)::int from public.participations p
   where p.user_id in ('a1000000-0000-4000-8000-00000000000a', 'b1000000-0000-4000-8000-00000000000b')),
  0,
  'Mit dem Gewinnspiel verschwinden auch die Status'
);

-- Realtime ------------------------------------------------------------------

select results_eq(
  $$select tablename::text collate "C" from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' order by 1$$,
  $$values ('giveaways' collate "C"), ('participations')$$,
  'Realtime überträgt Gewinnspiele und Status'
);

select * from finish();
rollback;
