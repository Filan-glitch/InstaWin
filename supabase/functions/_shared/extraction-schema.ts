// Was die KI aus einem Gewinnspiel-Post liest. Gilt für die Edge Function `extract` und die App.
//
// Zwei Stufen: `GiveawayExtraction` ist das Schema für Claude (Structured Outputs) und daher
// bewusst locker (keine Längen- oder Zahlengrenzen, die das Modell verletzen könnte). Danach
// bringt `normalisiere()` das Ergebnis in die Form, die das Formular und die Datenbank erwarten.
import { z } from 'zod';
import { AUFGABEN, REGIONEN, type Aufgabe, type Region } from './regions.ts';

/** Grenzen für die Anfrage an die Edge Function `extract`. */
export const MAX_POSTTEXT = 5000;
export const MAX_SCREENSHOTS = 3;

/** Regionen, die die KI vergeben darf. „unbekannt“ bleibt der Handeingabe vorbehalten. */
export const KI_REGIONEN = REGIONEN.filter(
	(r): r is Exclude<Region, 'unbekannt'> => r !== 'unbekannt'
);

/** Felder, die die KI als unsicher markieren kann. */
export const UNSICHERE_FELDER = [
	'veranstalter',
	'gewinn',
	'ende',
	'regionen',
	'min_alter',
	'aufgaben',
	'teilnahmebedingungen_url'
] as const;
export type UnsicheresFeld = (typeof UNSICHERE_FELDER)[number];

export const GiveawayExtraction = z.object({
	ist_gewinnspiel: z.boolean().describe('false, wenn der Post kein Gewinnspiel ist'),
	veranstalter: z
		.string()
		.nullable()
		.describe('Instagram-Name des Veranstalters mit @, sonst Markenname; null wenn unbekannt'),
	gewinn: z.string().nullable().describe('Was es zu gewinnen gibt, kurz auf Deutsch'),
	ende: z
		.string()
		.nullable()
		.describe('Teilnahmeschluss in deutscher Zeit im Format YYYY-MM-DDTHH:MM, null wenn unbekannt'),
	ende_unsicher: z
		.boolean()
		.describe('true, wenn das Ende erschlossen, relativ oder mehrdeutig angegeben ist'),
	regionen: z
		.array(z.enum(KI_REGIONEN))
		.describe('Wo man teilnehmen darf; leer, wenn der Post nichts dazu sagt'),
	min_alter: z.number().nullable().describe('Mindestalter in Jahren, null wenn keins'),
	aufgaben: z.array(z.enum(AUFGABEN)).describe('Was man für die Teilnahme tun muss'),
	teilnahmebedingungen_url: z
		.string()
		.nullable()
		.describe(
			'Link zu den Teilnahmebedingungen, auch ohne https:// (z. B. www.marke.de/tb); null wenn keiner sichtbar ist'
		),
	teilnahmebedingungen_hinweis: z
		.string()
		.nullable()
		.describe(
			'Kurzer Hinweis auf Deutsch, wo die Teilnahmebedingungen laut Post stehen, wenn kein Link dasteht, z. B. „Teilnahmebedingungen über den Link in der Bio“; sonst null'
		),
	warnungen: z
		.array(z.string())
		.describe('Kurze Hinweise auf Deutsch, z. B. Kauf nötig oder Fake-Verdacht'),
	unsichere_felder: z
		.array(z.enum(UNSICHERE_FELDER))
		.describe('Felder, die geraten oder nicht eindeutig lesbar sind')
});
export type GiveawayExtraction = z.infer<typeof GiveawayExtraction>;

/** Bereinigtes Ergebnis, so wie die Edge Function es an die App zurückgibt. */
export interface Extraktion {
	ist_gewinnspiel: boolean;
	veranstalter: string | null;
	gewinn: string | null;
	/** `YYYY-MM-DDTHH:MM` in deutscher Zeit, passt direkt in ein `datetime-local`-Feld. */
	ende: string | null;
	ende_unsicher: boolean;
	regionen: Region[];
	min_alter: number | null;
	aufgaben: Aufgabe[];
	teilnahmebedingungen_url: string | null;
	warnungen: string[];
	unsichere_felder: UnsicheresFeld[];
}

