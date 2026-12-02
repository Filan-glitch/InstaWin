-- RPCs für Gruppen und Erinnerungen.

-- Legt eine Gruppe an und macht die aufrufende Person zur Besitzerin.
create function public.create_group(_name text)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _group public.groups;
begin
  if _uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;

  insert into public.groups (name, created_by)
  values (btrim(_name), _uid)
  returning * into _group;

  insert into public.members (group_id, user_id, role)
  values (_group.id, _uid, 'owner');

  return _group;
end;
$$;

-- Tritt einer Gruppe per Einladungscode bei. Mehrfaches Beitreten ist folgenlos.
create function public.join_group(_invite_code text)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _group public.groups;
begin
  if _uid is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;

  select * into _group
  from public.groups
  where invite_code = upper(regexp_replace(_invite_code, '[^A-Za-z0-9]', '', 'g'));

  if not found then
    raise exception 'Einladungscode unbekannt' using errcode = 'P0002';
  end if;

  insert into public.members (group_id, user_id, role)
  values (_group.id, _uid, 'member')
  on conflict (group_id, user_id) do nothing;

  return _group;
end;
$$;

-- Gewinnspiele, die in den nächsten 24 Stunden enden, je Person, die noch „offen“ hat,
-- ein Push-Abo besitzt und noch nicht erinnert wurde. Aufruf nur durch die Service-Rolle.
create function public.due_reminders()
returns table (
  user_id uuid,
  giveaway_id uuid,
  gewinn text,
  veranstalter text,
  ends_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, g.id, g.gewinn, g.veranstalter, g.ends_at
  from public.giveaways g
  join public.members m on m.group_id = g.group_id
  left join public.participations p on p.giveaway_id = g.id and p.user_id = m.user_id
  where g.ends_at > now()
    and g.ends_at <= now() + interval '24 hours'
    and coalesce(p.status, 'offen') = 'offen'
    and not exists (
      select 1 from public.reminders_sent r
      where r.giveaway_id = g.id and r.user_id = m.user_id
    )
    and exists (
      select 1 from public.push_subscriptions s where s.user_id = m.user_id
    )
  order by m.user_id, g.ends_at;
$$;

revoke execute on function public.create_group(text), public.join_group(text) from public, anon;
grant execute on function public.create_group(text), public.join_group(text) to authenticated;

revoke execute on function public.due_reminders() from public, anon, authenticated;
grant execute on function public.due_reminders() to service_role;
