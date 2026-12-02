import { describe, expect, it } from 'vitest';
import {
	istAbgelaufen,
	nachEnde,
	sichtbareListe,
	zaehleNachStatus,
	type Giveaway,
	type Status
} from './list';

const now = Date.parse('2026-12-02T10:00:00Z');

function giveaway(id: string, overrides: Partial<Giveaway> = {}): Giveaway {
	return {
		id,
		group_id: 'g1',
		url: `https://www.instagram.com/p/${id}xxxxx/`,
		shortcode: `${id}xxxxx`,
		veranstalter: null,
		gewinn: null,
		ends_at: null,
		ends_at_unsicher: false,
		regionen: [],
		min_alter: null,
		aufgaben: [],
		teilnahmebedingungen_url: null,
		warnungen: [],
		rohtext: null,
		created_by: null,
		created_at: '2026-12-01T10:00:00Z',
		updated_at: '2026-12-01T10:00:00Z',
		...overrides
	};
}

const items = [
	giveaway('spaet', { ends_at: '2026-12-24T22:59:00Z' }),
	giveaway('ohne1', { created_at: '2026-11-30T10:00:00Z' }),
	giveaway('bald', { ends_at: '2026-12-02T20:00:00Z', regionen: ['AT'] }),
	giveaway('vorbei', { ends_at: '2026-12-01T20:00:00Z' }),
	giveaway('ohne2', { created_at: '2026-12-01T12:00:00Z', min_alter: 18 })
];

const statusMap: Record<string, Status> = { spaet: 'teilgenommen', ohne1: 'ignoriert' };
const statusVon = (id: string): Status => statusMap[id] ?? 'offen';

describe('istAbgelaufen', () => {
	it('kennt vergangene, künftige und fehlende Enddaten', () => {
		expect(istAbgelaufen({ ends_at: '2026-12-02T09:59:59Z' }, now)).toBe(true);
		expect(istAbgelaufen({ ends_at: '2026-12-02T10:00:01Z' }, now)).toBe(false);
		expect(istAbgelaufen({ ends_at: null }, now)).toBe(false);
	});
});

describe('nachEnde', () => {
	it('sortiert nach Ende, ohne Datum zuletzt und dort die neuesten zuerst', () => {
		const ids = [...items].sort(nachEnde).map((g) => g.id);
		expect(ids).toEqual(['vorbei', 'bald', 'spaet', 'ohne2', 'ohne1']);
	});
});

describe('sichtbareListe', () => {
	it('zeigt nur laufende Gewinnspiele mit passendem Status', () => {
		const offen = sichtbareListe(
			items,
			{ status: 'offen', passtZuMir: false },
			statusVon,
			null,
			now
		);
		expect(offen.map((g) => g.id)).toEqual(['bald', 'ohne2']);
		const alle = sichtbareListe(items, { status: 'alle', passtZuMir: false }, statusVon, null, now);
		expect(alle.map((g) => g.id)).toEqual(['bald', 'spaet', 'ohne2', 'ohne1']);
	});

	it('blendet mit „passt zu mir“ fremde Regionen und zu hohes Mindestalter aus', () => {
		const profil = { land: 'DE', geburtsjahr: 2010 };
		const liste = sichtbareListe(
			items,
			{ status: 'alle', passtZuMir: true },
			statusVon,
			profil,
			now
		);
		expect(liste.map((g) => g.id)).toEqual(['spaet', 'ohne1']);
	});

	it('zeigt ohne Profil alles, auch wenn „passt zu mir“ an ist', () => {
		const liste = sichtbareListe(items, { status: 'alle', passtZuMir: true }, statusVon, null, now);
		expect(liste).toHaveLength(4);
	});
});

describe('zaehleNachStatus', () => {
	it('zählt laufende Gewinnspiele je Status', () => {
		expect(zaehleNachStatus(items, false, statusVon, null, now)).toEqual({
			alle: 4,
			offen: 2,
			teilgenommen: 1,
			ignoriert: 1
		});
	});

	it('beachtet „passt zu mir“', () => {
		const profil = { land: 'DE', geburtsjahr: 2010 };
		expect(zaehleNachStatus(items, true, statusVon, profil, now)).toEqual({
			alle: 2,
			offen: 0,
			teilgenommen: 1,
			ignoriert: 1
		});
	});
});
