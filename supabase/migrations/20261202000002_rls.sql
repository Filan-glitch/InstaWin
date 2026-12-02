-- Row Level Security: Jede Person sieht nur Daten ihrer eigenen Gruppen.

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.giveaways enable row level security;
alter table public.participations enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminders_sent enable row level security;
alter table public.extraction_log enable row level security;

-- Nur Service-Rolle: kein Zugriff für Browser-Clients, auch nicht lesend.
revoke all on public.reminders_sent from anon, authenticated;
revoke all on public.extraction_log from anon, authenticated;

-- Anonyme Besucher bekommen gar nichts.
revoke all on public.profiles, public.groups, public.members, public.giveaways,
  public.participations, public.push_subscriptions from anon;

-- Hilfsfunktionen ----------------------------------------------------------
-- security definer, damit die Policies nicht rekursiv über members laufen.

create function public.is_member(_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.group_id = _group_id and m.user_id = (select auth.uid())
  );
$$;

create function public.is_owner(_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.group_id = _group_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

create function public.shares_group_with(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members mine
    join public.members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = _user_id
  );
$$;

revoke execute on function public.is_member(uuid), public.is_owner(uuid),
  public.shares_group_with(uuid) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- profiles -----------------------------------------------------------------

create policy profiles_select on public.profiles
for select to authenticated
using (user_id = (select auth.uid()) or public.shares_group_with(user_id));

create policy profiles_update_own on public.profiles
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- groups: Anlegen und Beitreten nur über die RPCs create_group und join_group.

create policy groups_select on public.groups
for select to authenticated
using (public.is_member(id));

create policy groups_update_owner on public.groups
for update to authenticated
using (public.is_owner(id))
with check (public.is_owner(id));

-- members ------------------------------------------------------------------

create policy members_select on public.members
for select to authenticated
using (public.is_member(group_id));

-- Austreten: Jede Person darf nur sich selbst entfernen.
create policy members_delete_self on public.members
for delete to authenticated
using (user_id = (select auth.uid()));

-- giveaways ----------------------------------------------------------------

create policy giveaways_select on public.giveaways
for select to authenticated
using (public.is_member(group_id));

create policy giveaways_insert on public.giveaways
for insert to authenticated
with check (public.is_member(group_id) and created_by = (select auth.uid()));

-- Alle in der Gruppe dürfen korrigieren (z. B. ein falsch gelesenes Enddatum).
create policy giveaways_update on public.giveaways
for update to authenticated
using (public.is_member(group_id))
with check (public.is_member(group_id));

create policy giveaways_delete_own on public.giveaways
for delete to authenticated
using (created_by = (select auth.uid()));

-- participations -----------------------------------------------------------

create policy participations_select on public.participations
for select to authenticated
using (
  exists (
    select 1 from public.giveaways g
    where g.id = giveaway_id and public.is_member(g.group_id)
  )
);

create policy participations_insert_own on public.participations
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.giveaways g
    where g.id = giveaway_id and public.is_member(g.group_id)
  )
);

create policy participations_update_own on public.participations
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy participations_delete_own on public.participations
for delete to authenticated
using (user_id = (select auth.uid()));

-- push_subscriptions -------------------------------------------------------

create policy push_subscriptions_own on public.push_subscriptions
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
