// Aufruf der Edge Function `extract`: Link, Post-Text und Screenshots rein, Formularvorschlag raus.
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Extraktion } from '#shared/extraction-schema.ts';
import { supabase } from './supabase';

export interface ExtractAnfrage {
	/** Fehlt, wenn nur Screenshots da sind; der Link kommt dann vor dem Speichern dazu. */
	url?: string;
	text?: string;
	bilder?: Array<{ media_type: string; data: string }>;
}

export type ExtractErgebnis =
	{ ok: true; daten: Extraktion } | { ok: false; fehler: string; code: string | null };

const ALLGEMEIN = 'Die KI ist gerade nicht erreichbar. Bitte von Hand ausfüllen.';

export async function liesAus(anfrage: ExtractAnfrage): Promise<ExtractErgebnis> {
	const antwort = await supabase.functions.invoke<{ daten: Extraktion }>('extract', {
		body: anfrage
	});
	const error: unknown = antwort.error;
	if (!error && antwort.data?.daten) return { ok: true, daten: antwort.data.daten };

	if (error instanceof FunctionsHttpError) {
		try {
			const body = (await (error.context as Response).json()) as {
				fehler?: string;
				code?: string;
			};
			return { ok: false, fehler: body.fehler ?? ALLGEMEIN, code: body.code ?? null };
		} catch {
			// Keine JSON-Antwort, z. B. vom Gateway.
		}
	}
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		return { ok: false, fehler: 'Keine Internetverbindung.', code: null };
	}
	return { ok: false, fehler: ALLGEMEIN, code: null };
}
