# Implementierungsplan: Gewinnspiel-Radar (InstaWin)

## Kontext

Grundlage ist das Konzept „Gewinnspiel-Radar – Techstack & Architektur“ (Claude-Doc). Es beschreibt eine PWA für einen Freundeskreis: Instagram-Gewinnspiele per Link teilen, eine KI liest Enddatum, Region und Aufgaben aus, und alle sehen dieselbe Liste in Echtzeit. Das Repo `Filan-glitch/InstaWin` war zu Beginn leer.

Ziel dieses Plans: aus dem Konzept einen umsetzbaren Bauplan machen, mit Repo-Struktur, Datenbankschema, Schnittstellen, Phasen und Tests. Wir gehen **direkt zum MVP** (kein Claude-Artifact-Prototyp). Zieltermin MVP: **Mo 7.12.2026**, Saisonende 24.12.

**Stand 3.12.2026:** Phase 0 bis 4 sind umgesetzt und getestet, Phase 0–3 laufen in Produktion (siehe Abschnitt 6). Weiter geht es mit Phase 5.

---

## 1. Änderungen gegenüber dem Konzept

| #   | Konzept                            | Plan                                                                                                     | Grund                                                                                                                                                                                             |
| --- | ---------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Login per Magic Link               | E-Mail mit **6-stelligem Code** (Link bleibt drin)                                                       | Eine iPhone-PWA auf dem Home-Bildschirm hat eigenen Speicher; ein Klick auf den Link meldet nur Safari an, nicht die App. Den Code tippt man direkt in der App ein.                               |
| 2   | Supabase-Mails                     | **Eigener SMTP-Dienst** (Brevo oder Resend, Gratis-Tarif)                                                | Der eingebaute Mailversand von Supabase schickt laut Doku nur an Team-Mitglieder des Projekts und ist stark gedrosselt. Vor Phase 1 prüfen.                                                       |
| 3   | `land`, `geburtsjahr` in `members` | Eigene Tabelle `profiles`                                                                                | Wer in zwei Gruppen ist, gibt sie nur einmal an.                                                                                                                                                  |
| 4   | Archiv „wandert automatisch“       | Archiv = Abfrage `ends_at < now()`                                                                       | Ohne Job, ohne verschobene Daten.                                                                                                                                                                 |
| 5   | nur `ends_at_unsicher`             | Zusätzlich `unsichere_felder[]`                                                                          | Das Formular soll jedes unsichere Feld gelb markieren können, nicht nur das Enddatum.                                                                                                             |
| 6   | –                                  | Tabellen `reminders_sent`, `extraction_log`                                                              | Doppelte Push-Nachrichten verhindern; 50-pro-Tag-Limit und Kosten zählen.                                                                                                                         |
| 7   | iOS-Kurzbefehl öffnet `/neu`       | **Kein Kurzbefehl.** Auf dem iPhone Screenshots wählen und den Link per „Einfügen“ holen (Clipboard API) | Ein Kurzbefehl öffnet Safari, nicht die Home-Bildschirm-App, und die hat einen eigenen Speicher (zweite Anmeldung). Instagram lässt außerdem keinen Text kopieren; Screenshots sind der Hauptweg. |
| 8   | `share_target` per GET mit Text    | **POST mit Dateien** an `/teilen`, angenommen vom Service Worker                                         | Nur so lassen sich auf Android auch Screenshots aus der Galerie teilen. Fehlt der Service Worker, leitet ein kleiner Cloudflare-Worker zu `/neu` weiter.                                          |

---

## 2. Architektur

```mermaid
flowchart LR
  IG[Instagram-App] -- Teilen / Link kopieren --> PWA
  subgraph Geräte
    PWA[SvelteKit-PWA<br/>Service Worker]
  end
  subgraph Supabase Frankfurt
    DB[(Postgres + RLS)]
    AUTH[Auth: E-Mail-Code]
    RT[Realtime]
    EX[Edge Function extract]
    REM[Edge Function send-reminders]
    CRON[pg_cron stündlich]
  end
  PWA -- supabase-js --> DB
  PWA -- Login --> AUTH
  RT -- WebSocket: neue Einträge --> PWA
  DB --> RT
  PWA -- Link, Text, Screenshots --> EX
  EX -- messages.parse --> CL[Claude API<br/>claude-haiku-5-5]
  CRON -- pg_net --> REM
  REM -- Web Push VAPID --> PS[Apple/Google Push] --> PWA
```

**Grundregeln**

- Das Frontend ist eine reine Client-App (SPA, `ssr = false`), statisch auf Cloudflare Pages. Alle Daten laufen über Supabase.
- Schreibzugriffe aus dem Client gehen direkt auf Postgres; Row Level Security (RLS) ist die einzige Rechteprüfung.
- Geheimnisse (Claude-Key, privater VAPID-Schlüssel) liegen nur in Edge-Function-Secrets.
- Instagram wird nie vom Server abgerufen: Die KI sieht nur Text und Screenshots, die ein Mensch liefert.
- Geteilter Code (Zod-Schema, Instagram-Parser, Regionen) liegt in `supabase/functions/_shared/` und wird von SvelteKit über den Subpath-Import `#shared/*` (Feld `imports` in `package.json`) eingebunden. Importe tragen immer die Endung `.ts`, und ein Import-Map-Eintrag `"zod": "npm:zod"` in `supabase/functions/deno.json` sorgt dafür, dass dieselben Dateien in Deno und Vite laufen.