/** Ob die Edge Function die Teilnahmebedingungen lesen konnte. */
export type TbStatus =
	| {
			gelesen: true;
			/** Der Link kam aus dem Post, nicht vom Nutzer. */
			gefunden: boolean;
	  }
	| {
			gelesen: false;
			gefunden: boolean;
			/** Kurz und kleingeschrieben, z. B. „die Seite ist nicht erreichbar“. */
			grund: string;
	  };

const ENDE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function text(value: string | null, max: number): string | null {
	const t = value?.replace(/\s+/g, ' ').trim() ?? '';
	if (!t) return null;
	return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function gueltigesEnde(value: string | null): string | null {
	const m = value?.trim().match(ENDE);
	if (!m) return null;
	const [, jahr, monat, tag, stunde, minute] = m.map(Number);
	const datum = new Date(Date.UTC(jahr, monat - 1, tag, stunde, minute));
	const passt =
		datum.getUTCFullYear() === jahr &&
		datum.getUTCMonth() === monat - 1 &&
		datum.getUTCDate() === tag &&
		stunde < 24 &&
		minute < 60;
	return passt ? m[0] : null;
}

const MIT_SCHEMA = /^[a-z][a-z\d+.-]*:\/\//i;
const DOMAIN = /^([a-z\d-]+\.)+[a-z][a-z\d-]+$/i;

/**
 * http(s)-Link mit höchstens 500 Zeichen, sonst `null`. In Posts stehen Links oft ohne Schema
 * („www.marke.de/tb“, „marke.de/tb“); dann wird `https://` ergänzt, sofern es nach einer Domain aussieht.
 */
export function gueltigeUrl(value: string | null | undefined): string | null {
	let t = value?.trim();
	if (!t || t.length > 500) return null;
	const ohneSchema = !MIT_SCHEMA.test(t);
	if (ohneSchema) t = `https://${t.replace(/^\/\//, '').replace(/[.,;:!?]+$/, '')}`;
	try {
		const url = new URL(t);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		// Ohne Schema nur echte Domains: „Teilnahmebedingungen“ oder „mailto:a@b.de“ sind keine Links.
		if (ohneSchema && (url.username || url.password || !DOMAIN.test(url.hostname))) return null;
		return url.href.length <= 500 ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Bringt die Antwort der KI in eine Form, die Formular und Datenbank-Constraints sicher einhält.
 * `festerTbLink` ist ein Link zu den Teilnahmebedingungen, der schon feststeht (vom Nutzer
 * eingetragen oder bereits geladen); er gilt dann statt dem, was die KI nennt.
 */
export function normalisiere(
	roh: GiveawayExtraction,
	festerTbLink: string | null = null
): Extraktion {
	const unsicher = new Set(roh.unsichere_felder);

	const ende = gueltigesEnde(roh.ende);
	if (roh.ende && !ende) unsicher.add('ende');

	const tbUrl = festerTbLink ?? gueltigeUrl(roh.teilnahmebedingungen_url);
	if (festerTbLink) unsicher.delete('teilnahmebedingungen_url');
	else if (roh.teilnahmebedingungen_url && !tbUrl) unsicher.add('teilnahmebedingungen_url');

	// „Teilnahmebedingungen über den Link in der Bio“: als Hinweis behalten und das Feld markieren,
	// damit jemand den Link von Hand nachträgt.
	const tbHinweis = tbUrl ? null : text(roh.teilnahmebedingungen_hinweis, 200);
	if (tbHinweis) unsicher.add('teilnahmebedingungen_url');

	let minAlter = roh.min_alter;
	if (minAlter !== null && (!Number.isInteger(minAlter) || minAlter < 0 || minAlter > 99)) {
		minAlter = null;
		unsicher.add('min_alter');
	}

	const warnungen = [
		...new Set(
			[tbHinweis, ...roh.warnungen.map((w) => text(w, 200))].filter((w): w is string => !!w)
		)
	].slice(0, 10);

	return {
		ist_gewinnspiel: roh.ist_gewinnspiel,
		veranstalter: text(roh.veranstalter, 100),
		gewinn: text(roh.gewinn, 300),
		ende,
		ende_unsicher: ende ? roh.ende_unsicher : false,
		regionen: [...new Set(roh.regionen)],
		min_alter: minAlter,
		aufgaben: [...new Set(roh.aufgaben)],
		teilnahmebedingungen_url: tbUrl,
		warnungen,
		unsichere_felder: UNSICHERE_FELDER.filter((f) => unsicher.has(f))
	};
}
