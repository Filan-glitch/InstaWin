// Was aus dem Teilen-Menü, einem Link (/neu?url=…&text=…) oder der Zwischenablage kommt,
// für das Formular aufbereiten. Geteilte Screenshots legt der Service Worker kurz im Cache ab
// (src/service-worker/index.ts); `holeGeteiltes` holt sie dort ab und räumt auf.
import { MAX_POSTTEXT } from '#shared/extraction-schema.ts';
import { findInstagramLink, type InstagramLink } from '#shared/instagram.ts';

export interface Geteilt {
	title?: string | null;
	text?: string | null;
	url?: string | null;
}

export interface Aufbereitet {
	link: InstagramLink | null;
	/** Bereinigter Instagram-Link, sonst die geteilte URL, wie sie kam. */
	url: string;
	/** Geteilter Text ohne Links, wenn er nach einer Beschreibung aussieht, sonst leer. */
	posttext: string;
}

/** Kürzere Texte sind meist nur ein Begleitsatz wie „Schau mal“, keine Beschreibung. */
const MIN_POSTTEXT = 20;

export function bereiteAuf(geteilt: Geteilt): Aufbereitet {
	const link = findInstagramLink(geteilt.url, geteilt.text, geteilt.title);
	// Android teilt oft Beschreibung und Link zusammen im Feld `text`.
	const text = (geteilt.text ?? '').replace(/https?:\/\/\S+/g, '').trim();
	return {
		link,
		url: link?.url ?? geteilt.url?.trim() ?? '',
		posttext: text.length >= MIN_POSTTEXT ? text.slice(0, MAX_POSTTEXT) : ''
	};
}

/** Name des Caches im Service Worker (dort gleich benannt). */
export const GETEILT_CACHE = 'radar-geteilt';
const ID = /^[0-9a-f-]{36}$/;

export interface GeteiltesPaket extends Geteilt {
	bilder: File[];
	/** Bilder, die der Service Worker gar nicht erst gespeichert hat. */
	weitereBilder: number;
}

interface GespeicherteDaten {
	title?: string;
	text?: string;
	url?: string;
	bilder?: number;
	weitereBilder?: number;
}

/**
 * Holt, was der Service Worker unter dieser ID abgelegt hat, und löscht es danach.
 * `null`, wenn nichts (mehr) da ist.
 */
export async function holeGeteiltes(id: string): Promise<GeteiltesPaket | null> {
	if (!ID.test(id) || typeof caches === 'undefined') return null;
	const cache = await caches.open(GETEILT_CACHE);
	const meta = await cache.match(`/geteilt/${id}`);
	if (!meta) return null;
	const daten = (await meta.json()) as GespeicherteDaten;
	const bilder: File[] = [];
	for (let i = 0; i < (daten.bilder ?? 0); i++) {
		const antwort = await cache.match(`/geteilt/${id}/${i}`);
		if (!antwort) continue;
		const blob = await antwort.blob();
		bilder.push(new File([blob], `Geteiltes Bild ${i + 1}`, { type: blob.type }));
	}
	await caches.delete(GETEILT_CACHE);
	return {
		title: daten.title ?? null,
		text: daten.text ?? null,
		url: daten.url ?? null,
		bilder,
		weitereBilder: daten.weitereBilder ?? 0
	};
}