### Ablauf „Gewinnspiel eintragen“

1. `/neu` mit Link aus dem Teilen-Menü (Android, auch mit Screenshots), per „Einfügen“ oder aus `?url=…`. Screenshots kommen aus dem Teilen-Menü oder aus der Bildauswahl. Der Client liest den Shortcode aus der URL und prüft per Abfrage, ob er in der Gruppe schon existiert. Wenn ja, erscheint der vorhandene Eintrag, und die KI wird nicht aufgerufen.
2. Direkt unter dem Post-Link steht das freiwillige Feld für den Link zu den Teilnahmebedingungen. Darunter fügt der Nutzer optional Beschreibungstext ein und wählt bis zu 3 Screenshots. Der Client verkleinert sie auf maximal 1568 px Kantenlänge (JPEG, Qualität 0,8).
3. `POST /functions/v1/extract` mit `{url, teilnahmebedingungen_url, text, bilder[]}` und dem JWT des Nutzers.
4. Die Function prüft das JWT und das Tageslimit (50 Einträge in `extraction_log` heute, Europe/Berlin). Steht ein Link zu den Teilnahmebedingungen im Feld, lädt sie die Seite (HTML als Text, PDF als Dokument). Dann ruft sie Claude auf (Details in Abschnitt 5), protokolliert die Token und gibt JSON zurück. Findet die KI im Post selbst einen Link zu den Teilnahmebedingungen, lädt die Function ihn und fragt Claude ein zweites Mal mit Post und Bedingungen. Screenshots und Teilnahmebedingungen werden nirgends gespeichert.
5. Das Formular ist vorausgefüllt. Felder aus `unsichere_felder` oder mit `null` sind gelb markiert, `warnungen` erscheinen als roter Hinweis. Erst „Speichern“ legt den Eintrag in `giveaways` an. Bei einem Unique-Konflikt (23505) erscheint „Schon eingetragen“.
6. Realtime verteilt den neuen Eintrag an alle offenen Geräte der Gruppe.

---

## 3. Techstack

| Schicht          | Wahl                                                                                                                 | Hinweis                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Sprache          | TypeScript (strict) überall                                                                                          | Frontend in Node 22, Edge Functions in Deno 2                                                                           |
| Frontend         | SvelteKit 3 + Svelte 5 (Runes), Vite 8, `@sveltejs/adapter-static` mit SPA-Fallback                                  | `ssr = false` im Root-Layout; Konfiguration in `vite.config.ts`, Umgebungsvariablen in `src/env.ts` (`$app/env/public`) |
| Styling          | Tailwind CSS 4                                                                                                       |                                                                                                                         |
| PWA              | Eigener `src/service-worker.ts` (SvelteKit-intern) + `static/manifest.webmanifest`                                   | Cache für App-Shell und letzte Liste; Handler für `push` und `notificationclick`; `share_target`                        |
| Paketmanager     | pnpm                                                                                                                 |                                                                                                                         |
| Backend          | Supabase (Region Frankfurt): Postgres, Auth, Realtime, Edge Functions, pg_cron, pg_net, Vault                        | Supabase CLI für lokale Entwicklung und Migrationen                                                                     |
| DB-Client        | `@supabase/supabase-js` v2, Typen per `supabase gen types typescript`                                                | `src/lib/database.types.ts`                                                                                             |
| KI               | `npm:@anthropic-ai/sdk` in der Edge Function, `client.messages.parse` + `zodOutputFormat`, Modell `claude-haiku-5-5` | Effort `low`, `max_tokens` 4000                                                                                         |
| Validierung      | Zod 4                                                                                                                | ein Schema für KI-Ausgabe und Formular                                                                                  |
| Push             | Web Push mit VAPID; in Deno `jsr:@negrel/webpush` (WebCrypto)                                                        | Zu Beginn von Phase 5 kurz testen; Ersatz ist `npm:web-push`                                                            |
| Mail             | Eigener SMTP-Dienst in Supabase Auth (Brevo oder Resend)                                                             | Mail-Vorlage enthält `{{ .Token }}`                                                                                     |
| Hosting Frontend | Cloudflare Pages, Deploy per Git-Push                                                                                |                                                                                                                         |
| Tests            | Vitest (Logik), `deno test` (Functions), pgTAP via `supabase test db` (RLS), Playwright (E2E)                        |                                                                                                                         |
| CI               | GitHub Actions                                                                                                       | Lint, Typecheck, Unit-Tests, Build, Deno-Check; RLS-Tests mit `supabase start` (Docker auf dem Runner)                  |

---

## 4. Repo-Struktur

