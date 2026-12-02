-- Realtime für die Liste und stündlicher Erinnerungs-Job.

alter publication supabase_realtime add table public.giveaways, public.participations;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Ruft die Edge Function send-reminders auf (kommt in Phase 5).
-- URL und Schlüssel liegen in Supabase Vault:
--   select vault.create_secret('https://<projekt>.supabase.co', 'project_url');
--   select vault.create_secret('<secret key>', 'reminders_key');
-- Fehlen die Secrets, macht der Job nichts.
create function public.invoke_send_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _url text;
  _key text;
begin
  select decrypted_secret into _url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into _key from vault.decrypted_secrets where name = 'reminders_key';

  if _url is null or _key is null then
    raise notice 'send-reminders übersprungen: Vault-Secrets project_url/reminders_key fehlen';
    return;
  end if;

  perform net.http_post(
    url := _url || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function public.invoke_send_reminders() from public, anon, authenticated;

select cron.schedule('send-reminders', '0 * * * *', $$select public.invoke_send_reminders();$$);
