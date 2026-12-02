-- Gewinnspiel-Radar: Tabellen, Typen, Trigger.
-- Erlaubte Werte für regionen und aufgaben spiegeln supabase/functions/_shared/regions.ts.

create extension if not exists pgcrypto with schema extensions;

create type public.member_role as enum ('owner', 'member');
create type public.participation_status as enum ('offen', 'teilgenommen', 'ignoriert');

-- Hilfsfunktionen ----------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 10 Zeichen ohne verwechselbare Zeichen (kein 0/O, 1/I/L).
create function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(10);
  code text := '';
begin
  for i in 0..9 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return code;
end;
$$;

-- Profile ------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  land text check (land ~ '^[A-Z]{2}$'),
  geburtsjahr smallint check (geburtsjahr between 1900 and 2100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Legt beim Registrieren automatisch ein Profil an.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, left(coalesce(split_part(new.email, '@', 1), ''), 40))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Gruppen und Mitglieder ---------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique default public.generate_invite_code(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- user_id verweist auf profiles (das wiederum auf auth.users), damit die App
-- Mitglieder samt Anzeigenamen in einer Abfrage laden kann.
create table public.members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role public.member_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index members_user_id_idx on public.members (user_id);

-- Gewinnspiele -------------------------------------------------------------

create table public.giveaways (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  url text not null check (char_length(url) <= 500),
  shortcode text check (shortcode ~ '^[A-Za-z0-9_-]{5,40}$'),
  veranstalter text check (char_length(veranstalter) <= 100),
  gewinn text check (char_length(gewinn) <= 300),
  ends_at timestamptz,
  ends_at_unsicher boolean not null default false,
  regionen text[] not null default '{}'
    check (regionen <@ array['DE', 'AT', 'CH', 'EU', 'weltweit', 'US', 'unbekannt']::text[]),
  min_alter smallint check (min_alter between 0 and 99),
  aufgaben text[] not null default '{}'
    check (aufgaben <@ array[
      'folgen', 'liken', 'kommentieren', 'markieren', 'story_teilen',
      'frage_beantworten', 'newsletter', 'kauf', 'sonstiges'
    ]::text[]),
  teilnahmebedingungen_url text check (char_length(teilnahmebedingungen_url) <= 500),
  warnungen text[] not null default '{}' check (cardinality(warnungen) <= 10),
  rohtext text check (char_length(rohtext) <= 5000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Teilen zwei Freunde denselben Post, entsteht nur ein Eintrag.
create unique index giveaways_group_shortcode_key
  on public.giveaways (group_id, shortcode)
  where shortcode is not null;

create index giveaways_group_ends_at_idx on public.giveaways (group_id, ends_at);

create trigger giveaways_set_updated_at
before update on public.giveaways
for each row execute function public.set_updated_at();

-- Gruppe, Ersteller und Anlagedatum bleiben nach dem Anlegen fest.
create function public.protect_giveaway_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.group_id := old.group_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end;
$$;

create trigger giveaways_protect_columns
before update on public.giveaways
for each row execute function public.protect_giveaway_columns();

-- Status pro Person. Keine Zeile bedeutet „offen“.
create table public.participations (
  giveaway_id uuid not null references public.giveaways (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  status public.participation_status not null default 'offen',
  updated_at timestamptz not null default now(),
  primary key (giveaway_id, user_id)
);

create index participations_user_id_idx on public.participations (user_id);

create trigger participations_set_updated_at
before update on public.participations
for each row execute function public.set_updated_at();

-- Push und Protokolle ------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null,
  auth text not null,
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

-- Verhindert doppelte Erinnerungen. Nur die Service-Rolle schreibt hier.
create table public.reminders_sent (
  giveaway_id uuid not null references public.giveaways (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (giveaway_id, user_id)
);

-- Zählt KI-Aufrufe für das Tageslimit und die Kosten. Nur die Service-Rolle schreibt hier.
create table public.extraction_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  model text not null,
  input_tokens integer,
  output_tokens integer,
  ok boolean not null
);

create index extraction_log_user_created_idx on public.extraction_log (user_id, created_at);