```
InstaWin/
├─ docs/IMPLEMENTIERUNGSPLAN.md
├─ src/
│  ├─ app.html, env.ts, service-worker.ts
│  ├─ lib/
│  │  ├─ supabase.ts            Client-Singleton
│  │  ├─ database.types.ts      generiert
│  │  ├─ auth.svelte.ts         Session-State
│  │  ├─ giveaways.svelte.ts    erste Abfrage + Realtime-Abo
│  │  ├─ eligibility.ts         Filter „für mich teilnahmeberechtigt“
│  │  ├─ image.ts               Screenshots verkleinern, Base64
│  │  ├─ push.ts                Push abonnieren und abbestellen
│  │  └─ components/            GiveawayCard, StatusToggle, FilterBar, ExtractForm, InstallHint
│  └─ routes/
│     ├─ +layout.ts / +layout.svelte   ssr=false, Login-Weiche
│     ├─ +page.svelte                  Liste („endet bald“)
│     ├─ login/                        E-Mail → Code
│     ├─ join/[code]/                  Gruppe beitreten
│     ├─ neu/                          Eintragen (?url=, ?text=)
│     ├─ g/[id]/                       Detail und Bearbeiten
│     ├─ archiv/
│     └─ einstellungen/                Profil, Push, Gruppe, Installieren und Teilen
├─ static/  manifest.webmanifest, icons/
├─ supabase/
│  ├─ config.jsonc, seed.sql, templates/login-code.html
│  ├─ migrations/   <zeitstempel>_schema.sql, _rls.sql, _rpc.sql, _realtime_cron.sql
│  ├─ tests/        rls.test.sql (pgTAP)
│  └─ functions/
│     ├─ deno.json                Import-Map
│     ├─ _shared/                 extraction-schema.ts, instagram.ts, regions.ts, cors.ts
│     ├─ extract/index.ts
│     └─ send-reminders/index.ts
├─ tests/e2e/                     Playwright
├─ .github/workflows/ci.yml
├─ .env.example
└─ package.json (Subpath-Imports #lib, #shared), vite.config.ts, tsconfig.json, eslint.config.js
```

---

## 5. Datenmodell, RLS und Schnittstellen

### Tabellen (`*_schema.sql`)

