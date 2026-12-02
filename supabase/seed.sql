-- Testdaten für die lokale Entwicklung (supabase db reset).
-- Anmelden mit alice@example.com oder bob@example.com; den Code zeigt Mailpit unter http://127.0.0.1:54324.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'alice@example.com', '', now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'bob@example.com', '', now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email in ('alice@example.com', 'bob@example.com');

update public.profiles set display_name = 'Alice', land = 'DE', geburtsjahr = 1995
where user_id = '11111111-1111-4111-8111-111111111111';
update public.profiles set display_name = 'Bob', land = 'AT', geburtsjahr = 2009
where user_id = '22222222-2222-4222-8222-222222222222';

insert into public.groups (id, name, invite_code, created_by)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adventsrunde', 'ADVENT2026',
        '11111111-1111-4111-8111-111111111111');

insert into public.members (group_id, user_id, role)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'member');

insert into public.giveaways (
  group_id, url, shortcode, veranstalter, gewinn, ends_at, regionen, min_alter, aufgaben, created_by
)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/p/SeedPost001/', 'SeedPost001',
   '@beispielmarke', 'Adventskalender im Wert von 120 €', now() + interval '20 hours',
   '{DE,AT}', 18, '{folgen,liken,markieren}', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/reel/SeedReel002/', 'SeedReel002',
   '@kaffeerösterei', 'Jahresvorrat Kaffee', now() + interval '4 days',
   '{DE}', null, '{folgen,kommentieren}', '22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/p/SeedPost003/', 'SeedPost003',
   '@spielwaren', 'Lego-Set', now() - interval '2 days',
   '{EU}', null, '{liken,markieren}', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/p/SeedPost004/', 'SeedPost004',
   '@weinhandel', 'Weinpaket', now() + interval '3 hours',
   '{DE}', 18, '{folgen,kommentieren,kauf}', '22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/p/SeedPost005/', 'SeedPost005',
   null, 'Gutschein für ein Wellness-Wochenende', null,
   '{}', null, '{folgen}', '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://www.instagram.com/reel/SeedReel006/', 'SeedReel006',
   '@buchladen', 'Bücherpaket', now() - interval '10 days',
   '{DE,AT,CH}', null, '{liken}', '22222222-2222-4222-8222-222222222222');

update public.giveaways
set ends_at_unsicher = true, warnungen = '{"Kauf nötig","Teilnahme nur über Kommentar mit Foto"}'
where shortcode = 'SeedPost004';

-- Bob hat beim Kaffee mitgemacht und ignoriert das Weinpaket.
insert into public.participations (giveaway_id, user_id, status)
select id, '22222222-2222-4222-8222-222222222222',
       case shortcode when 'SeedReel002' then 'teilgenommen' else 'ignoriert' end::public.participation_status
from public.giveaways
where shortcode in ('SeedReel002', 'SeedPost004', 'SeedPost003');
