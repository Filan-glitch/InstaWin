// Formular für Gewinnspiele: Eingaben prüfen und in einen Datensatz für die Datenbank umwandeln.
// Phase 3 füllt dasselbe Formular mit dem Ergebnis der KI vor.
import { z } from 'zod';
import { findInstagramLink } from '#shared/instagram.ts';
import { gueltigeUrl, type Extraktion, type UnsicheresFeld } from '#shared/extraction-schema.ts';
import { AUFGABEN, REGIONEN, type Aufgabe, type Region } from '#shared/regions.ts';
import { ausEingabe, zuEingabe } from './time';
import type { Giveaway } from './list';
import type { GiveawayInput } from './giveaways.svelte';

/** Rohwerte des Formulars, so wie die Eingabefelder sie liefern. */
export interface FormWerte {
	url: string;
	veranstalter: string;
	gewinn: string;
	/** `datetime-local` in deutscher Zeit, leer = unbekannt */
	ende: string;
	endeUnsicher: boolean;
	regionen: Region[];
	/** leer = keine Altersgrenze */
	minAlter: string;
	aufgaben: Aufgabe[];
	teilnahmebedingungen: string;
	/** eine Warnung pro Zeile */
	warnungen: string;
}

export type FormFehler = Partial<Record<keyof FormWerte, string>>;
/** Felder, die nach der KI-Vorbefüllung geprüft werden sollten. */
export type Markierung = Partial<Record<keyof FormWerte, boolean>>;

export type PruefErgebnis = { ok: true; daten: GiveawayInput } | { ok: false; fehler: FormFehler };

/** Meldung, wenn im Feld für die Teilnahmebedingungen kein Link steht. */
export const TB_FEHLER = 'Das ist kein Link, z. B. www.marke.de/teilnahmebedingungen.';

export function leereWerte(url = ''): FormWerte {
	return {
		url,
		veranstalter: '',
		gewinn: '',
		ende: '',
		endeUnsicher: false,
		regionen: [],
		minAlter: '',
		aufgaben: [],
		teilnahmebedingungen: '',
		warnungen: ''
	};
}

export function werteAus(g: Giveaway): FormWerte {
	return {
		url: g.url,
		veranstalter: g.veranstalter ?? '',
		gewinn: g.gewinn ?? '',
		ende: zuEingabe(g.ends_at),
		endeUnsicher: g.ends_at_unsicher,
		regionen: g.regionen.filter((r): r is Region => (REGIONEN as readonly string[]).includes(r)),
		minAlter: g.min_alter == null ? '' : String(g.min_alter),
		aufgaben: g.aufgaben.filter((a): a is Aufgabe => (AUFGABEN as readonly string[]).includes(a)),
		teilnahmebedingungen: g.teilnahmebedingungen_url ?? '',
		warnungen: g.warnungen.join('\n')
	};
}

const FELD_VON: Record<UnsicheresFeld, keyof FormWerte> = {
	veranstalter: 'veranstalter',
	gewinn: 'gewinn',
	ende: 'ende',
	regionen: 'regionen',
	min_alter: 'minAlter',
	aufgaben: 'aufgaben',
	teilnahmebedingungen_url: 'teilnahmebedingungen'
};

/**
 * Übernimmt das Ergebnis der KI ins Formular. Der Link zum Post bleibt, wie er ist, ebenso ein
 * selbst eingetragener Link zu den Teilnahmebedingungen.
 */
export function werteAusExtraktion(
	e: Extraktion,
	url: string,
	teilnahmebedingungen = ''
): FormWerte {
	return {
		url,
		veranstalter: e.veranstalter ?? '',
		gewinn: e.gewinn ?? '',
		ende: e.ende ?? '',
		endeUnsicher: e.ende_unsicher,
		regionen: e.regionen,
		minAlter: e.min_alter == null ? '' : String(e.min_alter),
		aufgaben: e.aufgaben,
		teilnahmebedingungen: teilnahmebedingungen.trim() || (e.teilnahmebedingungen_url ?? ''),
		warnungen: e.warnungen.join('\n')
	};
}