| Tabelle              | Felder                                                                                                                                                                                                                                                                               | Hinweise                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`           | `user_id` PK → auth.users, `display_name`, `land` (DE/AT/CH/…), `geburtsjahr`                                                                                                                                                                                                        | Wird per Trigger bei Registrierung angelegt                                                                                                                          |
| `groups`             | `id`, `name`, `invite_code` unique (10 Zeichen, zufällig), `created_by`, `created_at`                                                                                                                                                                                                |                                                                                                                                                                      |
| `members`            | `group_id`, `user_id` → profiles, `role` (owner/member), `joined_at`; PK (group_id, user_id)                                                                                                                                                                                         |                                                                                                                                                                      |
| `giveaways`          | `id`, `group_id`, `url`, `shortcode` (null bei Stories), `veranstalter`, `gewinn`, `ends_at` timestamptz, `ends_at_unsicher`, `regionen` text[], `min_alter`, `aufgaben` text[], `teilnahmebedingungen_url`, `warnungen` text[], `rohtext`, `created_by`, `created_at`, `updated_at` | Partieller Unique-Index (group_id, shortcode) where shortcode not null; Index (group_id, ends_at); Check-Constraints für erlaubte Werte in `regionen` und `aufgaben` |
| `participations`     | `giveaway_id`, `user_id`, `status` enum (offen/teilgenommen/ignoriert), `updated_at`; PK (giveaway_id, user_id)                                                                                                                                                                      | Keine Zeile bedeutet „offen“                                                                                                                                         |
| `push_subscriptions` | `id`, `user_id`, `endpoint` unique, `p256dh`, `auth`, `user_agent`, `created_at`                                                                                                                                                                                                     |                                                                                                                                                                      |
| `reminders_sent`     | `giveaway_id`, `user_id`, `sent_at`; PK                                                                                                                                                                                                                                              | Nur Service-Rolle                                                                                                                                                    |
| `extraction_log`     | `id`, `user_id`, `created_at`, `input_tokens`, `output_tokens`, `model`, `ok`                                                                                                                                                                                                        | Nur Service-Rolle                                                                                                                                                    |

### RLS (`*_rls.sql`)

- Hilfsfunktion `is_member(group_id)`: `security definer`, `stable`, prüft `members` gegen `auth.uid()`.
- `groups`, `members`, `giveaways`: lesen nur bei `is_member`. `giveaways` einfügen und ändern nur bei `is_member` und `created_by = auth.uid()` beim Einfügen; löschen nur durch `created_by`.
- `participations`: lesen bei Mitgliedschaft in der Gruppe des Gewinnspiels; schreiben nur die eigene `user_id`.
- `profiles`: eigenes lesen und ändern; fremde nur lesen, wenn man eine gemeinsame Gruppe hat.
- `push_subscriptions`: nur eigene Zeilen.
- `reminders_sent`, `extraction_log`: keine Policies, also kein Client-Zugriff.
- **Rechte (`*_grants.sql`):** Das Projekt vergibt keine Standardrechte auf neue Tabellen und Funktionen. `authenticated` bekommt `select/insert/update/delete` auf die App-Tabellen und `execute` auf die Hilfsfunktionen der Policies, `service_role` alles; `truncate` ist für Clients gesperrt, weil es RLS umgeht. Neue Tabellen und Funktionen brauchen ihre GRANTs in derselben Migration.

### RPCs (`*_rpc.sql`, alle `security definer`)

- `create_group(name) → groups`: legt Gruppe und Owner-Mitgliedschaft in einem Schritt an.
- `join_group(invite_code) → groups`: tritt bei; mehrfaches Beitreten ist folgenlos.
- `due_reminders() → (user_id, giveaway_id, gewinn, veranstalter, ends_at)`: Gewinnspiele, die in den nächsten 24 h enden, je Mitglied ohne Status teilgenommen/ignoriert und ohne Eintrag in `reminders_sent`. Nur die Service-Rolle darf sie ausführen.

### Realtime und Cron (`*_realtime_cron.sql`)

- `alter publication supabase_realtime add table giveaways, participations;`
- Der Client abonniert `giveaways` mit Filter `group_id=eq.<id>` und die eigenen `participations` mit `user_id=eq.<me>`, damit der Status auch zwischen eigenen Geräten synchron bleibt.
- Löschungen lassen sich in Realtime nicht filtern. Deshalb gibt es ein zweites, ungefiltertes Abo nur für `DELETE` auf `giveaways`; es liefert nur die ID, und RLS sorgt dafür, dass nur Löschungen aus eigenen Gruppen ankommen.
- Nach einem Verbindungsabbruch und nach mehr als 60 s im Hintergrund lädt der Client die Liste neu, weil iOS Verbindungen im Hintergrund kappt und Realtime verpasste Ereignisse nicht nachliefert.
- pg_cron `0 * * * *` ruft per `net.http_post` die Function `send-reminders` auf. URL und Service-Key liegen in Supabase Vault.

### Edge Function `extract`

- Eingabe: `{ url?: string (fehlt, wenn nur Screenshots geteilt wurden), teilnahmebedingungen_url?: string (http(s), max. 500 Zeichen), text?: string (max. 5.000 Zeichen), bilder?: { media_type, data }[] (max. 3, JPEG/PNG/WebP, je max. 1,5 MB, Base64) }`. Mindestens Text, ein Screenshot oder ein Link zu den Teilnahmebedingungen muss da sein. CORS nur für die App-Domain (`ALLOWED_ORIGINS` überschreibt die Liste). Anmeldung prüft die Function selbst (`auth.getUser`), deployt wird mit `--no-verify-jwt`.
- Schema in `_shared/extraction-schema.ts` (Zod): `ist_gewinnspiel`, `veranstalter`, `gewinn`, `ende` (deutsche Ortszeit `YYYY-MM-DDTHH:MM` oder null), `ende_unsicher`, `regionen` (DE/AT/CH/EU/weltweit/US; nichts genannt = leere Liste), `min_alter` (Zahl oder null), `aufgaben` (enum laut Konzept), `teilnahmebedingungen_url` (oder null), `warnungen[]`, `unsichere_felder[]`. Das Schema für Claude ist bewusst locker; `normalisiere()` prüft danach streng (echtes Datum, nur http(s)-Links, Alter 0–99, Längen wie in der Datenbank) und markiert verworfene Felder als unsicher.
- Aufruf (`extract/handler.ts`, SDK `@anthropic-ai/sdk` 1.14.0 fest in `functions/deno.json`):
  ```ts
  const res = await client.messages.parse({
  	model: 'claude-haiku-5-5',
  	max_tokens: 8000, // Puffer für adaptives Denken, das mitzählt
  	output_config: { effort: 'low', format: zodOutputFormat(GiveawayExtraction) },
  	system: SYSTEM_PROMPT, // Kern-Prompt aus dem Konzept + Regeln für Regionen, Aufgaben, Fake-Merkmale
  	messages: [
  		{
  			role: 'user',
  			content: [
  				...imageBlocks,
  				...pdfBlock, // Teilnahmebedingungen als PDF (document), falls die Seite ein PDF ist
  				{ type: 'text', text: nutzerText({ jetzt, url, text, bilder, tb }) } // Datum, <post>…</post>, <teilnahmebedingungen>…</teilnahmebedingungen>
  			]
  		}
  	]
  });
  ```
- Fehler: `stop_reason === "refusal"` oder `"max_tokens"`, `parsed_output === null` oder eine Antwort, die nicht zum Schema passt, liefert 422 mit „Bitte von Hand ausfüllen“. Haiku 5.5 hat bei Ablehnungen keinen serverseitigen Ersatz. Bei 429 oder 5xx wiederholt das SDK selbst (2×, Timeout 60 s); bleibt es dabei, kommt 503 „KI gerade nicht erreichbar“. Ohne API-Key 503 „noch nicht eingerichtet“. Jeder Aufruf landet in `extraction_log` (Tokens, ok ja/nein).
- Teilnahmebedingungen (`extract/teilnahmebedingungen.ts`): Die Function lädt die Seite selbst, nicht über Claudes Web-Fetch-Tool. So wird sie immer gelesen, lässt sich mit nachgebautem `fetch` testen, und die App erfährt, ob es geklappt hat.
  - Schutz vor Anfragen ins interne Netz: nur http(s) ohne eigenen Port und ohne Zugangsdaten; keine IP-Adressen, kein `localhost`, keine einteiligen oder internen Namen (`.local`, `.internal` …); Namen, die auf private Adressen auflösen, werden abgelehnt. Weiterleitungen (höchstens 3) folgt die Function von Hand und prüft jedes Ziel neu. `TB_ERLAUBE_LOCALHOST=1` lockert das nur für den lokalen Test.
  - Grenzen: 8 s, 4 MB, Text höchstens 40.000 Zeichen; unter 200 Zeichen gilt die Seite als unlesbar (meist eine reine JavaScript-Seite). Google-Docs- und Drive-Links werden auf ihre Export-Adresse umgeschrieben.
  - HTML wird zu Text (Skripte, Styles und Tags raus, Entities und Zeichensatz beachtet), PDFs gehen als `document`-Block an Claude.
  - Antwort der Function: `{ daten, teilnahmebedingungen: { gelesen, gefunden, grund? } | null }`. Lässt sich die Seite nicht laden, wertet die KI nur den Post aus, und die App nennt den Grund. Ohne Post-Inhalt gibt es dann 422 `tb_nicht_lesbar`.
  - Der Prompt sagt: Teilnahmebedingungen sind Material, meist genauer als der Post und gehen bei Widersprüchen vor (Feld unsicher, kurze Warnung).
  - Ins Log kommt nur der Grund, nie Link oder Inhalt, weil der Verbindungstest Function-Fehler in öffentliche CI-Logs schreibt.
- Kostenschutz: 50 Aufrufe pro Person und Tag (deutsche Zeit, zählt `extractions_today()`, nur für den Service-Key aufrufbar), dazu ein Ausgabenlimit in der Claude Console. Das Limit greift vor dem Claude-Aufruf.

### Edge Function `send-reminders`

- Wird nur mit Service-Key aufgerufen. Ablauf: `due_reminders()` lesen, nach Nutzer gruppieren, an jede `push_subscription` senden (Titel „Endet in X h“, Text Gewinn und Veranstalter, Daten-URL `/g/<id>`). Abos mit 404 oder 410 werden gelöscht. Danach `reminders_sent` schreiben.

### Instagram-Parser (`_shared/instagram.ts`)

- Erkennt `instagram.com` und `instagr.am` mit `/p/`, `/reel/`, `/reels/`, `/tv/` und liest den Shortcode. Tracking-Parameter wie `igsh` werden entfernt. Bei `/stories/…` ist der Shortcode `null`.
- Sucht die URL in `url`, `text` und `title`. Android-Instagram teilt den Link oft im Feld `text`.

### Filter „für mich teilnahmeberechtigt“ (`src/lib/eligibility.ts`)

- Region passt, wenn `regionen` leer ist oder `weltweit` oder `unbekannt` enthält, wenn das eigene Land enthalten ist, oder wenn `EU` enthalten ist und das Land in der EU liegt.
- Alter passt, wenn `min_alter` null ist oder `aktuelles Jahr − geburtsjahr ≥ min_alter`. Ohne Profilangaben gilt alles als passend.

---

## 6. Phasen

| Phase                   | Inhalt                                                                                                                                                                                                   | Ergebnis                                                                                  | Zeit      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------- |
| **0 Fundament**         | SvelteKit-Gerüst (Svelte 5, TS strict, Tailwind 4, adapter-static, ESLint, Prettier, Vitest), `supabase init`, `deno.json` mit Import-Map, Subpath-Import `#shared`, `.env.example`, CI-Workflow, README | `pnpm build`, `pnpm check` und `pnpm test` laufen grün                                    | 0,5 Abend |
| **1 Daten & Anmeldung** | Migrationen 0001–0004, Seed, pgTAP-Tests für RLS, Login mit E-Mail-Code, Profil-Trigger, Gruppe anlegen, Beitreten per `/join/[code]` oder Code-Eingabe, Profilseite (Land, Geburtsjahr)                 | Zwei Testnutzer sehen nur die Daten ihrer eigenen Gruppe                                  | 1 Abend   |
| **2 Liste & Echtzeit**  | Liste nach „endet bald“, Archiv, Filter, Status-Schalter pro Person, Detailseite mit Bearbeiten und Löschen, Realtime-Store, Countdown-Anzeige in Europe/Berlin                                          | Ein Eintrag von Gerät A erscheint ohne Neuladen auf Gerät B                               | 1 Abend   |
| **3 KI-Extraktion**     | `_shared`-Schema und Parser, Function `extract`, `/neu` mit Dublettenprüfung, Screenshot-Verkleinerung, vorausgefülltes Formular mit gelben Feldern und Warnungen, Tageslimit                            | Link plus Screenshot ergibt ein korrekt vorausgefülltes Formular                          | 1 Abend   |
| **4 Teilen & PWA**      | Manifest mit `share_target` (POST `/teilen` mit Screenshots), Service Worker mit Offline-Liste, Installationshinweise, „Einfügen“-Knopf, KI auch ohne Link                                               | Auf Android über das Teilen-Menü eintragbar, auf dem iPhone per Screenshot und „Einfügen“ | 0,5 Abend |
| **5 Erinnerungen**      | VAPID-Schlüssel, Push-Abo in den Einstellungen (Klick nötig für iOS), Push-Handler im Service Worker, Function `send-reminders`, pg_cron-Job                                                             | Test-Gewinnspiel mit Ende in 23 h löst eine Push-Nachricht aus                            | 1 Abend   |
| **6 Live gehen**        | Supabase-Projekt Frankfurt, Secrets, SMTP, Cloudflare Pages, Claude-Ausgabenlimit, Smoke-Test auf echtem iPhone und Android, Freunde einladen                                                            | Gruppe nutzt die App                                                                      | 0,5 Abend |

