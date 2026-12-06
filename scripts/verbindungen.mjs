// Verbindungstest für die Produktion: Supabase, KI-Function, Mailversand, Cloudflare und Website.
// Läuft in GitHub Actions (Workflow „Verbindungstest“ und Deploy-Job in „CI“).
//
// Das Skript gibt nie Geheimnisse aus: Es meldet nur ausgewählte, unkritische Felder,
// und jede Ausgabe läuft durch sanitize(), das die Werte aller Secrets durch *** ersetzt.
//
// Optionen:
//   --mailtest          Testmail über Supabase und Resend an delivered@resend.dev senden.
//                       Der dabei angelegte Testnutzer wird danach wieder gelöscht.
//   --nach-deploy       Nach einem Deploy: ausstehende Migrationen und eine nicht
//                       erreichbare Website sind Fehler statt Hinweise.
//   --nur-website URL   Nur die Website prüfen (geht auch lokal, z. B. gegen `pnpm preview`).
//
// Umgebungsvariablen: siehe README, Abschnitt „Deploy“.

import { execFile } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const argv = process.argv.slice(2);
const MAILTEST = argv.includes('--mailtest');
const NACH_DEPLOY = argv.includes('--nach-deploy');
const nurWebsiteIndex = argv.indexOf('--nur-website');
const NUR_WEBSITE = nurWebsiteIndex === -1 ? null : (argv[nurWebsiteIndex + 1] ?? null);

