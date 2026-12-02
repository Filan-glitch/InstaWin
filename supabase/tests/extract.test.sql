-- Tageslimit der KI-Extraktion (Phase 3). Ausführen mit: pnpm db:test
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email, aud, role)
values
  ('a2000000-0000-4000-8000-00000000000a', 'test-ella@example.com', 'authenticated', 'authenticated'),
  ('b2000000-0000-4000-8000-00000000000b', 'test-finn@example.com', 'authenticated', 'authenticated');

create temp table t_mitternacht on commit drop as
select date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' as ts;

select is(
  (select extract(hour from ts at time zone 'Europe/Berlin')::int from t_mitternacht),
  0,
  'Der Tag beginnt um Mitternacht deutscher Zeit'
);

insert into public.extraction_log (user_id, created_at, model, input_tokens, output_tokens, ok)
select 'a2000000-0000-4000-8000-00000000000a'::uuid, ts + interval '1 minute', 'claude-haiku-5-5', 1000, 200, true from t_mitternacht
union all
select 'a2000000-0000-4000-8000-00000000000a'::uuid, ts + interval '2 minutes', 'claude-haiku-5-5', null, null, false from t_mitternacht
union all
select 'a2000000-0000-4000-8000-00000000000a'::uuid, ts - interval '1 minute', 'claude-haiku-5-5', 1000, 200, true from t_mitternacht
union all
select 'b2000000-0000-4000-8000-00000000000b'::uuid, ts + interval '1 minute', 'claude-haiku-5-5', 1000, 200, true from t_mitternacht;

select is(
  public.extractions_today('a2000000-0000-4000-8000-00000000000a'),
  2,
  'Zählt nur heutige Aufrufe der Person, auch fehlgeschlagene'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select throws_ok(
  $$select public.extractions_today('a2000000-0000-4000-8000-00000000000a')$$,
  '42501',
  null,
  'Clients dürfen das Limit nicht abfragen'
);

select throws_ok(
  $$select * from public.extraction_log$$,
  '42501',
  null,
  'Clients sehen das Protokoll nicht'
);

reset role;
set local role service_role;
select is(
  public.extractions_today('b2000000-0000-4000-8000-00000000000b'),
  1,
  'Die Service-Rolle (Edge Function) darf das Limit abfragen'
);

reset role;
select * from finish();
rollback;