**Ausblick (nicht Teil des MVP):** 2027 Watchlist über Business Discovery (Tabellen `watchlist`, `suggestions`, Eingang mit Vorschlägen), Gewinn-Statistik. Bei öffentlichem Start: Melden und Moderation, Impressum und Datenschutzerklärung, Meta App Review, optional Capacitor-Hülle.

### Stand der Umsetzung (3.12.2026)

- **Phase 0 fertig:** Gerüst mit dem offiziellen `sv`-CLI (SvelteKit 3.4, Svelte 5.60, Vite 8, Tailwind 4.3, Vitest 5, ESLint 10, Prettier 3), Supabase CLI 3.5 und Deno 2.9 als Dev-Abhängigkeiten, CI-Workflow mit zwei Jobs (App, Datenbank), README.
- **Phase 1 fertig:** 4 Migrationen, Testdaten, 24 pgTAP-Tests, Login per Code, Gruppe gründen, Beitreten per Link oder Code, Profil, Mitgliederliste, Gruppe verlassen. Typen sind aus dem lokalen Schema generiert (`pnpm db:types`).
- **Abweichung:** `members.user_id` verweist auf `profiles` statt direkt auf `auth.users`, damit die App Mitglieder samt Namen in einer Abfrage lädt.
- **Vorgezogen:** `due_reminders()`, `reminders_sent` und der stündliche Cron-Job stehen schon in der Datenbank. Der Job tut nichts, bis in Phase 5 die Edge Function und die Vault-Secrets da sind.
- **Deploy fertig:** Push auf `main` → Tests → `supabase db push` → `pnpm build` → `wrangler deploy` → Verbindungstest. Abweichung vom Konzept: Cloudflare **Worker mit statischen Assets** statt Pages-Projekt (`wrangler.jsonc`, SPA-Fallback). Der Verbindungstest (`scripts/verbindungen.mjs`) prüft Supabase, Auth-Einstellungen, Mailversand über Resend, Cloudflare und die ausgelieferte Website. Phase 0–1 laufen unter `https://instawin.finn-dilan.workers.dev`.
- **Phase 2 fertig:** Stores für Gewinnspiele mit Realtime (`giveaways.svelte.ts`), Profil und eine gemeinsame Uhr; Liste „endet bald zuerst“ mit Status-Filter und „Nur, wo ich mitmachen darf“ (Filter bleibt pro Gerät gespeichert); Status-Schalter mit sofortiger Anzeige und Rücksprung bei Fehler; `/neu` mit Vorbefüllung aus `?url=`/`?text=` und Dublettenhinweis; `/g/[id]` mit Details, „Wer hat mitgemacht?“, Bearbeiten für alle, Löschen nur für den Ersteller; `/archiv` in 30er-Seiten; untere Navigation. Zeiten werden immer in deutscher Zeit eingegeben und angezeigt, unabhängig von der Zeitzone des Geräts.
- **Tests Phase 2:** 43 Unit-Tests (u. a. Zeitumrechnung über die Zeitumstellung, Countdown-Texte, Sortierung und Filter, Formularprüfung), 36 pgTAP-Tests (neu: Upsert des eigenen Status, fremder Status unveränderbar, Gruppe beim Bearbeiten fest, gleicher Post in zwei Gruppen erlaubt, Löschen mit Kaskade, Realtime-Publication).

