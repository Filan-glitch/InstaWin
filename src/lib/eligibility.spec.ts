import { describe, expect, it } from 'vitest';
import { alterPasst, isEligible, regionPasst } from './eligibility';

const HEUTE = new Date('2026-12-02T12:00:00+01:00');

describe('regionPasst', () => {
	it('lässt das eigene Land zu', () => {
		expect(regionPasst(['DE', 'AT'], 'AT')).toBe(true);
		expect(regionPasst(['DE'], 'CH')).toBe(false);
	});

	it('wertet EU für EU-Länder, aber nicht für die Schweiz', () => {
		expect(regionPasst(['EU'], 'AT')).toBe(true);
		expect(regionPasst(['EU'], 'CH')).toBe(false);
	});

	it('lässt weltweit, unbekannt und leere Angaben immer zu', () => {
		expect(regionPasst(['weltweit'], 'US')).toBe(true);
		expect(regionPasst(['unbekannt'], 'CH')).toBe(true);
		expect(regionPasst([], 'CH')).toBe(true);
	});

	it('lässt alles zu, solange kein Land im Profil steht', () => {
		expect(regionPasst(['US'], null)).toBe(true);
	});
});

describe('alterPasst', () => {
	it('vergleicht mit dem Alter, das man in diesem Jahr erreicht', () => {
		expect(alterPasst(18, 2008, HEUTE)).toBe(true);
		expect(alterPasst(18, 2009, HEUTE)).toBe(false);
	});

	it('ohne Mindestalter oder Geburtsjahr passt es', () => {
		expect(alterPasst(null, 2015, HEUTE)).toBe(true);
		expect(alterPasst(18, null, HEUTE)).toBe(true);
	});
});

describe('isEligible', () => {
	it('verlangt Region und Alter zugleich', () => {
		const giveaway = { regionen: ['DE', 'AT'], min_alter: 18 };
		expect(isEligible(giveaway, { land: 'AT', geburtsjahr: 1995 }, HEUTE)).toBe(true);
		expect(isEligible(giveaway, { land: 'AT', geburtsjahr: 2010 }, HEUTE)).toBe(false);
		expect(isEligible(giveaway, { land: 'CH', geburtsjahr: 1995 }, HEUTE)).toBe(false);
	});
});
