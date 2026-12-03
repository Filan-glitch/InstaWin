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
		.describe('Vollständiger Link zu den Teilnahmebedingungen, null wenn keiner sichtbar ist'),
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

/** Vollständiger http(s)-Link mit höchstens 500 Zeichen, sonst `null`. */
export function gueltigeUrl(value: string | null | undefined): string | null {
	const t = value?.trim();
	if (!t || t.length > 500) return null;
	try {
		const url = new URL(t);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/** Bringt die Antwort der KI in eine Form, die Formular und Datenbank-Constraints sicher einhält. */
export function normalisiere(roh: GiveawayExtraction): Extraktion {
	const unsicher = new Set(roh.unsichere_felder);

	const ende = gueltigesEnde(roh.ende);
	if (roh.ende && !ende) unsicher.add('ende');

	const tbUrl = gueltigeUrl(roh.teilnahmebedingungen_url);
	if (roh.teilnahmebedingungen_url && !tbUrl) unsicher.add('teilnahmebedingungen_url');

	let minAlter = roh.min_alter;
	if (minAlter !== null && (!Number.isInteger(minAlter) || minAlter < 0 || minAlter > 99)) {
		minAlter = null;
		unsicher.add('min_alter');
	}

	const warnungen = [
		...new Set(roh.warnungen.map((w) => text(w, 200)).filter((w): w is string => !!w))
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
