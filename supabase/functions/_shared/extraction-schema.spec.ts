import { describe, expect, it } from 'vitest';
import { GiveawayExtraction, gueltigeUrl, normalisiere } from './extraction-schema.ts';

const basis: GiveawayExtraction = {
	ist_gewinnspiel: true,
	veranstalter: '@marke',
	gewinn: 'Kopfhörer',
	ende: '2026-12-24T23:59',
	ende_unsicher: true,
	regionen: ['DE'],
	min_alter: 18,
	aufgaben: ['folgen'],
	teilnahmebedingungen_url: 'https://marke.example/tb',
	teilnahmebedingungen_hinweis: null,
	warnungen: [],
	unsichere_felder: []
};

describe('gueltigeUrl', () => {
	it('ergänzt https:// bei Links ohne Schema', () => {
		expect(gueltigeUrl('www.marke.de/tb')).toBe('https://www.marke.de/tb');
		expect(gueltigeUrl(' marke.de/teilnahmebedingungen. ')).toBe(
			'https://marke.de/teilnahmebedingungen'
		);
		expect(gueltigeUrl('WWW.Marke.de')).toBe('https://www.marke.de/');
		expect(gueltigeUrl('//marke.de/tb')).toBe('https://marke.de/tb');
	});

	it('lässt vollständige Links, wie sie sind', () => {
		expect(gueltigeUrl('http://marke.de/tb')).toBe('http://marke.de/tb');
		expect(gueltigeUrl('HTTPS://marke.de/tb?x=1')).toBe('https://marke.de/tb?x=1');
	});

	it('lehnt alles ab, was kein Link ist', () => {
		for (const wert of [
			'Link in Bio',
			'siehe Website',
			'Teilnahmebedingungen',
			'z.B.',
			'javascript:alert(1)',
			'mailto:info@marke.de',
			'ftp://marke.de/tb',
			'',
			null,
			`www.marke.de/${'x'.repeat(500)}`
		]) {
			expect(gueltigeUrl(wert), String(wert)).toBeNull();
		}
	});
});

describe('normalisiere', () => {
	it('lässt gültige Werte unverändert', () => {
		const erwartet: Partial<GiveawayExtraction> = { ...basis };
		delete erwartet.teilnahmebedingungen_hinweis;
		expect(normalisiere(basis)).toEqual(erwartet);
	});

	it('übernimmt Links zu den Teilnahmebedingungen auch ohne https://', () => {
		const ergebnis = normalisiere({ ...basis, teilnahmebedingungen_url: 'www.marke.de/tb' });
		expect(ergebnis.teilnahmebedingungen_url).toBe('https://www.marke.de/tb');
		expect(ergebnis.unsichere_felder).toEqual([]);
	});

	it('macht „Link in Bio“ zum ersten Hinweis und markiert das Feld', () => {
		const ergebnis = normalisiere({
			...basis,
			teilnahmebedingungen_url: null,
			teilnahmebedingungen_hinweis: ' Teilnahmebedingungen über den Link in der Bio ',
			warnungen: ['Kauf nötig', 'Teilnahmebedingungen über den Link in der Bio']
		});
		expect(ergebnis.teilnahmebedingungen_url).toBeNull();
		expect(ergebnis.warnungen).toEqual([
			'Teilnahmebedingungen über den Link in der Bio',
			'Kauf nötig'
		]);
		expect(ergebnis.unsichere_felder).toEqual(['teilnahmebedingungen_url']);
	});

	it('braucht keinen Hinweis, wenn ein Link da ist', () => {
		const ergebnis = normalisiere({
			...basis,
			teilnahmebedingungen_hinweis: 'Teilnahmebedingungen über den Link in der Bio'
		});
		expect(ergebnis.warnungen).toEqual([]);
		expect(ergebnis.unsichere_felder).toEqual([]);
	});

	it('ein fester Link gilt statt dem der KI, ohne Hinweis und ohne Markierung', () => {
		const ergebnis = normalisiere(
			{
				...basis,
				teilnahmebedingungen_url: 'Link in Bio',
				teilnahmebedingungen_hinweis: 'Teilnahmebedingungen über den Link in der Bio',
				unsichere_felder: ['teilnahmebedingungen_url', 'gewinn']
			},
			'https://marke.example/eigene-tb'
		);
		expect(ergebnis.teilnahmebedingungen_url).toBe('https://marke.example/eigene-tb');
		expect(ergebnis.warnungen).toEqual([]);
		expect(ergebnis.unsichere_felder).toEqual(['gewinn']);
	});

	it('verwirft unmögliche Enddaten und markiert das Feld', () => {
		for (const ende of ['2026-02-30T12:00', '2026-12-24 23:59', '24.12.2026', '2026-12-24T24:00']) {
			const ergebnis = normalisiere({ ...basis, ende });
			expect(ergebnis.ende, ende).toBeNull();
			expect(ergebnis.ende_unsicher).toBe(false);
			expect(ergebnis.unsichere_felder).toContain('ende');
		}
	});

	it('akzeptiert nur echte Links als Teilnahmebedingungen', () => {
		expect(normalisiere({ ...basis, teilnahmebedingungen_url: 'Link in Bio' })).toMatchObject({
			teilnahmebedingungen_url: null,
			unsichere_felder: ['teilnahmebedingungen_url']
		});
		expect(
			normalisiere({ ...basis, teilnahmebedingungen_url: 'javascript:alert(1)' })
				.teilnahmebedingungen_url
		).toBeNull();
	});

	it('hält Mindestalter und Texte in den Grenzen der Datenbank', () => {
		const ergebnis = normalisiere({
			...basis,
			min_alter: 17.5,
			gewinn: 'x'.repeat(400),
			veranstalter: '   ',
			warnungen: [
				' Kauf nötig ',
				'Kauf nötig',
				'',
				...Array(12)
					.fill(0)
					.map((_, i) => `W${i}`)
			]
		});
		expect(ergebnis.min_alter).toBeNull();
		expect(ergebnis.unsichere_felder).toContain('min_alter');
		expect(ergebnis.gewinn).toHaveLength(300);
		expect(ergebnis.gewinn?.endsWith('…')).toBe(true);
		expect(ergebnis.veranstalter).toBeNull();
		expect(ergebnis.warnungen).toHaveLength(10);
		expect(ergebnis.warnungen[0]).toBe('Kauf nötig');
	});

	it('entfernt doppelte Regionen und Aufgaben und sortiert unsichere Felder', () => {
		const ergebnis = normalisiere({
			...basis,
			regionen: ['DE', 'AT', 'DE'],
			aufgaben: ['liken', 'liken', 'folgen'],
			unsichere_felder: ['aufgaben', 'gewinn', 'aufgaben']
		});
		expect(ergebnis.regionen).toEqual(['DE', 'AT']);
		expect(ergebnis.aufgaben).toEqual(['liken', 'folgen']);
		expect(ergebnis.unsichere_felder).toEqual(['gewinn', 'aufgaben']);
	});

	it('das Schema für Claude erlaubt keine zusätzlichen Regionen wie „unbekannt“', () => {
		expect(GiveawayExtraction.safeParse({ ...basis, regionen: ['unbekannt'] }).success).toBe(false);
	});
});
