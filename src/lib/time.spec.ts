import { describe, expect, it } from 'vitest';
import { ausEingabe, berlinOffsetMinuten, countdown, formatEnde, zuEingabe } from './time';

const at = (iso: string) => new Date(iso).getTime();

describe('berlinOffsetMinuten', () => {
	it('kennt Winter- und Sommerzeit', () => {
		expect(berlinOffsetMinuten(new Date('2026-12-24T12:00:00Z'))).toBe(60);
		expect(berlinOffsetMinuten(new Date('2026-07-01T12:00:00Z'))).toBe(120);
	});
});

describe('zuEingabe / ausEingabe', () => {
	it('rechnet im Winter mit UTC+1', () => {
		expect(ausEingabe('2026-12-24T23:59')).toBe('2026-12-24T22:59:00.000Z');
		expect(zuEingabe('2026-12-24T22:59:00Z')).toBe('2026-12-24T23:59');
	});

	it('rechnet im Sommer mit UTC+2', () => {
		expect(ausEingabe('2026-07-01T12:00')).toBe('2026-07-01T10:00:00.000Z');
		expect(zuEingabe('2026-07-01T10:00:00+00:00')).toBe('2026-07-01T12:00');
	});

	it('trifft die Tage der Zeitumstellung', () => {
		// 29.03.2026: 02:00 → 03:00 Uhr. 01:30 ist noch Winterzeit, 03:30 schon Sommerzeit.
		expect(ausEingabe('2026-03-29T01:30')).toBe('2026-03-29T00:30:00.000Z');
		expect(ausEingabe('2026-03-29T03:30')).toBe('2026-03-29T01:30:00.000Z');
		// 25.10.2026: 03:00 → 02:00 Uhr. 12:00 mittags ist schon Winterzeit.
		expect(ausEingabe('2026-10-25T12:00')).toBe('2026-10-25T11:00:00.000Z');
	});

	it('übersteht eine Uhrzeit, die es nicht gibt', () => {
		const iso = ausEingabe('2026-03-29T02:30');
		expect(iso).not.toBeNull();
		expect(zuEingabe(iso)).toMatch(/^2026-03-29T0[13]:30$/);
	});

	it('lehnt Unsinn ab und lässt leere Werte leer', () => {
		expect(ausEingabe('')).toBeNull();
		expect(ausEingabe('24.12.2026')).toBeNull();
		expect(zuEingabe(null)).toBe('');
		expect(zuEingabe('kein Datum')).toBe('');
	});

	it('ist für jede Viertelstunde eines Jahres umkehrbar', () => {
		const fehler: string[] = [];
		for (let t = at('2026-01-01T00:00:00Z'); t < at('2027-01-01T00:00:00Z'); t += 15 * 60_000) {
			const iso = new Date(t).toISOString();
			const zurueck = ausEingabe(zuEingabe(iso));
			// In der Stunde, die es im Herbst doppelt gibt, sind beide Deutungen richtig.
			if (zurueck !== iso && Math.abs(at(zurueck ?? '') - t) !== 3_600_000) fehler.push(iso);
		}
		expect(fehler).toEqual([]);
	});
});

describe('formatEnde', () => {
	it('zeigt deutsche Zeit mit Wochentag', () => {
		expect(formatEnde('2026-12-24T22:59:00Z')).toBe('Do., 24. Dez. 2026, 23:59 Uhr');
	});
});

describe('countdown', () => {
	const now = at('2026-12-02T10:00:00Z'); // Mittwoch, 11:00 Uhr in Deutschland

	it('kennt fehlende und vergangene Enddaten', () => {
		expect(countdown(null, now)).toEqual({ text: 'Ende unbekannt', dringlichkeit: 'unbekannt' });
		expect(countdown('2026-12-02T09:59:00Z', now).dringlichkeit).toBe('abgelaufen');
	});

	it('zählt die letzten Stunden genau', () => {
		expect(countdown('2026-12-02T10:20:00Z', now)).toEqual({
			text: 'Noch 20 Min.',
			dringlichkeit: 'dringend'
		});
		expect(countdown('2026-12-02T13:05:00Z', now).text).toBe('Noch 3 Std. 5 Min.');
	});

	it('nennt heute und morgen mit Uhrzeit', () => {
		expect(countdown('2026-12-02T22:59:00Z', now)).toEqual({
			text: 'Heute, 23:59 Uhr',
			dringlichkeit: 'dringend'
		});
		expect(countdown('2026-12-03T17:00:00Z', now)).toEqual({
			text: 'Morgen, 18:00 Uhr',
			dringlichkeit: 'bald'
		});
	});

	it('zählt weiter entfernte Enden in Kalendertagen', () => {
		expect(countdown('2026-12-04T22:59:00Z', now)).toEqual({
			text: 'Noch 2 Tage',
			dringlichkeit: 'bald'
		});
		expect(countdown('2026-12-24T22:59:00Z', now)).toEqual({
			text: 'Noch 22 Tage',
			dringlichkeit: 'spaeter'
		});
	});

	it('rechnet „morgen“ nach deutschem Kalender, nicht nach UTC', () => {
		// 23:30 Uhr in Deutschland (22:30 UTC), Ende am nächsten Tag um 08:00 Uhr deutscher Zeit
		expect(countdown('2026-12-03T07:00:00Z', at('2026-12-02T22:30:00Z')).text).toBe(
			'Morgen, 08:00 Uhr'
		);
	});
});
