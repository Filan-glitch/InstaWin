# Gewinnspiel-Radar (InstaWin)

Eine PWA für den Freundeskreis: Instagram-Gewinnspiele per Link teilen, eine KI liest Enddatum, Region und Aufgaben aus, und alle sehen dieselbe Liste in Echtzeit.

- Konzept: [Gewinnspiel-Radar – Techstack & Architektur](https://claude.ai/artifact/1fdzezhwDb9Fd58GrPujGb)
- Bauplan: [docs/IMPLEMENTIERUNGSPLAN.md](docs/IMPLEMENTIERUNGSPLAN.md)

## Stand

| Phase               | Status                                                                  |
| ------------------- | ----------------------------------------------------------------------- |
| 0 Fundament         | fertig: SvelteKit 3, Tailwind 4, Vitest, ESLint, Prettier, CI           |
| 1 Daten & Anmeldung | fertig: Schema, RLS, RPCs, pgTAP-Tests, Login per Code, Gruppen, Profil |
| 2 Liste & Echtzeit  | offen                                                                   |
| 3 KI-Extraktion     | offen                                                                   |
| 4 Teilen & PWA      | offen                                                                   |
| 5 Erinnerungen      | offen (Cron-Job und `due_reminders()` stehen schon in der Datenbank)    |
| 6 Live gehen        | offen                                                                   |

## Techstack

SvelteKit 3 + Svelte 5 (reine Client-App, `adapter-static`), Tailwind CSS 4, Supabase (Postgres, Auth, Realtime, Edge Functions, pg_cron) in Frankfurt, Claude API (`claude-haiku-5-5`) für die Extraktion, Web Push mit VAPID. Details und Begründungen stehen im Bauplan.

## Lokal starten

Voraussetzungen: Node 22, pnpm 10, Docker.

```bash
pnpm install
```

```bash
cp .env.example .env
```

```bash
pnpm db:start
```

```bash
pnpm dev
```

`pnpm db:start` startet Supabase lokal, spielt alle Migrationen und `supabase/seed.sql` ein. Die App läuft dann unter http://localhost:5173.

**Anmelden:** Mit `alice@example.com` oder `bob@example.com` (Testdaten, Gruppe „Adventsrunde“, Code `ADVENT2026`) oder jeder anderen Adresse. Die Mail mit dem 6-stelligen Code landet lokal in Mailpit: http://127.0.0.1:54324.

## Skripte

| Befehl                 | Zweck                                                |
| ---------------------- | ---------------------------------------------------- |
| `pnpm dev`             | Entwicklungsserver                                   |
| `pnpm build`           | Statischer Build nach `build/`                       |
| `pnpm check`           | Typprüfung (svelte-check)                            |
| `pnpm lint`            | Prettier und ESLint                                  |
| `pnpm test`            | Unit-Tests (Vitest)                                  |
| `pnpm check:functions` | Deno-Typprüfung und Lint für `supabase/functions`    |
| `pnpm db:start`        | Supabase lokal starten                               |
| `pnpm db:reset`        | Datenbank neu aufsetzen (Migrationen und Testdaten)  |
| `pnpm db:test`         | RLS- und RPC-Tests (pgTAP)                           |
| `pnpm db:types`        | TypeScript-Typen aus dem lokalen Schema neu erzeugen |

## Projektstruktur

```
src/
  env.ts                 Öffentliche Umgebungsvariablen ($app/env/public)
  lib/                   Supabase-Client, Auth- und Gruppen-State, Filter-Logik
  routes/                Seiten: /, /login, /join/[code], /einstellungen
supabase/
  config.jsonc           Lokale Supabase-Konfiguration
  migrations/            Schema, RLS, RPCs, Realtime und Cron
  tests/                 pgTAP-Tests
  templates/             Login-Mail mit Code
  functions/_shared/     Code für App und Edge Functions (Instagram-Parser, Regionen)
docs/                    Implementierungsplan
```

Importe innerhalb der App laufen über Subpath-Imports mit Dateiendung, z. B. `#lib/supabase.ts` und `#shared/instagram.ts`. Die Endung ist nötig, damit dieselben Dateien auch in Deno (Edge Functions) laufen.

## Produktion einrichten (Phase 6)

Diese Schritte brauchen deine Konten und lassen sich nicht aus dem Repo heraus erledigen:

1. **Supabase-Projekt** in der Region Frankfurt (`eu-central-1`) anlegen. Dann verknüpfen und Migrationen einspielen:
   ```bash
   pnpm exec supabase link --project-ref <projekt-ref>
   ```
   ```bash
   pnpm exec supabase db push
   ```
2. **Mailversand:** Unter Authentication → Emails einen eigenen SMTP-Dienst eintragen (z. B. Brevo oder Resend). Der eingebaute Versand schickt nur an Team-Mitglieder des Projekts. Die Vorlagen „Magic Link“ und „Confirm signup“ mit dem Inhalt von `supabase/templates/login-code.html` füllen.
3. **Auth-URLs:** Site URL und Redirect URLs auf die Domain der App setzen.
4. **Cloudflare Pages:** Repo verbinden, Build-Befehl `pnpm build`, Ausgabeordner `build`, Variablen `PUBLIC_SUPABASE_URL` und `PUBLIC_SUPABASE_PUBLISHABLE_KEY` setzen.
5. Ab Phase 3 und 5: Claude-API-Key, VAPID-Schlüssel und Vault-Secrets (`project_url`, `reminders_key`) eintragen. Details im Bauplan.
