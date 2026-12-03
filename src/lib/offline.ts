// Letzter geladener Stand (Gruppen, Liste, Profil) im Gerät, damit die App ohne Internet etwas
// zeigt. Liegt im localStorage, gehört immer zu einer Person und wird beim Abmelden gelöscht.
import { ZEITZONE } from './time';

const PREFIX = 'radar.stand.';
/** Hochzählen, wenn sich die Form der Daten ändert; alte Stände werden dann ignoriert. */
const FORMAT = 1;

interface Gespeichert<T> {
	format: number;
	userId: string;
	zeit: number;
	daten: T;
}

export interface Stand<T> {
	daten: T;
	/** Zeitpunkt des Speicherns in ms */
	zeit: number;
}

export function merke<T>(name: string, userId: string, daten: T, zeit = Date.now()): void {
	const eintrag: Gespeichert<T> = { format: FORMAT, userId, zeit, daten };
	try {
		localStorage.setItem(PREFIX + name, JSON.stringify(eintrag));
	} catch {
		// Speicher voll oder gesperrt (privater Modus): dann eben ohne Offline-Stand.
	}
}

export function erinnere<T>(name: string, userId: string): Stand<T> | null {
	try {
		const roh = localStorage.getItem(PREFIX + name);
		if (!roh) return null;
		const eintrag = JSON.parse(roh) as Gespeichert<T>;
		if (eintrag.format !== FORMAT || eintrag.userId !== userId) return null;
		return { daten: eintrag.daten, zeit: eintrag.zeit };
	} catch {
		return null;
	}
}

/** Löscht alle gespeicherten Stände, z. B. beim Abmelden. */
export function vergissAlles(): void {
	try {
		for (const key of Object.keys(localStorage)) {
			if (key.startsWith(PREFIX)) localStorage.removeItem(key);
		}
	} catch {
		// Kein Speicher: nichts zu löschen.
	}
}

/**
 * `true`, wenn eine Anfrage nur am fehlenden Netz scheiterte und nicht am Server.
 * Meldungen je Browser: Chrome „Failed to fetch“, Safari „Load failed“, Firefox „NetworkError …“.
 */
export function istNetzfehler(error: unknown): boolean {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
	const meldung =
		error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
	return /failed to fetch|load failed|networkerror|network request failed/i.test(meldung);
}

const standFormat = new Intl.DateTimeFormat('de-DE', {
	timeZone: ZEITZONE,
	day: 'numeric',
	month: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

/** z. B. „3.12., 14:32 Uhr“ (deutsche Zeit) */
export function formatStand(zeit: number): string {
	return `${standFormat.format(new Date(zeit))} Uhr`;
}