const env = process.env;
const REF = (env.SUPABASE_PROJECT_REF ?? '').trim();
const SUPABASE_URL = (env.PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const PUBLISHABLE_KEY = (env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
const CF_TOKEN = (env.CLOUDFLARE_API_TOKEN ?? '').trim();
const CF_ACCOUNT = (env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
const WORKER_NAME = readWorkerName();
const REPO = env.GITHUB_REPOSITORY ?? '';
const SHA = env.GITHUB_SHA ?? '';
const TESTMAIL = 'delivered@resend.dev';
const SUPABASE_BIN = fileURLToPath(new URL('../node_modules/.bin/supabase', import.meta.url));

/** Name des Workers aus wrangler.jsonc (nur ganze Kommentarzeilen werden entfernt). */
function readWorkerName() {
	try {
		const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
		/** @type {{ name?: string }} */
		const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
		return config.name ?? 'instawin';
	} catch {
		return 'instawin';
	}
}

const EXPECTED_TABLES = [
	'extraction_log',
	'giveaways',
	'groups',
	'members',
	'participations',
	'profiles',
	'push_subscriptions',
	'reminders_sent'
];

/** Tabellen, die die App als angemeldete Person liest und schreibt (RLS entscheidet über die Zeilen). */
const APP_TABLES = [
	'giveaways',
	'groups',
	'members',
	'participations',
	'profiles',
	'push_subscriptions'
];
const DML = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

/**
 * Rechte, die es ausdrücklich geben muss. Neue Supabase-Projekte vergeben sie nicht mehr
 * automatisch („Default privileges for new entities“ aus).
 * @type {string[]}
 */
const EXPECTED_GRANTS = [
	...APP_TABLES.flatMap((t) => DML.map((p) => `authenticated:${t}:${p}`)),
	...EXPECTED_TABLES.flatMap((t) => DML.map((p) => `service_role:${t}:${p}`)),
	...[
		'is_member',
		'is_owner',
		'shares_group_with',
		'create_group',
		'join_group',
		'delete_account'
	].map((f) => `authenticated:${f}()`),
	...['due_reminders', 'extractions_today'].map((f) => `service_role:${f}()`)
];

const SECRET_VALUES = [
	env.SUPABASE_ACCESS_TOKEN,
	env.SUPABASE_DB_PASSWORD,
	env.CLOUDFLARE_API_TOKEN,
	env.GITHUB_TOKEN
]
	.map((value) => (value ?? '').trim())
	.filter((value) => value.length >= 6);

/** @param {unknown} text */
function sanitize(text) {
	let result =
		typeof text === 'string'
			? text
			: text instanceof Error
				? text.message
				: JSON.stringify(text ?? '');
	for (const secret of SECRET_VALUES) result = result.split(secret).join('***');
	return result.replace(/\s+/g, ' ').trim().slice(0, 400);
}

// ---------------------------------------------------------------------------
// Ergebnisse sammeln und ausgeben

/** @typedef {'ok' | 'warn' | 'fail' | 'info'} Status */
/** @type {Array<{ bereich: string, pruefung: string, status: Status, detail: string }>} */
const results = [];
const ICON = { ok: '✅', warn: '⚠️', fail: '❌', info: 'ℹ️' };

/**
 * @param {string} bereich
 * @param {string} pruefung
 * @param {Status} status
 * @param {unknown} [detail]
 */
function report(bereich, pruefung, status, detail = '') {
	const entry = { bereich, pruefung, status, detail: sanitize(detail) };
	results.push(entry);
	console.log(
		`${ICON[status]} [${bereich}] ${pruefung}${entry.detail ? ` – ${entry.detail}` : ''}`
	);
}

function finish() {
	const count = (/** @type {Status} */ status) => results.filter((r) => r.status === status).length;
	const fails = count('fail');
	const cell = (/** @type {string} */ text) => text.replace(/\|/g, '\\|');
	const lines = [
		`## Verbindungstest${NACH_DEPLOY ? ' nach dem Deploy' : ''}`,
		'',
		'| | Bereich | Prüfung | Ergebnis |',
		'|---|---|---|---|',
		...results.map(
			(r) => `| ${ICON[r.status]} | ${cell(r.bereich)} | ${cell(r.pruefung)} | ${cell(r.detail)} |`
		),
		'',
		`**${count('ok')} in Ordnung, ${count('warn')} Hinweise, ${fails} Fehler.**`,
		''
	];
	if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join('\n'));
	console.log(`\n${count('ok')} in Ordnung, ${count('warn')} Hinweise, ${fails} Fehler.`);
	process.exitCode = fails > 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Hilfsfunktionen

/**
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: unknown, timeout?: number }} [options]
 */
async function http(url, { method = 'GET', headers = {}, body, timeout = 20_000 } = {}) {
	const res = await fetch(url, {
		method,
		headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
		body: body === undefined ? undefined : JSON.stringify(body),
		signal: AbortSignal.timeout(timeout),
		redirect: 'follow'
	});
	const text = await res.text();
	/** @type {any} */
	let json = null;
	try {
		json = JSON.parse(text);
	} catch {
		// Kein JSON, z. B. HTML einer Website.
	}
	return { status: res.status, ok: res.ok, json, text };
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
function supabaseApi(path, options = {}) {
	return http(`https://api.supabase.com/v1${path}`, {
		...options,
		headers: { authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN ?? ''}` }
	});
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
function cloudflareApi(path, options = {}) {
	return http(`https://api.cloudflare.com/client/v4${path}`, {
		...options,
		headers: { authorization: `Bearer ${CF_TOKEN}` }
	});
}

/** @param {any} json */
function cloudflareError(json) {
	return json?.errors?.[0]?.message ?? 'unbekannter Fehler';
}

/**
 * Ruft die Supabase-CLI mit JSON-Ausgabe auf.
 * @param {string[]} args Befehl und Flags
 * @param {string[]} [positional] Argumente ohne Flag, z. B. SQL
 */
async function supabaseCli(args, positional = []) {
	try {
		const { stdout } = await execFileAsync(
			SUPABASE_BIN,
			[...args, '--agent', 'no', '--output-format', 'json', ...positional],
			{ timeout: 180_000, maxBuffer: 10 * 1024 * 1024, env }
		);
		const start = stdout.search(/[[{]/);
		/** @type {any} */
		const data = start === -1 ? null : JSON.parse(stdout.slice(start));
		return { ok: true, data, error: '' };
	} catch (err) {
		const e = /** @type {{ stderr?: string, stdout?: string, message?: string }} */ (err);
		// Bei --output-format json steht der Fehler als JSON auf stdout.
		try {
			const start = (e.stdout ?? '').search(/[[{]/);
			/** @type {any} */
			const data = JSON.parse((e.stdout ?? '').slice(start));
			if (data?.error?.message) {
				const hint = data.error.suggestion ? ` (${String(data.error.suggestion)})` : '';
				return { ok: false, data: null, error: `${String(data.error.message)}${hint}` };
			}
		} catch {
			// Kein JSON: Textausgabe verwenden.
		}
		const text = [e.stderr, e.stdout].filter(Boolean).join('\n').trim() || (e.message ?? '');
		const lastLines = text
			.split('\n')
			.filter((line) => !line.startsWith('Target:'))
			.slice(-3)
			.join(' ');
		return { ok: false, data: null, error: lastLines };
	}
}

/** @param {any} data */
function rowsOf(data) {
	if (Array.isArray(data)) return data;
	if (Array.isArray(data?.rows)) return data.rows;
	return [];
}

/** @param {unknown} value */
function parseMaybeJson(value) {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
}

/**
 * Führt eine Prüfung aus und fängt unerwartete Fehler (z. B. Netzwerk) ab.
 * @template T
 * @param {string} bereich
 * @param {() => Promise<T>} fn
 * @returns {Promise<T | null>}
 */
async function guarded(bereich, fn) {
	try {
		return await fn();
	} catch (err) {
		report(bereich, 'Prüfung abgebrochen', 'fail', err instanceof Error ? err.message : err);
		return null;
	}
}

// ---------------------------------------------------------------------------
// Prüfungen

function checkConfig() {
	/** @type {Record<string, string>} */
	const required = {
		SUPABASE_ACCESS_TOKEN: 'Secret',
		SUPABASE_DB_PASSWORD: 'Secret',
		SUPABASE_PROJECT_REF: 'Variable',
		PUBLIC_SUPABASE_URL: 'Variable',
		PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'Variable',
		CLOUDFLARE_API_TOKEN: 'Secret',
		CLOUDFLARE_ACCOUNT_ID: 'Variable'
	};
	const missing = Object.keys(required).filter((name) => !(env[name] ?? '').trim());
	if (missing.length > 0) {
		report(
			'GitHub',
			'Pflichtwerte',
			'fail',
			`fehlt: ${missing.map((name) => `${name} (${required[name]})`).join(', ')}`
		);
		return false;
	}
	report('GitHub', 'Pflichtwerte', 'ok', `alle ${Object.keys(required).length} gesetzt`);

	let ok = true;
	if (!/^[a-z]{20}$/.test(REF)) {
		report('GitHub', 'SUPABASE_PROJECT_REF', 'fail', 'erwartet: 20 Kleinbuchstaben');
		ok = false;
	}
	if (SUPABASE_URL !== `https://${REF}.supabase.co`) {
		report('GitHub', 'PUBLIC_SUPABASE_URL', 'fail', `erwartet: https://${REF}.supabase.co`);
		ok = false;
	} else {
		report('GitHub', 'PUBLIC_SUPABASE_URL', 'ok', 'passt zur Projekt-ID');
	}
	if (PUBLISHABLE_KEY.startsWith('sb_publishable_')) {
		report('GitHub', 'PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'ok', 'Publishable Key');
	} else if (PUBLISHABLE_KEY.startsWith('sb_secret_')) {
		report(
			'GitHub',
			'PUBLIC_SUPABASE_PUBLISHABLE_KEY',
			'fail',
			'Das ist der Secret Key! Er darf nie ins Frontend. Bitte in Supabase neu erzeugen und hier den Publishable Key eintragen.'
		);
		ok = false;
	} else if (PUBLISHABLE_KEY.startsWith('eyJ')) {
		report(
			'GitHub',
			'PUBLIC_SUPABASE_PUBLISHABLE_KEY',
			'warn',
			'alter anon-Key: funktioniert, besser den Publishable Key (sb_publishable_…) nehmen'
		);
	} else {
		report('GitHub', 'PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fail', 'unbekanntes Format');
		ok = false;
	}

	checkImpressum();
	return ok;
}

/** Angaben für Impressum und Datenschutzerklärung (src/env.ts). Ohne sie scheitert der Build. */
function checkImpressum() {
	const pflicht = [
		'PUBLIC_IMPRESSUM_NAME',
		'PUBLIC_IMPRESSUM_STRASSE',
		'PUBLIC_IMPRESSUM_ORT',
		'PUBLIC_IMPRESSUM_EMAIL'
	];
	const fehlt = pflicht.filter((name) => !(env[name] ?? '').trim());
	if (fehlt.length > 0) {
		report(
			'GitHub',
			'Impressum',
			'fail',
			`fehlt: ${fehlt.map((name) => `${name} (Variable)`).join(', ')}; ohne sie lässt sich die App nicht bauen`
		);
		return;
	}
	const beispiel = pflicht.filter((name) =>
		/mustermann|musterstra|musterstadt|example\.com/i.test(env[name] ?? '')
	);
	if (beispiel.length > 0) {
		report('GitHub', 'Impressum', 'fail', `noch Beispielwerte in: ${beispiel.join(', ')}`);
		return;
	}
	if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((env.PUBLIC_IMPRESSUM_EMAIL ?? '').trim())) {
		report('GitHub', 'Impressum', 'fail', 'PUBLIC_IMPRESSUM_EMAIL ist keine E-Mail-Adresse');
		return;
	}
	report('GitHub', 'Impressum', 'ok', 'Name, Anschrift und E-Mail gesetzt');
}

async function checkSupabaseProject() {
	const res = await supabaseApi(`/projects/${REF}`);
	if (res.status === 401) {
		report('Supabase', 'Access Token', 'fail', 'ungültig oder abgelaufen: neuen Token erzeugen');
		return false;
	}
	if (res.status === 403 || res.status === 404) {
		report(
			'Supabase',
			'Access Token',
			'fail',
			'Projekt nicht gefunden: Gehört der Token zum richtigen Konto, und stimmt SUPABASE_PROJECT_REF?'
		);
		return false;
	}
	if (!res.ok) {
		report('Supabase', 'Access Token', 'fail', `HTTP ${res.status}`);
		return false;
	}
	report('Supabase', 'Access Token', 'ok', 'gültig, Projekt gefunden');

	const status = String(res.json?.status ?? '');
	if (status === 'ACTIVE_HEALTHY') report('Supabase', 'Projektstatus', 'ok', status);
	else if (/PAUSE/i.test(status))
		report('Supabase', 'Projektstatus', 'fail', `${status}: Projekt im Dashboard wieder starten`);
	else report('Supabase', 'Projektstatus', 'warn', status || 'unbekannt');

	const region = String(res.json?.region ?? '');
	if (region === 'eu-central-1') report('Supabase', 'Region', 'ok', 'eu-central-1 (Frankfurt)');
	else
		report('Supabase', 'Region', 'warn', `${region || 'unbekannt'} statt eu-central-1 (Frankfurt)`);
	return true;
}

/** @returns {Promise<{ site: string, allowList: string[] } | null>} URLs aus der Auth-Konfiguration */
async function checkAuthConfig() {
	const res = await supabaseApi(`/projects/${REF}/config/auth`);
	if (!res.ok || !res.json) {
		report('Auth', 'Konfiguration lesen', 'fail', `HTTP ${res.status}`);
		return null;
	}
	const c = res.json;
	const bereich = 'Auth';

	if (c.external_email_enabled === false)
		report(
			bereich,
			'E-Mail-Login',
			'fail',
			'ausgeschaltet: Authentication → Sign In / Providers → Email'
		);
	else report(bereich, 'E-Mail-Login', 'ok', 'aktiv');

	if (c.disable_signup === true)
		report(
			bereich,
			'Registrierung',
			'fail',
			'neue Nutzer sind gesperrt („Allow new users to sign up“ einschalten)'
		);
	else report(bereich, 'Registrierung', 'ok', 'neue Nutzer erlaubt');

	if (Number(c.mailer_otp_length) === 6) report(bereich, 'Code-Länge', 'ok', '6 Ziffern');
	else report(bereich, 'Code-Länge', 'fail', `ist ${c.mailer_otp_length}, die App erwartet 6`);

	const site = String(c.site_url ?? '').replace(/\/+$/, '');
	if (/^https:\/\//.test(site)) report(bereich, 'Site URL', 'ok', site);
	else report(bereich, 'Site URL', 'fail', `ist „${site}“, erwartet die https-Adresse der App`);

	const allowList = String(c.uri_allow_list ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
	const host = String(c.smtp_host ?? '');
	if (!host)
		report(
			bereich,
			'SMTP-Server',
			'fail',
			'kein eigener SMTP-Server: Supabase schickt dann nur an Team-Mitglieder'
		);
	else if (host === 'smtp.resend.com') report(bereich, 'SMTP-Server', 'ok', host);
	else report(bereich, 'SMTP-Server', 'warn', `${host} (erwartet smtp.resend.com)`);

	const port = String(c.smtp_port ?? '');
	if (port === '465') report(bereich, 'SMTP-Port', 'ok', '465');
	else report(bereich, 'SMTP-Port', 'warn', `${port || 'leer'} (empfohlen 465)`);

	if (host === 'smtp.resend.com') {
		if (c.smtp_user === 'resend') report(bereich, 'SMTP-Benutzer', 'ok', 'resend');
		else report(bereich, 'SMTP-Benutzer', 'fail', 'muss bei Resend „resend“ heißen');
	}

	const sender = String(c.smtp_admin_email ?? '');
	const senderDomain = sender.includes('@') ? sender.split('@')[1] : '';
	if (!senderDomain) report(bereich, 'Absender', 'fail', 'keine Absenderadresse eingetragen');
	else if (senderDomain === 'resend.dev')
		report(
			bereich,
			'Absender',
			'fail',
			'Testdomain resend.dev: Resend schickt dann nur an die eigene Adresse'
		);
	else
		report(
			bereich,
			'Absender',
			'ok',
			// Die Domain selbst nicht ausgeben: Die Logs des öffentlichen Repos kann jeder lesen.
			`eigene Domain${c.smtp_sender_name ? `, Name „${String(c.smtp_sender_name)}“` : ''}`
		);

	const subjects = [c.mailer_subjects_magic_link, c.mailer_subjects_confirmation];
	if (subjects.every((s) => typeof s === 'string' && s.trim()))
		report(bereich, 'Betreffzeilen', 'ok', `„${String(subjects[0])}“`);
	else report(bereich, 'Betreffzeilen', 'warn', 'nicht für beide Vorlagen gesetzt');

	const tokenPattern = /\{\{\s*\.Token\s*\}\}/;
	const templates = {
		'Magic Link': c.mailer_templates_magic_link_content,
		'Confirm signup': c.mailer_templates_confirmation_content
	};
	const withoutCode = Object.entries(templates)
		.filter(([, content]) => !tokenPattern.test(String(content ?? '')))
		.map(([name]) => name);
	if (withoutCode.length === 0)
		report(bereich, 'Mail-Vorlagen', 'ok', 'beide enthalten den Code {{ .Token }}');
	else
		report(
			bereich,
			'Mail-Vorlagen',
			'fail',
			`ohne {{ .Token }}: ${withoutCode.join(', ')} (Inhalt von supabase/templates/login-code.html einfügen)`
		);

	const rate = Number(c.rate_limit_email_sent);
	if (Number.isFinite(rate) && rate >= 10)
		report(bereich, 'Mail-Limit', 'ok', `${rate} Mails pro Stunde`);
	else
		report(
			bereich,
			'Mail-Limit',
			'warn',
			`${Number.isFinite(rate) ? rate : '?'} Mails pro Stunde: unter Authentication → Rate Limits erhöhen`
		);

	return { site, allowList };
}

/**
 * Passen Site URL und Redirect URLs in Supabase zur Adresse, unter der die App läuft?
 * Sonst führt der Link in der Login-Mail auf eine fremde Seite.
 * @param {string} appUrl
 * @param {{ site: string, allowList: string[] }} auth
 */
function checkAuthUrls(appUrl, auth) {
	if (auth.site === appUrl) report('Auth', 'Site URL = App', 'ok', appUrl);
	else
		report(
			'Auth',
			'Site URL = App',
			'fail',
			`Supabase: ${auth.site || 'leer'}, App: ${appUrl} – Authentication → URL Configuration → Site URL ändern`
		);
	const wanted = `${appUrl}/**`;
	if (auth.allowList.includes(wanted)) report('Auth', 'Redirect URLs', 'ok', `enthält ${wanted}`);
	else
		report(
			'Auth',
			'Redirect URLs',
			'warn',
			`${wanted} fehlt – Authentication → URL Configuration → Redirect URLs`
		);
}

async function checkPublishableKey() {
	const res = await http(`${SUPABASE_URL}/auth/v1/settings`, {
		headers: { apikey: PUBLISHABLE_KEY }
	});
	if (res.status === 200 && res.json?.external?.email === true)
		report('Supabase', 'Publishable Key', 'ok', 'Auth-API antwortet');
	else if (res.status === 401 || res.status === 403)
		report('Supabase', 'Publishable Key', 'fail', 'passt nicht zum Projekt');
	else report('Supabase', 'Publishable Key', 'fail', `HTTP ${res.status}`);
}

/** @returns {Promise<number | null>} Anzahl ausstehender Migrationen */
async function checkMigrations() {
	const res = await supabaseCli(
		['migration', 'list', `--remote=${REF}`, '--password', env.SUPABASE_DB_PASSWORD ?? ''],
		[]
	);
	if (!res.ok) {
		report(
			'Datenbank',
			'Verbindung (DB-Passwort)',
			'fail',
			/password|authentication|SASL/i.test(res.error)
				? `${res.error} – Passwort falsch? Project Settings → Database → Reset database password`
				: res.error
		);
		return null;
	}
	report('Datenbank', 'Verbindung (DB-Passwort)', 'ok', 'Anmeldung an der Datenbank klappt');

	/** @type {Array<{ local?: string, remote?: string }>} */
	const list = Array.isArray(res.data?.migrations) ? res.data.migrations : [];
	const pending = list.filter((m) => m.local && !m.remote);
	const unknown = list.filter((m) => m.remote && !m.local);
	if (unknown.length > 0)
		report(
			'Datenbank',
			'Migrationen',
			'warn',
			`in der Produktion, aber nicht im Repo: ${unknown.map((m) => m.remote).join(', ')}`
		);
	if (pending.length === 0)
		report('Datenbank', 'Migrationen', 'ok', `alle ${list.length} eingespielt`);
	else
		report(
			'Datenbank',
			'Migrationen',
			NACH_DEPLOY ? 'fail' : 'info',
			`${pending.length} ausstehend${NACH_DEPLOY ? '' : ': werden beim Deploy von main eingespielt'}`
		);
	return pending.length;
}

async function checkDatabaseState() {
	const sql = `select
  (select coalesce(json_agg(json_build_object('name', c.relname, 'rls', c.relrowsecurity) order by c.relname), '[]'::json)
     from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r') as tables,
  (select coalesce(json_agg(tablename order by tablename), '[]'::json)
     from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public') as realtime,
  (select coalesce(json_agg(jobname order by jobname), '[]'::json) from cron.job) as cron,
  (select coalesce(json_agg(r.role || ':' || c.relname || ':' || p.priv), '[]'::json)
     from (values ('authenticated'), ('service_role')) r(role)
     cross join pg_class c
     cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and has_table_privilege(r.role, c.oid, p.priv)) as grants,
  (select coalesce(json_agg(r.role || ':' || f.proname || '()'), '[]'::json)
     from (values ('authenticated'), ('service_role')) r(role)
     cross join pg_proc f
     where f.pronamespace = 'public'::regnamespace
       and has_function_privilege(r.role, f.oid, 'EXECUTE')) as function_grants,
  exists (select 1 from pg_default_acl d, aclexplode(d.defaclacl) a
     where d.defaclnamespace = 'public'::regnamespace and d.defaclrole = 'postgres'::regrole
       and d.defaclobjtype = 'r' and a.grantee = 'authenticated'::regrole
       and a.privilege_type = 'SELECT') as auto_expose`;
	const res = await supabaseCli(['db', 'query', `--remote=${REF}`, '--read-only'], [sql]);
	if (!res.ok) {
		report('Datenbank', 'Zustand lesen', 'fail', res.error);
		return;
	}
	const row = rowsOf(res.data)[0] ?? {};
	/** @type {Array<{ name: string, rls: boolean }>} */
	const tables = /** @type {any} */ (parseMaybeJson(row.tables)) ?? [];
	/** @type {string[]} */
	const realtime = /** @type {any} */ (parseMaybeJson(row.realtime)) ?? [];
	/** @type {string[]} */
	const cron = /** @type {any} */ (parseMaybeJson(row.cron)) ?? [];

	const names = tables.map((t) => t.name);
	const missing = EXPECTED_TABLES.filter((name) => !names.includes(name));
	const withoutRls = tables.filter((t) => !t.rls).map((t) => t.name);
	if (missing.length > 0) report('Datenbank', 'Tabellen', 'fail', `fehlt: ${missing.join(', ')}`);
	else report('Datenbank', 'Tabellen', 'ok', `alle ${EXPECTED_TABLES.length} vorhanden`);
	if (withoutRls.length > 0)
		report('Datenbank', 'Row Level Security', 'fail', `aus bei: ${withoutRls.join(', ')}`);
	else report('Datenbank', 'Row Level Security', 'ok', 'auf allen Tabellen an');

	const realtimeMissing = ['giveaways', 'participations'].filter((t) => !realtime.includes(t));
	if (realtimeMissing.length > 0)
		report(
			'Datenbank',
			'Realtime',
			'fail',
			`nicht in der Publication: ${realtimeMissing.join(', ')}`
		);
	else report('Datenbank', 'Realtime', 'ok', 'giveaways und participations');

	if (cron.includes('send-reminders'))
		report('Datenbank', 'Cron-Job', 'ok', 'send-reminders (stündlich)');
	else report('Datenbank', 'Cron-Job', 'fail', 'send-reminders fehlt');
	if (cron.includes('extraction-log-aufraeumen'))
		report('Datenbank', 'Aufbewahrung', 'ok', 'KI-Protokoll wird nach 30 Tagen gelöscht');
	else report('Datenbank', 'Aufbewahrung', 'fail', 'Cron-Job extraction-log-aufraeumen fehlt');

	/** @type {string[]} */
	const granted = [
		.../** @type {string[]} */ (parseMaybeJson(row.grants) ?? []),
		.../** @type {string[]} */ (parseMaybeJson(row.function_grants) ?? [])
	];
	const missingGrants = EXPECTED_GRANTS.filter((g) => !granted.includes(g));
	const autoExpose = row.auto_expose === true || row.auto_expose === 't';
	if (missingGrants.length === 0)
		report(
			'Datenbank',
			'Rechte für App und Functions',
			'ok',
			`alle ${EXPECTED_GRANTS.length} vorhanden${autoExpose ? '' : ' (ausdrücklich vergeben)'}`
		);
	else {
		/** @type {Map<string, string[]>} */
		const byObject = new Map();
		for (const g of missingGrants) {
			const [role, object, priv] = g.split(':');
			const key = `${role} → ${object}`;
			byObject.set(key, [...(byObject.get(key) ?? []), ...(priv ? [priv] : [])]);
		}
		const list = [...byObject].map(([k, privs]) =>
			privs.length ? `${k} (${privs.join(', ')})` : k
		);
		report(
			'Datenbank',
			'Rechte für App und Functions',
			'fail',
			`fehlen ${missingGrants.length}: ${list.slice(0, 8).join('; ')}${list.length > 8 ? ' …' : ''}`
		);
	}
	report(
		'Datenbank',
		'Standardrechte für neue Tabellen',
		'info',
		autoExpose
			? 'an: neue Tabellen sind automatisch freigegeben'
			: 'aus: jede neue Tabelle braucht GRANTs in ihrer Migration'
	);
}

async function checkMail() {
	const res = await http(`${SUPABASE_URL}/auth/v1/otp`, {
		method: 'POST',
		headers: { apikey: PUBLISHABLE_KEY },
		body: { email: TESTMAIL, create_user: true }
	});
	if (res.status === 200) {
		report(
			'Mail',
			'Versand über Resend',
			'ok',
			`Supabase hat die Testmail an ${TESTMAIL} übergeben`
		);
	} else if (res.status === 429) {
		report(
			'Mail',
			'Versand über Resend',
			'warn',
			'Rate-Limit erreicht: in einer Stunde erneut testen'
		);
	} else {
		const message = res.json?.msg ?? res.json?.message ?? res.json?.error_description ?? res.text;
		report(
			'Mail',
			'Versand über Resend',
			'fail',
			`HTTP ${res.status}: ${String(message)} – SMTP-Daten in Supabase und die Domain in Resend prüfen`
		);
	}

	const cleanup = await supabaseCli(
		['db', 'query', `--remote=${REF}`, '--yes'],
		[`delete from auth.users where email = '${TESTMAIL}'`]
	);
	if (cleanup.ok) report('Mail', 'Testnutzer löschen', 'ok', `${TESTMAIL} entfernt`);
	else
		report(
			'Mail',
			'Testnutzer löschen',
			'warn',
			`bitte unter Authentication → Users von Hand löschen (${cleanup.error})`
		);
}

/** @returns {Promise<string | null>} Adresse der App auf workers.dev */
async function checkCloudflare() {
	let verify = await cloudflareApi('/user/tokens/verify');
	if (!(verify.ok && verify.json?.result?.status === 'active'))
		verify = await cloudflareApi(`/accounts/${CF_ACCOUNT}/tokens/verify`);
	if (verify.ok && verify.json?.result?.status === 'active')
		report('Cloudflare', 'API-Token', 'ok', 'gültig');
	else {
		report('Cloudflare', 'API-Token', 'fail', cloudflareError(verify.json));
		return null;
	}

	const sub = await cloudflareApi(`/accounts/${CF_ACCOUNT}/workers/subdomain`);
	const subdomain = sub.json?.result?.subdomain;
	if (!sub.ok || !subdomain) {
		report(
			'Cloudflare',
			'Workers-Rechte',
			'fail',
			sub.status === 401 || sub.status === 403
				? 'Token darf keine Workers verwalten: Berechtigung „Account · Workers Scripts · Edit“ ergänzen'
				: `${cloudflareError(sub.json)} (CLOUDFLARE_ACCOUNT_ID prüfen)`
		);
		return null;
	}
	report('Cloudflare', 'Workers-Rechte', 'ok', 'Token darf Workers verwalten');

	const scripts = await cloudflareApi(`/accounts/${CF_ACCOUNT}/workers/scripts`);
	/** @type {Array<{ id: string }>} */
	const list = scripts.json?.result ?? [];
	if (list.some((script) => script.id === WORKER_NAME))
		report('Cloudflare', 'Worker', 'ok', `${WORKER_NAME} vorhanden`);
	else
		report(
			'Cloudflare',
			'Worker',
			NACH_DEPLOY ? 'fail' : 'info',
			`${WORKER_NAME} gibt es noch nicht, der erste Deploy legt ihn an`
		);
	return `https://${WORKER_NAME}.${subdomain}.workers.dev`;
}

/** Baut Cloudflare zusätzlich selbst aus Git (Workers Builds)? Das soll nur GitHub Actions tun. */
async function checkGitBuilds() {
	if (!REPO || !SHA || !env.GITHUB_TOKEN) return;
	const res = await http(
		`https://api.github.com/repos/${REPO}/commits/${SHA}/check-runs?per_page=100`,
		{
			headers: {
				authorization: `Bearer ${env.GITHUB_TOKEN}`,
				accept: 'application/vnd.github+json'
			}
		}
	);
	/** @type {Array<{ name: string, app?: { slug?: string } }>} */
	const runs = res.json?.check_runs ?? [];
	// Nur der App-Slug zählt: Auch eigene Actions-Jobs tragen „Cloudflare“ im Namen.
	const cloudflareRuns = runs.filter((run) => /cloudflare/i.test(run.app?.slug ?? ''));
	if (cloudflareRuns.length === 0)
		report('Cloudflare', 'Git-Builds', 'ok', 'aus: Deploy nur über GitHub Actions');
	else
		report(
			'Cloudflare',
			'Git-Builds',
			'warn',
			`Cloudflare baut zusätzlich selbst („${cloudflareRuns[0].name}“): Worker → Settings → Build → Git-Verbindung trennen`
		);
}

/**
 * Edge Function `extract` (KI-Vorbefüllung): Secret, Deploy-Stand und Erreichbarkeit.
 * Vom Secret wird nur der Name geprüft, nie der Wert.
 * @param {string | null} appUrl Adresse der App, für die CORS-Prüfung
 */
async function checkEdgeFunctions(appUrl) {
	const secrets = await supabaseApi(`/projects/${REF}/secrets`);
	if (!secrets.ok || !Array.isArray(secrets.json)) {
		report(
			'KI',
			'Secret ANTHROPIC_API_KEY',
			'fail',
			`Secrets nicht lesbar: HTTP ${secrets.status}`
		);
	} else {
		/** @type {string[]} */
		const names = secrets.json.map((/** @type {{ name?: string }} */ s) => String(s.name ?? ''));
		if (names.includes('ANTHROPIC_API_KEY'))
			report(
				'KI',
				'Secret ANTHROPIC_API_KEY',
				'ok',
				'gesetzt (Gültigkeit zeigt erst ein echter Aufruf)'
			);
		else
			report(
				'KI',
				'Secret ANTHROPIC_API_KEY',
				'fail',
				'fehlt: Supabase → Edge Functions → Secrets → ANTHROPIC_API_KEY anlegen'
			);
	}

	const list = await supabaseApi(`/projects/${REF}/functions`);
	/** @type {Array<{ slug: string, status?: string, version?: number, verify_jwt?: boolean }>} */
	const functions = Array.isArray(list.json) ? list.json : [];
	if (!list.ok) {
		report('KI', 'Edge Function extract', 'fail', `Liste nicht lesbar: HTTP ${list.status}`);
		return;
	}
	const extract = functions.find((f) => f.slug === 'extract');
	if (!extract) {
		report(
			'KI',
			'Edge Function extract',
			NACH_DEPLOY ? 'fail' : 'info',
			'noch nicht veröffentlicht, das macht der nächste Deploy von main'
		);
		return;
	}
	report(
		'KI',
		'Edge Function extract',
		extract.status === 'ACTIVE' ? 'ok' : 'warn',
		`${extract.status ?? 'unbekannt'}, Version ${extract.version ?? '?'}`
	);
	if (extract.verify_jwt)
		report(
			'KI',
			'JWT-Prüfung',
			'fail',
			'„Verify JWT“ ist an: mit --no-verify-jwt deployen (die Function prüft selbst)'
		);

	const endpoint = `${SUPABASE_URL}/functions/v1/extract`;
	if (appUrl) {
		const res = await fetch(endpoint, {
			method: 'OPTIONS',
			headers: {
				origin: appUrl,
				'access-control-request-method': 'POST',
				'access-control-request-headers': 'authorization, content-type, apikey, x-client-info'
			},
			signal: AbortSignal.timeout(20_000)
		});
		const allowed = res.headers.get('access-control-allow-origin');
		if (res.status === 204 && allowed === appUrl)
			report('KI', 'CORS für die App', 'ok', `${appUrl} darf aufrufen`);
		else
			report(
				'KI',
				'CORS für die App',
				'fail',
				`HTTP ${res.status}, erlaubt: ${allowed ?? 'niemand'}. Andere Domain? Secret ALLOWED_ORIGINS setzen`
			);
	}

	const anonym = await http(endpoint, {
		method: 'POST',
		headers: { apikey: PUBLISHABLE_KEY },
		body: { url: 'https://www.instagram.com/p/Verbindungstest/', text: 'Test' }
	});
	if (anonym.status === 401 && anonym.json?.code === 'anmeldung')
		report('KI', 'Schutz ohne Anmeldung', 'ok', 'lehnt Aufrufe ohne Anmeldung ab (401)');
	else
		report(
			'KI',
			'Schutz ohne Anmeldung',
			'fail',
			`erwartet 401, erhalten HTTP ${anonym.status}${anonym.json?.code ? ` (${String(anonym.json.code)})` : ''}`
		);
}

/**
 * Wie liefen die letzten KI-Aufrufe? Liest Zählwerte aus `extraction_log` und die Logs der
 * Edge Function. Die Action-Logs sind öffentlich: Es werden nur Status, Fehlerart und gekürzte
 * Fehlerzeilen ausgegeben, nie Post-Text, Bilder oder Nutzer.
 */
async function checkKiProtokoll() {
	const sql = `select count(*)::int as gesamt, (count(*) filter (where ok))::int as ok,
  coalesce((select json_agg(x) from (
     select to_char(created_at at time zone 'Europe/Berlin', 'DD.MM. HH24:MI') as zeit, ok,
            input_tokens, output_tokens
     from public.extraction_log order by created_at desc limit 5) x), '[]'::json) as letzte
from public.extraction_log where created_at > now() - interval '7 days'`;
	const res = await supabaseCli(['db', 'query', `--remote=${REF}`, '--read-only'], [sql]);
	if (!res.ok) {
		report('KI', 'Aufrufe (7 Tage)', 'warn', `nicht lesbar: ${res.error}`);
	} else {
		const row = rowsOf(res.data)[0] ?? {};
		const gesamt = Number(row.gesamt ?? 0);
		const ok = Number(row.ok ?? 0);
		/** @type {Array<{ zeit: string, ok: boolean, input_tokens: number | null, output_tokens: number | null }>} */
		const letzte = /** @type {any} */ (parseMaybeJson(row.letzte)) ?? [];
		const liste = letzte
			.map(
				(l) =>
					`${l.zeit} ${l.ok ? 'ok' : 'Fehler'} (${l.input_tokens ?? '–'}/${l.output_tokens ?? '–'} Tokens)`
			)
			.join('; ');
		report(
			'KI',
			'Aufrufe (7 Tage)',
			gesamt > 0 && ok === 0 ? 'warn' : 'info',
			`${gesamt} Aufrufe, ${ok} erfolgreich${liste ? `. Zuletzt: ${liste}` : ''}`
		);
	}

	const edge = await logEintraege('function-edge', []);
	if (!edge.ok) {
		report('KI', 'HTTP-Status (24 h)', 'warn', `Logs nicht lesbar: ${edge.error}`);
	} else {
		const aufrufe = edge.eintraege.filter((e) => !e.methode || e.methode === 'POST').slice(0, 10);
		report(
			'KI',
			'HTTP-Status (24 h)',
			'info',
			aufrufe.length
				? aufrufe.map((e) => `${e.zeit} ${e.status ?? '?'}`).join('; ')
				: `keine Aufrufe${edge.felder ? ` (Felder: ${edge.felder})` : ''}`
		);
	}

	const fn = await logEintraege('functions', ['--level', 'error', '--level', 'warn']);
	if (!fn.ok) {
		report('KI', 'Fehler der Function (24 h)', 'warn', `Logs nicht lesbar: ${fn.error}`);
	} else if (fn.eintraege.length === 0) {
		report(
			'KI',
			'Fehler der Function (24 h)',
			'ok',
			`keine${fn.felder ? ` (Felder: ${fn.felder})` : ''}`
		);
	} else {
		for (const e of fn.eintraege.slice(0, 8)) {
			// Nur der Anfang der Zeile: Fehlerart und Status, keine Inhalte aus dem Post.
			report('KI', `Function ${e.zeit}`, 'warn', `${e.level ?? '?'}: ${e.text.slice(0, 160)}`);
		}
	}
}

/**
 * Liest gehostete Logs der letzten 24 h über die Supabase-CLI (`supabase logs`).
 * @param {string} service z. B. `functions` oder `function-edge`
 * @param {string[]} flags zusätzliche Filter
 */
async function logEintraege(service, flags) {
	const res = await supabaseCli([
		'logs',
		`--remote=${REF}`,
		'--service',
		service,
		'--since',
		'24h',
		'--limit',
		'30',
		...flags
	]);
	if (!res.ok) return { ok: false, error: res.error, eintraege: [], felder: '' };
	const data = res.data;
	/** @type {any[]} */
	const records = Array.isArray(data)
		? data
		: (['records', 'rows', 'logs', 'result', 'data', 'entries']
				.map((k) => data?.[k])
				.find((v) => Array.isArray(v)) ?? []);
	/** @param {any} r @param {string[]} keys */
	const feld = (r, keys) => {
		for (const k of keys) {
			for (const quelle of [
				r,
				r?.log_attributes,
				r?.attributes,
				r?.metadata,
				r?.response,
				r?.request
			]) {
				const wert = quelle?.[k];
				if (wert !== undefined && wert !== null && typeof wert !== 'object') return wert;
			}
		}
		return undefined;
	};
	const eintraege = records.map((r) => ({
		zeit: zeitBerlin(feld(r, ['timestamp', 'time', 'ts'])),
		level: /** @type {string | undefined} */ (feld(r, ['level', 'severity'])),
		status: feld(r, ['status_code', 'status']),
		methode: /** @type {string | undefined} */ (feld(r, ['method'])),
		text: String(feld(r, ['event_message', 'message', 'msg']) ?? '')
			.replace(/\s+/g, ' ')
			.trim()
	}));
	// Nur Feldnamen, nie Werte: hilft, falls die CLI ihr Format ändert.
	const felder =
		records.length === 0
			? Object.keys(data ?? {}).join(',')
			: Object.keys(records[0] ?? {}).join(',');
	return { ok: true, error: '', eintraege, felder: eintraege.length ? '' : felder };
}

/** @param {unknown} wert Zeitstempel der Supabase-Logs (Mikrosekunden, Millisekunden oder ISO) */
function zeitBerlin(wert) {
	let datum = new Date(NaN);
	if (typeof wert === 'number' || (typeof wert === 'string' && /^\d+$/.test(wert))) {
		const n = Number(wert);
		datum = new Date(n > 1e14 ? n / 1000 : n);
	} else if (typeof wert === 'string') {
		datum = new Date(wert);
	}
	if (Number.isNaN(datum.getTime())) return '?';
	return datum.toLocaleString('de-DE', {
		timeZone: 'Europe/Berlin',
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit'
	});
}

/**
 * Prüft die ausgelieferte App: Startseite, SPA-Fallback und ob der Build die richtige Supabase nutzt.
 * @param {string} site
 * @param {boolean} strict Fehler statt Hinweis, wenn die Seite nicht erreichbar ist
 */
async function checkWebsite(site, strict) {
	const base = site.replace(/\/+$/, '');
	const home = await http(`${base}/`);
	if (home.status !== 200 || !home.text.includes('_app/')) {
		report(
			'Website',
			'Startseite',
			strict ? 'fail' : 'warn',
			`${base}: HTTP ${home.status}${strict ? '' : ' (noch kein Deploy?)'}`
		);
		return;
	}
	report('Website', 'Startseite', 'ok', `${base} liefert die App`);

	const login = await http(`${base}/login`);
	if (login.status === 200)
		report('Website', 'Unterseiten (SPA-Fallback)', 'ok', '/login liefert 200');
	else
		report('Website', 'Unterseiten (SPA-Fallback)', 'fail', `/login liefert HTTP ${login.status}`);

	// JavaScript der App durchsuchen: Ist die Supabase-Adresse aus dem Build drin?
	// Direkt nach einem Deploy liefert Cloudflare kurz noch alte oder fehlende Dateien aus,
	// deshalb dann mehrmals versuchen.
	const expectedHost = SUPABASE_URL ? new URL(SUPABASE_URL).host : '';
	const versuche = strict ? 5 : 1;
	let scan = await scanBundle(base, expectedHost);
	for (let i = 1; i < versuche && !scan.foundExpected; i++) {
		await new Promise((resolve) => setTimeout(resolve, 15_000));
		scan = await scanBundle(base, expectedHost);
	}
	const info = `${scan.scanned} Dateien durchsucht${scan.failed ? `, ${scan.failed} nicht abrufbar` : ''}`;
	if (scan.foundExpected) report('Website', 'Supabase im Build', 'ok', `${expectedHost} (${info})`);
	else if (scan.foundLocal)
		report(
			'Website',
			'Supabase im Build',
			'fail',
			'Build nutzt die lokale Supabase: Variablen in GitHub prüfen'
		);
	else
		report(
			'Website',
			'Supabase im Build',
			'fail',
			`${expectedHost || 'Supabase-Adresse'} nicht im App-Code gefunden (${info}, ${versuche} Versuch${versuche > 1 ? 'e' : ''})`
		);

	await checkPwa(base, home.text, strict);
}

/**
 * Installierbare App: Manifest mit Teilen-Ziel, Icons, Service Worker und die Weiterleitung von
 * /teilen, falls der Service Worker im Browser fehlt (cloudflare/worker.js).
 * @param {string} base
 * @param {string} startseite HTML der Startseite
 * @param {boolean} strict
 */
async function checkPwa(base, startseite, strict) {
	// Vor dem ersten Deploy von Phase 4 fehlt das alles noch: dann nur Warnungen.
	const schwer = strict ? 'fail' : 'warn';

	const manifest = await http(`${base}/manifest.webmanifest`);
	const m = manifest.json;
	if (manifest.status !== 200 || !m) {
		report('Website', 'App-Manifest', schwer, `/manifest.webmanifest: HTTP ${manifest.status}`);
	} else {
		const fehlt = [];
		if (!startseite.includes('rel="manifest"')) fehlt.push('Link in der Startseite');
		if (m.display !== 'standalone') fehlt.push('display standalone');
		if (m.share_target?.action !== '/teilen' || m.share_target?.method !== 'POST')
			fehlt.push('share_target POST /teilen');
		const icons = Array.isArray(m.icons) ? m.icons : [];
		const kaputt = [];
		for (const icon of icons) {
			const res = await fetch(new URL(icon.src, `${base}/`), {
				signal: AbortSignal.timeout(20_000)
			});
			if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) kaputt.push(icon.src);
		}
		if (icons.length < 2) fehlt.push('Icons');
		if (kaputt.length) fehlt.push(`Icons nicht abrufbar: ${kaputt.join(', ')}`);
		if (fehlt.length)
			report('Website', 'App-Manifest', 'fail', `Fehlt oder falsch: ${fehlt.join('; ')}`);
		else
			report(
				'Website',
				'App-Manifest',
				'ok',
				`${m.name}, ${icons.length} Icons, Teilen-Ziel ${m.share_target.action}`
			);
	}

	const sw = await http(`${base}/service-worker.js`);
	if (sw.status === 200 && sw.text.includes('radar-app-') && sw.text.includes('/teilen'))
		report('Website', 'Service Worker', 'ok', 'Offline-Cache und Teilen-Ziel vorhanden');
	else report('Website', 'Service Worker', schwer, `/service-worker.js: HTTP ${sw.status}`);

	// Ohne Service Worker landet das Geteilte bei Cloudflare; dort soll es nach /neu weitergehen.
	const form = new FormData();
	form.set('text', 'Verbindungstest');
	const teilen = await fetch(`${base}/teilen`, {
		method: 'POST',
		body: form,
		redirect: 'manual',
		signal: AbortSignal.timeout(20_000)
	});
	const ziel = teilen.headers.get('location') ?? '';
	if (teilen.status === 303 && ziel.endsWith('/neu?geteilt=fehler'))
		report('Website', 'Teilen ohne Service Worker', 'ok', 'POST /teilen leitet zu /neu weiter');
	else
		report(
			'Website',
			'Teilen ohne Service Worker',
			schwer,
			`POST /teilen liefert HTTP ${teilen.status}${ziel ? ` → ${ziel}` : ''} (cloudflare/worker.js deployt?)`
		);
}

/**
 * Folgt den JavaScript-Importen ab der Startseite und sucht die Supabase-Adresse.
 * @param {string} base
 * @param {string} expectedHost
 */
async function scanBundle(base, expectedHost) {
	const home = await http(`${base}/?verbindungstest=${Date.now()}`);
	const queue = [...home.text.matchAll(/["']((?:\.{0,2}\/)?_app\/[^"'\s]+?\.js)["']/g)].map(
		(m) => new URL(m[1], `${base}/`).href
	);
	const seen = new Set(queue);
	let foundExpected = false;
	let foundLocal = false;
	let scanned = 0;
	let failed = 0;
	while (queue.length > 0 && scanned < 150 && !foundExpected) {
		const url = /** @type {string} */ (queue.shift());
		const res = await http(url);
		scanned += 1;
		if (!res.ok) {
			failed += 1;
			continue;
		}
		if (expectedHost && res.text.includes(expectedHost)) foundExpected = true;
		if (res.text.includes('127.0.0.1:54321')) foundLocal = true;
		for (const m of res.text.matchAll(/["'](\.{1,2}\/[^"'\s]+?\.js)["']/g)) {
			const next = new URL(m[1], url).href;
			if (!seen.has(next)) {
				seen.add(next);
				queue.push(next);
			}
		}
	}
	return { foundExpected, foundLocal, scanned, failed };
}

// ---------------------------------------------------------------------------

async function main() {
	if (NUR_WEBSITE) {
		await guarded('Website', () => checkWebsite(NUR_WEBSITE, true));
		return;
	}
	if (!checkConfig()) return;

	const projectOk = await guarded('Supabase', checkSupabaseProject);
	const authUrls = projectOk ? await guarded('Auth', checkAuthConfig) : null;
	await guarded('Supabase', checkPublishableKey);
	const pending = await guarded('Datenbank', checkMigrations);
	if (pending === 0) await guarded('Datenbank', checkDatabaseState);
	if (MAILTEST) await guarded('Mail', checkMail);

	const appUrl = await guarded('Cloudflare', checkCloudflare);
	await guarded('Cloudflare', checkGitBuilds);
	if (appUrl && authUrls) checkAuthUrls(appUrl, authUrls);
	if (projectOk) await guarded('KI', () => checkEdgeFunctions(appUrl));
	if (projectOk) await guarded('KI', checkKiProtokoll);

	const site = appUrl ?? authUrls?.site ?? null;
	if (site) await guarded('Website', () => checkWebsite(site, NACH_DEPLOY));
	else report('Website', 'Adresse', 'warn', 'unbekannt');
}

await main().catch((err) =>
	report('Skript', 'Abbruch', 'fail', err instanceof Error ? err.message : err)
);
finish();