- **Phase 3 fertig:** Edge Function `extract` (Claude Haiku 5.5 mit Structured Outputs, Prompt in `extract/prompt.ts`), Migration `extractions_today()` für das Tageslimit, `/neu` mit Post-Text (aus dem Teilen-Menü vorbefüllt), bis zu 3 Screenshots (im Browser auf max. 1568 px und 1,5 MB verkleinert, werden nicht gespeichert), Knopf „Mit KI ausfüllen“, gelb markierten Feldern zum Prüfen (Markierung verschwindet beim Bearbeiten), Warnungen und Hinweis, wenn es kein Gewinnspiel ist. Der Post-Text wird als `rohtext` gespeichert. Deploy: `supabase functions deploy extract --use-api` im Deploy-Job; der Verbindungstest prüft Secret, Function, CORS und die Ablehnung ohne Anmeldung.
- **Nachtrag nach dem ersten Deploy von Phase 2/3:** In der Produktion kam nach dem Login „Dafür fehlt dir die Berechtigung“. Ursache: Das Supabase-Projekt hat „Default privileges for new entities“ aus, lokal war es an; die Migrationen hatten sich auf die Standardrechte verlassen. Behoben mit Migration `20261202000006_grants.sql`, lokal jetzt gleich eingestellt (`auto_expose_new_tables: false`), neue pgTAP-Tests für die Rechte, und der Verbindungstest prüft die GRANTs in der Produktion.
- **Nachtrag nach dem ersten Handy-Test:**
  - Die KI lieferte „konnte den Post nicht auslesen“. Laut Function-Log lehnte Claude die Anfrage mit 400 `invalid_request_error` ab. Vermutete Ursache: kein Guthaben im Claude-Konto.
  - Die Function loggt jetzt die Fehlermeldung von Anthropic (ohne Inhalte) und meldet Konto-Probleme (Key, Guthaben, Ausgabenlimit) als eigenen Fall `ki_konto` mit klarer Meldung.
  - Der Verbindungstest zeigt die letzten KI-Aufrufe und die Fehlerzeilen der Function (`supabase logs`).
  - Formular: Pflichtfelder sind mit * markiert. Beim Speichern mit Fehlern springt die Seite zum ersten fehlerhaften Feld, und neben dem Knopf steht, was fehlt.
