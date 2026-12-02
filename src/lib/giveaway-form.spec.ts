import { describe, expect, it } from 'vitest';
import { leereWerte, pruefe, werteAus, type FormWerte } from './giveaway-form';
import type { Giveaway } from './list';

function werte(overrides: Partial<FormWerte> = {}): FormWerte {
	return {
		...leereWerte('https://www.instagram.com/p/DAbc123xyz/?igsh=abc'),
		gewinn: 'Adventskalender',
		...overrides
	};
}

describe('pruefe', () => {
	it('macht aus gültigen Eingaben einen Datensatz', () => {
		const ergebnis = pruefe(
			werte({
				veranstalter: '  @marke ',
				ende: '2026-12-24T23:59',
				endeUnsicher: true,
				regionen: ['DE', 'AT', 'DE'],
				minAlter: '18',
				aufgaben: ['folgen', 'kommentieren'],
				teilnahmebedingungen: 'https://marke.de/tb',
				warnungen: 'Kauf nötig\n\n  Seltsamer Account  '
			})
		);
		expect(ergebnis).toEqual({
			ok: true,
			daten: {
				url: 'https://www.instagram.com/p/DAbc123xyz/',
				shortcode: 'DAbc123xyz',
				veranstalter: '@marke',
				gewinn: 'Adventskalender',
				ends_at: '2026-12-24T22:59:00.000Z',
				ends_at_unsicher: true,
				regionen: ['DE', 'AT'],
				min_alter: 18,
				aufgaben: ['folgen', 'kommentieren'],
				teilnahmebedingungen_url: 'https://marke.de/tb',
				warnungen: ['Kauf nötig', 'Seltsamer Account']
			}
		});
	});

	it('findet den Link auch in einem geteilten Text', () => {
		const ergebnis = pruefe(
			werte({ url: 'Schau mal! https://www.instagram.com/reel/CxYz98765/?igsh=1 🎁' })
		);
		expect(ergebnis.ok && ergebnis.daten).toMatchObject({
			url: 'https://www.instagram.com/reel/CxYz98765/',
			shortcode: 'CxYz98765'
		});
	});

	it('akzeptiert Stories ohne Shortcode', () => {
		const ergebnis = pruefe(werte({ url: 'https://instagram.com/stories/marke/3141592653589/' }));
		expect(ergebnis.ok && ergebnis.daten.shortcode).toBeNull();
	});

	it('lässt optionale Felder leer und „unsicher“ ohne Datum fallen', () => {
		const ergebnis = pruefe(werte({ endeUnsicher: true }));
		expect(ergebnis.ok && ergebnis.daten).toMatchObject({
			veranstalter: null,
			ends_at: null,
			ends_at_unsicher: false,
			min_alter: null,
			teilnahmebedingungen_url: null,
			warnungen: []
		});
	});

	it('meldet Fehler je Feld auf Deutsch', () => {
		const ergebnis = pruefe(
			werte({
				url: 'https://example.com/gewinnspiel',
				gewinn: ' ',
				minAlter: '18+',
				teilnahmebedingungen: 'marke.de/tb'
			})
		);
		expect(ergebnis).toEqual({
			ok: false,
			fehler: {
				url: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.',
				gewinn: 'Was gibt es zu gewinnen?',
				minAlter: 'Bitte ein Alter zwischen 0 und 99 angeben.',
				teilnahmebedingungen: 'Bitte einen vollständigen Link (https://…) angeben.'
			}
		});
	});

	it('verlangt einen Link', () => {
		const ergebnis = pruefe(werte({ url: '' }));
		expect(!ergebnis.ok && ergebnis.fehler.url).toBe('Bitte den Link zum Instagram-Post einfügen.');
	});
});

describe('werteAus', () => {
	it('füllt das Formular aus einem gespeicherten Gewinnspiel, verlustfrei hin und zurück', () => {
		const giveaway: Giveaway = {
			id: '1',
			group_id: 'g',
			url: 'https://www.instagram.com/p/DAbc123xyz/',
			shortcode: 'DAbc123xyz',
			veranstalter: '@marke',
			gewinn: 'Adventskalender',
			ends_at: '2026-12-24T22:59:00+00:00',
			ends_at_unsicher: true,
			regionen: ['DE', 'EU'],
			min_alter: 16,
			aufgaben: ['liken'],
			teilnahmebedingungen_url: null,
			warnungen: ['Kauf nötig'],
			rohtext: null,
			created_by: null,
			created_at: '2026-12-01T00:00:00Z',
			updated_at: '2026-12-01T00:00:00Z'
		};
		const formular = werteAus(giveaway);
		expect(formular.ende).toBe('2026-12-24T23:59');
		expect(formular.minAlter).toBe('16');
		const ergebnis = pruefe(formular);
		expect(ergebnis.ok && ergebnis.daten).toMatchObject({
			ends_at: '2026-12-24T22:59:00.000Z',
			regionen: ['DE', 'EU'],
			min_alter: 16,
			warnungen: ['Kauf nötig']
		});
	});
});