/**
 * Gelb markiert werden Felder, die die KI selbst als unsicher meldet, ein unsicheres Enddatum
 * und die wichtigsten Felder, wenn sie leer geblieben sind. Fehlendes Mindestalter oder fehlende
 * Teilnahmebedingungen sind normal und werden nicht markiert.
 */
export function markierungAus(e: Extraktion): Markierung {
	const markiert: Markierung = {};
	for (const feld of e.unsichere_felder) markiert[FELD_VON[feld]] = true;
	if (e.ende_unsicher || !e.ende) markiert.ende = true;
	if (!e.gewinn) markiert.gewinn = true;
	if (!e.veranstalter) markiert.veranstalter = true;
	if (e.regionen.length === 0) markiert.regionen = true;
	if (e.aufgaben.length === 0) markiert.aufgaben = true;
	return markiert;
}

const schema = z.object({
	url: z
		.string()
		.trim()
		.min(1, 'Bitte den Link zum Instagram-Post einfügen.')
		.transform((value, ctx) => {
			const link = findInstagramLink(value);
			if (!link) {
				ctx.addIssue({
					code: 'custom',
					message: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.'
				});
				return z.NEVER;
			}
			return link;
		}),
	veranstalter: z.string().trim().max(100, 'Höchstens 100 Zeichen.'),
	gewinn: z
		.string()
		.trim()
		.min(1, 'Pflichtfeld: Trag kurz ein, was es zu gewinnen gibt.')
		.max(300, 'Höchstens 300 Zeichen.'),
	ende: z
		.string()
		.trim()
		.transform((value, ctx) => {
			if (!value) return null;
			const iso = ausEingabe(value);
			if (!iso) {
				ctx.addIssue({ code: 'custom', message: 'Bitte Datum und Uhrzeit angeben.' });
				return z.NEVER;
			}
			return iso;
		}),
	endeUnsicher: z.boolean(),
	regionen: z.array(z.enum(REGIONEN)),
	minAlter: z
		.string()
		.trim()
		.transform((value, ctx) => {
			if (!value) return null;
			const zahl = Number(value);
			if (!Number.isInteger(zahl) || zahl < 0 || zahl > 99) {
				ctx.addIssue({ code: 'custom', message: 'Bitte ein Alter zwischen 0 und 99 angeben.' });
				return z.NEVER;
			}
			return zahl;
		}),
	aufgaben: z.array(z.enum(AUFGABEN)),
	teilnahmebedingungen: z
		.string()
		.trim()
		.max(500, 'Der Link ist zu lang.')
		.transform((value, ctx) => {
			if (!value) return null;
			// Ergänzt https://, wenn nur „www.marke.de/tb“ dasteht.
			const url = gueltigeUrl(value);
			if (url) return url;
			ctx.addIssue({ code: 'custom', message: TB_FEHLER });
			return z.NEVER;
		}),
	warnungen: z
		.string()
		.transform((value) =>
			value
				.split('\n')
				.map((zeile) => zeile.trim())
				.filter(Boolean)
		)
		.pipe(
			z.array(z.string().max(200, 'Eine Warnung ist zu lang.')).max(10, 'Höchstens 10 Warnungen.')
		)
});

export function pruefe(werte: FormWerte): PruefErgebnis {
	const result = schema.safeParse(werte);
	if (!result.success) {
		const fehler: FormFehler = {};
		for (const issue of result.error.issues) {
			const feld = issue.path[0] as keyof FormWerte | undefined;
			if (feld && !fehler[feld]) fehler[feld] = issue.message;
		}
		return { ok: false, fehler };
	}
	const w = result.data;
	return {
		ok: true,
		daten: {
			url: w.url.url,
			shortcode: w.url.shortcode,
			veranstalter: w.veranstalter || null,
			gewinn: w.gewinn,
			ends_at: w.ende,
			ends_at_unsicher: w.ende ? w.endeUnsicher : false,
			regionen: [...new Set(w.regionen)],
			min_alter: w.minAlter,
			aufgaben: [...new Set(w.aufgaben)],
			teilnahmebedingungen_url: w.teilnahmebedingungen,
			warnungen: w.warnungen
		}
	};
}
