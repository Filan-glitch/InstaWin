import { describe, expect, it } from 'vitest';
import type { Extraktion } from '#shared/extraction-schema.ts';
import {
	leereWerte,
	markierungAus,
	pruefe,
	werteAus,
	werteAusExtraktion,
	type FormWerte
} from './giveaway-form';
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

	it('ergänzt https:// beim Link zu den Teilnahmebedingungen', () => {
		const ergebnis = pruefe(werte({ teilnahmebedingungen: ' www.marke.de/tb ' }));
		expect(ergebnis.ok && ergebnis.daten.teilnahmebedingungen_url).toBe('https://www.marke.de/tb');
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
				teilnahmebedingungen: 'siehe Bio'
			})
		);
		expect(ergebnis).toEqual({
			ok: false,
			fehler: {
				url: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.',
				gewinn: 'Pflichtfeld: Trag kurz ein, was es zu gewinnen gibt.',
				minAlter: 'Bitte ein Alter zwischen 0 und 99 angeben.',
				teilnahmebedingungen: 'Das ist kein Link, z. B. www.marke.de/teilnahmebedingungen.'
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

describe('KI-Ergebnis im Formular', () => {
	const extraktion: Extraktion = {
		ist_gewinnspiel: true,
		veranstalter: '@marke',
		gewinn: 'Kopfhörer',
		ende: '2026-12-24T23:59',
		ende_unsicher: false,
		regionen: ['DE', 'AT'],
		min_alter: 18,
		aufgaben: ['folgen', 'kommentieren'],
		teilnahmebedingungen_url: null,
		warnungen: ['Kauf nötig', 'Nur mit öffentlichem Profil'],
		unsichere_felder: ['min_alter']
	};
	const url = 'https://www.instagram.com/p/AbCdE12345/';

	it('füllt das Formular so, dass es ohne Änderung gespeichert werden kann', () => {
		const werte = werteAusExtraktion(extraktion, url);
		expect(werte).toMatchObject({
			veranstalter: '@marke',
			ende: '2026-12-24T23:59',
			minAlter: '18',
			teilnahmebedingungen: '',
			warnungen: 'Kauf nötig\nNur mit öffentlichem Profil'
		});
		const ergebnis = pruefe(werte);
		expect(ergebnis.ok).toBe(true);
		if (ergebnis.ok) {
			expect(ergebnis.daten.ends_at).toBe('2026-12-24T22:59:00.000Z');
			expect(ergebnis.daten.warnungen).toEqual(['Kauf nötig', 'Nur mit öffentlichem Profil']);
		}
	});

	it('behält einen selbst eingetragenen Link zu den Teilnahmebedingungen', () => {
		const tb = 'https://marke.example/tb';
		const vonKi = { ...extraktion, teilnahmebedingungen_url: 'https://marke.example/tb/' };
		expect(werteAusExtraktion(vonKi, url, ` ${tb} `).teilnahmebedingungen).toBe(tb);
		expect(werteAusExtraktion(vonKi, url, '  ').teilnahmebedingungen).toBe(
			'https://marke.example/tb/'
		);
	});

	it('markiert unsichere und leere Pflichtangaben, aber kein fehlendes Mindestalter', () => {
		expect(markierungAus(extraktion)).toEqual({ minAlter: true });
		expect(
			markierungAus({
				...extraktion,
				gewinn: null,
				ende: '2026-12-24T23:59',
				ende_unsicher: true,
				regionen: [],
				min_alter: null,
				unsichere_felder: ['teilnahmebedingungen_url']
			})
		).toEqual({ gewinn: true, ende: true, regionen: true, teilnahmebedingungen: true });
	});
});
