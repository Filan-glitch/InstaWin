# Gewinnspiel-Radar (InstaWin)

Eine PWA für den Freundeskreis: Instagram-Gewinnspiele per Teilen-Menü, Link oder Screenshot eintragen, eine KI liest Enddatum, Region und Aufgaben aus, und alle sehen dieselbe Liste in Echtzeit.

- Konzept: [Gewinnspiel-Radar – Techstack & Architektur](https://claude.ai/artifact/1fdzezhwDb9Fd58GrPujGb)
- Bauplan: [docs/IMPLEMENTIERUNGSPLAN.md](docs/IMPLEMENTIERUNGSPLAN.md)

## Stand

| Phase               | Status                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------- |
| 0 Fundament         | fertig: SvelteKit 3, Tailwind 4, Vitest, ESLint, Prettier, CI                                |
| 1 Daten & Anmeldung | fertig: Schema, RLS, RPCs, pgTAP-Tests, Login per Code, Gruppen, Profil                      |
| 2 Liste & Echtzeit  | fertig: Live-Liste, Filter, Status, Eintragen, Detail, Archiv                                |
| 3 KI-Extraktion     | fertig: Edge Function `extract`, Vorbefüllung aus Text, Screenshots und Teilnahmebedingungen |
| 4 Teilen & PWA      | fertig: installierbar, Teilen-Menü (Android mit Chrome), Einfügen, Offline-Liste             |
| 5 Erinnerungen      | offen (Cron-Job und `due_reminders()` stehen schon in der Datenbank)                         |
| 6 Live gehen        | offen                                                                                        |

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

**App und Teilen lokal:** Der Service Worker läuft nur im Build, nicht mit `pnpm dev`. Zum Ausprobieren `pnpm build` und `pnpm preview` (http://localhost:4173). Chrome zeigt dann „App installieren“, und unter DevTools → Application lassen sich Manifest, Service Worker, Cache und Offline-Modus prüfen. Teilen lässt sich ohne Handy nachstellen, indem man ein Formular mit `multipart/form-data` per POST an `/teilen` schickt (Felder `title`, `text`, `url`, Dateien `bilder`).

**KI lokal:** Die Edge Function `extract` braucht einen API-Key. Dafür `supabase/functions/.env` mit `ANTHROPIC_API_KEY=…` anlegen (steht in `.gitignore`) und `pnpm exec supabase functions serve` starten. Ohne Key meldet die App „KI noch nicht eingerichtet“, und man füllt von Hand aus. Die Tests (`pnpm check:functions`) brauchen keinen Key; sie ersetzen Claude durch einen Nachbau. Steht ein Link zu den Teilnahmebedingungen im Formular, lädt die Function die Seite selbst und gibt sie der KI mit; lokale Adressen sperrt sie, außer mit `TB_ERLAUBE_LOCALHOST=1` (nur für Tests auf dem eigenen Rechner).

## Skripte

| Befehl                 | Zweck                                                |
| ---------------------- | ---------------------------------------------------- |
| `pnpm dev`             | Entwicklungsserver                                   |
| `pnpm build`           | Statischer Build nach `build/`                       |
| `pnpm check`           | Typprüfung (svelte-check und Service Worker)         |
| `pnpm lint`            | Prettier und ESLint                                  |
| `pnpm test`            | Unit-Tests (Vitest)                                  |
| `pnpm check:functions` | Deno-Typprüfung, Lint und Tests der Edge Functions   |
| `pnpm db:start`        | Supabase lokal starten                               |
| `pnpm db:reset`        | Datenbank neu aufsetzen (Migrationen und Testdaten)  |
| `pnpm db:test`         | RLS- und RPC-Tests (pgTAP)                           |
| `pnpm db:types`        | TypeScript-Typen aus dem lokalen Schema neu erzeugen |

## Projektstruktur

```
src/
  env.ts                 Öffentliche Umgebungsvariablen ($app/env/public)
  lib/                   Supabase-Client, Auth- und Gruppen-State, Filter-Logik
  routes/                Seiten: /, /neu, /g/[id], /archiv, /login, /join/[code], /einstellungen,
                         /impressum, /datenschutz
  service-worker/        Offline-Cache und Teilen-Ziel (POST /teilen), eigene tsconfig
static/                  manifest.webmanifest, App-Icons (PNG aus den SVGs in static/icons)
cloudflare/worker.js     Antwort auf /teilen, falls der Service Worker im Browser fehlt
supabase/
  config.jsonc           Lokale Supabase-Konfiguration
  migrations/            Schema, RLS, RPCs, Realtime und Cron
  tests/                 pgTAP-Tests
  templates/             Login-Mail mit Code
  functions/extract/     Edge Function: Gewinnspiel mit Claude auslesen
  functions/_shared/     Code für App und Edge Functions (Instagram-Parser, Regionen, KI-Schema)
  functions/deno.json    Import-Map aller Edge Functions (mit deno.lock)
docs/                    Implementierungsplan
```

Importe innerhalb der App laufen über Subpath-Imports mit Dateiendung, z. B. `#lib/supabase.ts` und `#shared/instagram.ts`. Die Endung ist nötig, damit dieselben Dateien auch in Deno (Edge Functions) laufen.

## Deploy

**Was auf `main` landet, geht live.** Entwickelt wird auf eigenen Branches, gemergt per Pull Request.

```
Push/Merge auf main → GitHub Actions „CI“
 ├─ App: Lint, Typen, Unit-Tests, Build
 ├─ Datenbank: Migrationen und RLS-Tests auf frischem Postgres
 └─ Deploy (nur wenn beides grün ist)
      1. supabase db push           Migrationen in die Produktion
      2. supabase functions deploy  Edge Function `extract` (serverseitig gebündelt)
      3. pnpm build                 mit den Variablen aus GitHub
      4. wrangler deploy            Cloudflare Worker „instawin“ (statische Dateien, wrangler.jsonc)
      5. Verbindungstest            Datenbank, KI-Function, Cloudflare und Website prüfen
```

Das Frontend ist ein Cloudflare Worker, der den Ordner `build/` ausliefert und unbekannte Pfade wie `/login` mit `index.html` beantwortet (`not_found_handling: single-page-application`). Eigener Code (`cloudflare/worker.js`) läuft nur für `/teilen`: Normalerweise nimmt der Service Worker im Browser das Geteilte an; fehlt er, leitet der Worker zu `/neu` mit der Bitte, noch einmal zu teilen, statt eine leere Fehlerseite (405) zu zeigen. Cloudflare baut nicht selbst aus Git; das macht nur GitHub Actions, damit nichts ungetestet live geht und die Datenbank immer zuerst aktualisiert wird.

Migrationen werden trotzdem so geschrieben, dass zuerst nur erweitert wird (neue Spalten und Tabellen vor dem Code, der sie nutzt; Löschen erst in einem späteren Deploy). Geöffnete Apps laufen ja noch mit dem alten Code weiter.

**Rechte immer selbst vergeben:** Im Supabase-Projekt ist „Default privileges for new entities“ aus, neue Tabellen und Funktionen sind also für `authenticated` und `service_role` gesperrt. Jede Migration, die eine Tabelle oder Funktion anlegt, braucht deshalb ihre `grant`-Zeilen (Vorlage: `supabase/migrations/20261202000006_grants.sql`). Lokal ist es genauso eingestellt (`api.auto_expose_new_tables: false` in `config.jsonc`), die pgTAP-Tests fallen also schon in der CI auf, wenn ein GRANT fehlt.

### Verbindungstest

Der Workflow **Verbindungstest** (Actions → Verbindungstest → Run workflow) prüft alle Verbindungen und schreibt eine Tabelle in die Zusammenfassung des Laufs:

- GitHub: alle Secrets und Variablen gesetzt und plausibel
- Supabase: Access Token, Projektstatus, Region, DB-Passwort, Migrationen, Tabellen mit RLS, Realtime, Cron-Job, Rechte (GRANTs) für die App und die Functions
- Auth: E-Mail-Login, Code-Länge 6, SMTP (Resend), Absender, Mail-Vorlagen mit `{{ .Token }}`, Mail-Limit, Site URL und Redirect URL passend zur App
- Mail: Testmail über Supabase und Resend an `delivered@resend.dev` (der Testnutzer wird danach gelöscht)
- KI: Secret `ANTHROPIC_API_KEY` vorhanden (nur der Name, nie der Wert), Function `extract` veröffentlicht, JWT-Prüfung aus, CORS für die App-Adresse, Ablehnung ohne Anmeldung
- Cloudflare: API-Token, Workers-Rechte, Worker vorhanden, keine zusätzlichen Git-Builds
- Website: Startseite, Unterseiten (SPA-Fallback), richtige Supabase-Adresse im ausgelieferten Code, App-Manifest mit Teilen-Ziel und abrufbaren Icons, Service Worker, Weiterleitung von `POST /teilen`

Das Skript dahinter ist `scripts/verbindungen.mjs`. Es gibt keine Geheimnisse aus. Nur die Website lässt sich auch lokal prüfen:

```bash
PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 node scripts/verbindungen.mjs --nur-website http://localhost:4173
```

### Secrets und Variablen in GitHub

| Name                              | Art      | Inhalt                                                                   |
| --------------------------------- | -------- | ------------------------------------------------------------------------ |
| `SUPABASE_ACCESS_TOKEN`           | Secret   | Persönlicher Supabase-Token (`sbp_…`)                                    |
| `SUPABASE_DB_PASSWORD`            | Secret   | Datenbank-Passwort des Projekts                                          |
| `SUPABASE_PROJECT_REF`            | Variable | Projekt-ID (20 Kleinbuchstaben)                                          |
| `PUBLIC_SUPABASE_URL`             | Variable | `https://<projekt-id>.supabase.co`                                       |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Variable | Publishable Key (`sb_publishable_…`)                                     |
| `CLOUDFLARE_API_TOKEN`            | Secret   | Cloudflare-Token mit der Berechtigung „Account · Workers Scripts · Edit“ |
| `CLOUDFLARE_ACCOUNT_ID`           | Variable | Cloudflare-Konto-ID                                                      |
| `PUBLIC_IMPRESSUM_NAME`           | Variable | Vor- und Nachname für Impressum und Datenschutzerklärung                 |
| `PUBLIC_IMPRESSUM_STRASSE`        | Variable | Straße und Hausnummer (ladungsfähige Anschrift, kein Postfach)           |
| `PUBLIC_IMPRESSUM_ORT`            | Variable | Postleitzahl und Ort                                                     |
| `PUBLIC_IMPRESSUM_EMAIL`          | Variable | E-Mail für Kontakt und Datenschutzanfragen                               |
| `PUBLIC_IMPRESSUM_TELEFON`        | Variable | optional: Telefonnummer                                                  |

Ohne die Impressum-Variablen scheitert der Build (`src/env.ts`), damit nie eine App ohne Impressum live geht. Sie stehen bewusst nicht im Repo, weil es öffentlich ist.

### Rechtliches

- **Impressum** (`/impressum`) und **Datenschutzerklärung** (`/datenschutz`) sind ohne Anmeldung erreichbar und von jeder Seite aus verlinkt (Fußzeile, Login, KI-Hinweis beim Eintragen).
- **Konto löschen** (Art. 17 DSGVO): Unter „Profil“ löscht die RPC `delete_account()` das Konto mit allen persönlichen Daten. Gruppen, in denen sonst niemand ist, verschwinden mit; Einträge in gemeinsamen Gruppen bleiben ohne Bezug zur Person.
- **Aufbewahrung:** Der Cron-Job `extraction-log-aufraeumen` löscht das KI-Protokoll nach 30 Tagen.
- **Kein Cookie-Banner nötig:** Die App speichert im Browser nur, was sie zum Funktionieren braucht (§ 25 Abs. 2 Nr. 2 TDDDG), und bindet nichts von Dritten ein (keine Web-Fonts, kein Tracking). Das sollte so bleiben; sonst braucht es eine Einwilligung.
- **Auftragsverarbeitung:** Mit Cloudflare, Supabase, Resend und Anthropic muss je ein Auftragsverarbeitungsvertrag (DPA) bestehen. Meist ist er Teil der Vertragsbedingungen; bei Supabase fordert man ihn in den Organisationseinstellungen unter „Legal Documents“ an.
- **Ändert sich die Verarbeitung** (neue Dienste, Push-Erinnerungen in Phase 5), vorher `src/routes/datenschutz/+page.svelte` und `DATENSCHUTZ_STAND` in `src/lib/rechtliches.ts` anpassen.

### Einstellungen außerhalb des Repos

- **Supabase:** Region Frankfurt; Authentication → Emails → SMTP mit Resend (`smtp.resend.com`, Port 465, Benutzer `resend`, Absender auf einer in Resend verifizierten Domain); Vorlagen „Magic Link“ und „Confirm signup“ mit dem Inhalt von `supabase/templates/login-code.html`; Email OTP Length 6; Authentication → URL Configuration: Site URL = Adresse der App, Redirect URL = Adresse der App mit `/**`.
- **Cloudflare:** Worker `instawin` ohne Git-Verbindung (Settings → Build). Die Adresse ist `https://instawin.<konto-subdomain>.workers.dev`.
- **Supabase, Edge Functions → Secrets:** `ANTHROPIC_API_KEY` (Claude-API-Key, am besten mit Ausgabenlimit in der Claude Console). Optional `ALLOWED_ORIGINS` (kommagetrennt), falls die App unter einer anderen Adresse als `https://instawin.finn-dilan.workers.dev` läuft.
- **Ab Phase 5:** VAPID-Schlüssel und Vault-Secrets (`project_url`, `reminders_key`). Details im Bauplan.