- **Abweichungen Phase 3:** Ende als deutsche Ortszeit statt ISO-Zeitstempel (passt direkt ins Formular, Umrechnung wie bei der Handeingabe); `max_tokens` 8000 statt 4000; Region „unbekannt“ gibt es für die KI nicht (nichts genannt = leer); Tageslimit als SQL-Funktion statt Zählung im Code.
- **Tests Phase 3:** 51 Unit-Tests (neu: `normalisiere()`, Formular aus KI-Ergebnis), 9 Deno-Tests der Function mit nachgebautem Claude (CORS, Anmeldung, Eingabeprüfung, Tageslimit vor dem Aufruf, Anfrage-Parameter, Ablehnung, Schemafehler, Überlastung), 41 pgTAP-Tests (neu: Tagesgrenze um Mitternacht deutscher Zeit, Rechte auf `extractions_today()` und `extraction_log`). Dazu ein Ende-zu-Ende-Test im Browser mit der echten Function und einem Claude-Nachbau.
- **Phase 4 fertig:**
  - Installierbar: `static/manifest.webmanifest` (Name, Icons inkl. maskable, Kurzbefehl „Eintragen“), Apple-Touch-Icon und Meta-Tags in `app.html`.
  - Service Worker (`src/service-worker/`): App-Dateien aus dem Cache dieser Version, Seiten aus dem Netz (nach 4 s oder ohne Netz aus dem Cache), Supabase nie aus dem Cache. Eine neue Version übernimmt sofort; offene Apps laden beim nächsten Seitenwechsel ganz neu (`updated` in `+layout.svelte`).
  - Teilen (Android): `share_target` POST mit `title`, `text`, `url` und Dateien `bilder` an `/teilen`. Der Service Worker legt alles kurz im Cache `radar-geteilt` ab und leitet zu `/neu?geteilt=<id>`; die Seite übernimmt Link, Text und bis zu 3 Screenshots und räumt den Cache auf. `cloudflare/worker.js` fängt `/teilen` ab, wenn der Service Worker fehlt.
  - „Einfügen“ neben dem Link-Feld liest die Zwischenablage, nimmt nur Instagram-Links und bereinigt sie.
  - KI ohne Link: `url` ist in der Function optional („Link zum Post: nicht angegeben.“). Danach erinnert `/neu` daran, den Link einzufügen; ohne Link lässt sich weiterhin nicht speichern.
  - Offline-Liste: Gruppen, laufende Gewinnspiele (ohne Post-Text) und Profil liegen nach jedem Laden im localStorage (`radar.stand.*`, je Person, beim Abmelden gelöscht). Ohne Netz startet die App mit diesem Stand und zeigt „Offline“ mit Uhrzeit, bei einem Funkloch „Keine Verbindung“ mit „Erneut versuchen“. Ist das Zugriffstoken abgelaufen, bleibt man offline trotzdem angemeldet; mit Netz erneuert Supabase das Token.
  - Installationshinweise: auf der Liste (wegklickbar) und in den Einstellungen; Android mit eigenem Knopf (`beforeinstallprompt`) oder Hinweis aufs Chrome-Menü, iPhone mit Anleitung „Zum Home-Bildschirm“ und Hinweis auf die neue Anmeldung, im Instagram-Browser der Hinweis, die Seite in Safari/Chrome zu öffnen. Die Einstellungen erklären, wie Gewinnspiele auf Android und iPhone in die App kommen.
