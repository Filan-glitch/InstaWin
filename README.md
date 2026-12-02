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

## Deploy

**Was auf `main` landet, geht live.** Entwickelt wird auf eigenen Branches, gemergt per Pull Request.

```
Push/Merge auf main
 ├─ Cloudflare Pages baut das Frontend selbst (Git-Verbindung, Produktions-Branch main)
 └─ GitHub Actions „CI“: App- und Datenbank-Tests
        └─ Job „Deploy: Supabase“: Migrationen einspielen, danach Datenbank, Cloudflare und Website prüfen
```

Weil Cloudflare und GitHub Actions parallel laufen, kann das Frontend kurz vor den Migrationen live sein. Migrationen werden deshalb so geschrieben, dass zuerst nur erweitert wird (neue Spalten und Tabellen vor dem Code, der sie nutzt; Löschen erst in einem späteren Deploy).

### Verbindungstest

Der Workflow **Verbindungstest** (Actions → Verbindungstest → Run workflow) prüft alle Verbindungen und schreibt eine Tabelle in die Zusammenfassung des Laufs:

- GitHub: alle Secrets und Variablen gesetzt und plausibel
- Supabase: Access Token, Projektstatus, Region, DB-Passwort, Migrationen, Tabellen mit RLS, Realtime, Cron-Job
- Auth: E-Mail-Login, Code-Länge 6, Site URL, Redirect URLs, SMTP (Resend), Absender-Domain, Mail-Vorlagen mit `{{ .Token }}`, Mail-Limit
- Mail: Testmail über Supabase und Resend an `delivered@resend.dev` (der Testnutzer wird danach gelöscht)
- Cloudflare (nur mit API-Token): Git-Verbindung, Produktions-Branch, Build-Einstellungen, Variablen, letzter Deploy
- Website: Startseite, Unterseiten (SPA-Fallback), richtige Supabase-Adresse im ausgelieferten Code

Das Skript dahinter ist `scripts/verbindungen.mjs`. Es gibt keine Geheimnisse aus. Nur die Website lässt sich auch lokal prüfen:

```bash
PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 node scripts/verbindungen.mjs --nur-website http://localhost:4173
```

### Secrets und Variablen in GitHub

| Name                              | Art                | Inhalt                                                          |
| --------------------------------- | ------------------ | --------------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN`           | Secret             | Persönlicher Supabase-Token (`sbp_…`)                           |
| `SUPABASE_DB_PASSWORD`            | Secret             | Datenbank-Passwort des Projekts                                 |
| `SUPABASE_PROJECT_REF`            | Variable           | Projekt-ID (20 Kleinbuchstaben)                                 |
| `PUBLIC_SUPABASE_URL`             | Variable           | `https://<projekt-id>.supabase.co`                              |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Variable           | Publishable Key (`sb_publishable_…`)                            |
| `CLOUDFLARE_API_TOKEN`            | Secret, optional   | Token mit „Cloudflare Pages: Edit“, nur für den Verbindungstest |
| `CLOUDFLARE_ACCOUNT_ID`           | Variable, optional | Cloudflare-Konto-ID                                             |
| `CLOUDFLARE_PAGES_PROJECT`        | Variable, optional | Name des Pages-Projekts                                         |

### Einstellungen außerhalb des Repos

- **Supabase:** Region Frankfurt; Authentication → Emails → SMTP mit Resend (`smtp.resend.com`, Port 465, Benutzer `resend`, Absender auf einer in Resend verifizierten Domain); Vorlagen „Magic Link“ und „Confirm signup“ mit dem Inhalt von `supabase/templates/login-code.html`; Email OTP Length 6; Site URL und Redirect URL (`https://<projekt>.pages.dev/**`).
- **Cloudflare Pages:** mit dem Repo verbunden, Produktions-Branch `main`, Build-Befehl `pnpm build`, Ausgabeordner `build`, Variablen `NODE_VERSION=22`, `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- **Ab Phase 3 und 5:** `ANTHROPIC_API_KEY` als Edge-Function-Secret in Supabase, VAPID-Schlüssel und Vault-Secrets (`project_url`, `reminders_key`). Details im Bauplan.
