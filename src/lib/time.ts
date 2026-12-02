// Datum und Uhrzeit immer in deutscher Zeit, egal in welcher Zeitzone das Gerät steht.
// Gewinnspiele nennen ihr Ende fast immer in deutscher Zeit („bis 24.12., 23:59 Uhr“).

export const ZEITZONE = 'Europe/Berlin';

const MINUTE = 60_000;
const STUNDE = 60 * MINUTE;
const TAG = 24 * STUNDE;

const teileFormat = new Intl.DateTimeFormat('en-US', {
	timeZone: ZEITZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23'
});

const datumFormat = new Intl.DateTimeFormat('de-DE', {
	timeZone: ZEITZONE,
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

const uhrzeitFormat = new Intl.DateTimeFormat('de-DE', {
	timeZone: ZEITZONE,
	hour: '2-digit',
	minute: '2-digit'
});

interface Teile {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
}

/** Kalender- und Uhrzeit-Teile in deutscher Zeit. */
export function berlinTeile(date: Date): Teile {
	const teile = Object.fromEntries(
		teileFormat.formatToParts(date).map((teil) => [teil.type, teil.value])
	);
	return {
		year: Number(teile.year),
		month: Number(teile.month),
		day: Number(teile.day),
		hour: Number(teile.hour),
		minute: Number(teile.minute),
		second: Number(teile.second)
	};
}

/** Abstand der deutschen Zeit zu UTC in Minuten (60 im Winter, 120 im Sommer). */
export function berlinOffsetMinuten(date: Date): number {
	const t = berlinTeile(date);
	const alsUtc = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
	const sekundengenau = Math.floor(date.getTime() / 1000) * 1000;
	return Math.round((alsUtc - sekundengenau) / MINUTE);
}

/** Laufende Nummer des Kalendertags in deutscher Zeit, für „morgen“ und „in 3 Tagen“. */
function berlinTagNummer(date: Date): number {
	const t = berlinTeile(date);
	return Math.round(Date.UTC(t.year, t.month - 1, t.day) / TAG);
}

const zweistellig = (n: number) => String(n).padStart(2, '0');

/** Wert für `<input type="datetime-local">` in deutscher Zeit, z. B. `2026-12-24T23:59`. */
export function zuEingabe(iso: string | null): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const t = berlinTeile(date);
	return `${t.year}-${zweistellig(t.month)}-${zweistellig(t.day)}T${zweistellig(t.hour)}:${zweistellig(t.minute)}`;
}

/**
 * Wandelt eine Eingabe in deutscher Zeit (`2026-12-24T23:59`) in einen ISO-Zeitstempel um.
 * Eine Uhrzeit, die es wegen der Zeitumstellung nicht gibt (z. B. 02:30 Ende März), wird nach vorn geschoben.
 */
export function ausEingabe(value: string): string | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value.trim());
	if (!match) return null;
	const [, y, mo, d, h, mi] = match.map(Number);
	const wandzeit = Date.UTC(y, mo - 1, d, h, mi);
	if (Number.isNaN(wandzeit)) return null;
	const versuch = wandzeit - berlinOffsetMinuten(new Date(wandzeit)) * MINUTE;
	const korrigiert = wandzeit - berlinOffsetMinuten(new Date(versuch)) * MINUTE;
	return new Date(korrigiert).toISOString();
}

/** z. B. „Do., 24. Dez. 2026, 23:59 Uhr“ */
export function formatEnde(iso: string): string {
	return `${datumFormat.format(new Date(iso))} Uhr`;
}

export type Dringlichkeit = 'unbekannt' | 'abgelaufen' | 'dringend' | 'bald' | 'spaeter';

export interface Countdown {
	text: string;
	dringlichkeit: Dringlichkeit;
}

/**
 * Restzeit bis zum Ende, kurz und in Worten.
 * Dringend heißt: weniger als 24 Stunden, bald: weniger als 72 Stunden.
 */
export function countdown(endsAt: string | null, now: number): Countdown {
	if (!endsAt) return { text: 'Ende unbekannt', dringlichkeit: 'unbekannt' };
	const ende = new Date(endsAt);
	const rest = ende.getTime() - now;
	if (rest <= 0) return { text: 'Abgelaufen', dringlichkeit: 'abgelaufen' };

	const dringlichkeit: Dringlichkeit =
		rest < TAG ? 'dringend' : rest < 3 * TAG ? 'bald' : 'spaeter';

	if (rest < STUNDE) {
		return { text: `Noch ${Math.max(1, Math.floor(rest / MINUTE))} Min.`, dringlichkeit };
	}
	if (rest < 6 * STUNDE) {
		const stunden = Math.floor(rest / STUNDE);
		const minuten = Math.floor((rest % STUNDE) / MINUTE);
		return { text: `Noch ${stunden} Std. ${minuten} Min.`, dringlichkeit };
	}

	const tage = berlinTagNummer(ende) - berlinTagNummer(new Date(now));
	const uhrzeit = uhrzeitFormat.format(ende);
	if (tage <= 0) return { text: `Heute, ${uhrzeit} Uhr`, dringlichkeit };
	if (tage === 1) return { text: `Morgen, ${uhrzeit} Uhr`, dringlichkeit };
	return { text: `Noch ${tage} Tage`, dringlichkeit };
}