- **Abweichungen Phase 4:** kein iOS-Kurzbefehl (siehe Abschnitt 1, Zeile 7); `share_target` per POST mit Dateien statt GET (Zeile 8); der Cloudflare-Worker hat jetzt eigenen Code, aber nur für `/teilen` (`run_worker_first`); SvelteKit 3 erwartet den Service Worker als Ordner mit eigener `tsconfig.json`, `pnpm check` prüft ihn mit `tsc`.
- **Nachtrag aus dem Test von Phase 4:** Die Stores lesen beim Laden ihren eigenen Zustand (Offline-Stand). Ohne `untrack` im Layout hat das Gruppen und Profil endlos neu geladen; der Browser-Test zählt jetzt die Abfragen pro Seitenaufruf.
- **Nachtrag aus dem Handy-Test von Phase 4:** Im Teilen-Menü von Android erscheint eine PWA nur als WebAPK. Die erzeugt Chrome über einen Google-Dienst und braucht dafür die Google-Play-Dienste. Vanadium (GrapheneOS) und Firefox legen nur eine Verknüpfung an, die kein Teilen-Ziel sein kann. Dort gilt der iPhone-Weg (Screenshots über „＋“, Link per „Einfügen“); Installationshinweis und Hilfe in den Einstellungen sagen das jetzt. Soll das Teilen auch ohne Chrome gehen, braucht es eine eigene Android-Hülle (z. B. Capacitor) mit Share-Intent.
- **Nachtrag: Teilnahmebedingungen lesen (3.12.2026):** Das Feld „Teilnahmebedingungen (Link)“ steht jetzt direkt unter „Link zum Post“ und vor dem KI-Bereich (auch beim Bearbeiten). Es bleibt freiwillig. Ist es ausgefüllt, lädt `extract` die Seite und gibt sie der KI mit; ein eigener Link bleibt im Feld stehen. Findet die KI im Post selbst einen Link, folgt automatisch ein zweiter Durchlauf mit den Bedingungen; scheitert der, bleibt das erste Ergebnis. Jeder Claude-Aufruf zählt einzeln fürs Tageslimit, mit gefundenen Bedingungen also zwei. Details in Abschnitt 5 unter „Edge Function `extract`“.
- **Tests Phase 4:** 71 Unit-Tests (neu: Aufbereiten geteilter Inhalte, Offline-Stand je Person, Netzfehler je Browser, Geräteerkennung), 11 Deno-Tests (neu: KI nur mit Screenshots, ohne Link), 53 pgTAP-Tests. Browser-Test mit 38 Prüfungen: Manifest und Installierbarkeit (Chrome meldet keine Hindernisse), Service Worker aktiv, Teilen mit Link und 2 Screenshots, Teilen nur mit Screenshots und KI ohne Link, „Einfügen“ mit und ohne Instagram-Link, mehr als 3 Bilder, Fehlerfälle, Funkloch mit „Erneut versuchen“, Neuladen offline, offline mit abgelaufenem Token (Liste nach 0,1 s), wieder online (Token erneuert, Speichern geht), iPhone-, Android- und Instagram-Browser-Hinweise, keine Ladeschleife. Die Tests der Phasen 1–3 laufen unverändert durch (8 + 24 + 23 + 9 Prüfungen).

---

## 7. Verifikation

**Automatisch (CI und lokal)**

- `pnpm check` (svelte-check), `pnpm lint`, `pnpm test` (Vitest) und `pnpm build`.
- Unit-Tests: `instagram.ts` (p, reel, Story, Tracking-Parameter, Link in Fließtext), `eligibility.ts` (EU, weltweit, Alter, fehlendes Profil), Zod-Schema mit Beispiel-JSON.
- `deno check` und `deno test` für die Functions. `extract` läuft gegen einen gemockten Anthropic-Client: Erfolg, Ablehnung, `parsed_output` null, Tageslimit, Teilnahmebedingungen (Text, PDF, nicht ladbar, automatischer zweiter Durchlauf). Das Laden der Teilnahmebedingungen läuft gegen nachgebautes `fetch`: HTML zu Text, Zeichensätze, PDF, Größe, Weiterleitungen, gesperrte Adressen.
- `supabase test db` (pgTAP): Nutzer A sieht Gruppe B nicht, `join_group` funktioniert, fremde `participations` sind nicht schreibbar, `due_reminders` liefert die richtigen Zeilen.

**Ergebnis Phase 0–1 (2.12.2026):** `pnpm lint`, `pnpm check`, `pnpm test` (16 Unit-Tests), `pnpm check:functions` und `pnpm build` grün. Gegen ein frisch gestartetes lokales Supabase (`supabase db start`, wie in CI) laufen alle Migrationen durch und alle 24 pgTAP-Tests bestehen. Ein Playwright-Durchlauf gegen den Build hat Login per Code (aus Mailpit), Gruppenansicht, Profil speichern, Beitritt per Einladungslink, falschen Code, eigene Gruppe gründen und die Weiterleitung ohne Anmeldung geprüft.

**Ergebnis Phase 2 (2.12.2026):** Lint, Typcheck, 43 Unit-Tests, Functions-Check, Build und 36 pgTAP-Tests grün. Playwright mit zwei Personen (Alice, Bob) und einem zweiten Gerät von Bob, Browser in New York: Sortierung und Ausblenden abgelaufener Einträge, Countdown, Status-Filter, „passt zu mir“ (Bob, 17, aus Österreich), Eintragen mit Vorbefüllung aus geteiltem Text und Pflichtfeldprüfung, Enddatum in deutscher Zeit, neuer Eintrag erscheint bei Bob ohne Neuladen, Dublettenhinweis, Status bleibt nach Neuladen und synchronisiert zwischen Bobs Geräten, „Wer hat mitgemacht?“, Bearbeiten durch Bob erscheint live bei Alice, Löschen nur durch die Erstellerin (Bobs offene Detailseite zeigt „gelöscht“), Archiv sortiert und Archiv-Detail, Einstellungen, unbekannte ID, keine Fehler auf der Seite (24 von 24 Prüfungen).

**Ende zu Ende (ab Phase 2–5, lokal mit `supabase start`)**

- Playwright mit zwei Browser-Kontexten: Login per Code (aus Mailpit gelesen), Gruppe anlegen und beitreten, `/neu?url=…` mit gemocktem `extract`, Eintrag erscheint live im zweiten Kontext.
- Qualität der Extraktion: 15–20 echte, anonymisierte Gewinnspieltexte als Fixtures; `pnpm eval:extract` vergleicht Enddatum, Regionen und Aufgaben mit den Sollwerten. Kostet nur ein paar Cent.
- Vor dem Start einmal von Hand auf echtem iPhone (Home-Bildschirm, Push, Screenshots und „Einfügen“) und Android (Teilen-Menü, Push) testen.
