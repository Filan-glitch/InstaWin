import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { erinnere, formatStand, istNetzfehler, merke, vergissAlles } from './offline';

// Wie im Browser: gespeicherte Schlüssel sind eigene Eigenschaften, Object.keys() liefert sie.
let voll = false;
class Speicher {
	[key: string]: unknown;
	getItem(key: string): string | null {
		return Object.hasOwn(this, key) ? (this[key] as string) : null;
	}
	setItem(key: string, value: string) {
		if (voll) throw new DOMException('quota', 'QuotaExceededError');
		this[key] = value;
	}
	removeItem(key: string) {
		delete this[key];
	}
}

let speicher: Speicher;

beforeEach(() => {
	voll = false;
	speicher = new Speicher();
	vi.stubGlobal('localStorage', speicher);
	vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('merke und erinnere', () => {
	it('liefert den Stand derselben Person zurück', () => {
		merke('liste.g1', 'user-a', { items: [1, 2] }, 1000);
		expect(erinnere('liste.g1', 'user-a')).toEqual({ daten: { items: [1, 2] }, zeit: 1000 });
	});

	it('gibt einer anderen Person nichts heraus', () => {
		merke('gruppen', 'user-a', ['g1']);
		expect(erinnere('gruppen', 'user-b')).toBeNull();
	});

	it('ignoriert fehlende, kaputte und veraltete Einträge', () => {
		expect(erinnere('gruppen', 'user-a')).toBeNull();
		speicher.setItem('radar.stand.gruppen', '{kaputt');
		expect(erinnere('gruppen', 'user-a')).toBeNull();
		speicher.setItem(
			'radar.stand.gruppen',
			JSON.stringify({ format: 0, userId: 'user-a', zeit: 1, daten: [] })
		);
		expect(erinnere('gruppen', 'user-a')).toBeNull();
	});

	it('übersteht vollen Speicher ohne Fehler', () => {
		voll = true;
		expect(() => merke('gruppen', 'user-a', ['g1'])).not.toThrow();
		expect(erinnere('gruppen', 'user-a')).toBeNull();
	});

	it('vergissAlles löscht nur die eigenen Einträge', () => {
		merke('gruppen', 'user-a', ['g1']);
		merke('profil', 'user-a', { land: 'DE' });
		speicher.setItem('radar.filter', '{}');
		vergissAlles();
		expect(Object.keys(speicher)).toEqual(['radar.filter']);
	});
});

describe('istNetzfehler', () => {
	it('erkennt fehlgeschlagene Anfragen in allen Browsern', () => {
		for (const message of [
			'TypeError: Failed to fetch',
			'Load failed',
			'NetworkError when attempting to fetch resource.'
		]) {
			expect(istNetzfehler({ message, code: '' })).toBe(true);
		}
	});

	it('hält Fehler vom Server nicht für Netzprobleme', () => {
		expect(istNetzfehler({ message: 'permission denied for table giveaways', code: '42501' })).toBe(
			false
		);
		expect(istNetzfehler(null)).toBe(false);
	});

	it('ohne Netz ist jeder Fehler ein Netzfehler', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(istNetzfehler({ message: 'irgendwas' })).toBe(true);
	});
});

describe('formatStand', () => {
	it('zeigt Datum und Uhrzeit in deutscher Zeit', () => {
		expect(formatStand(Date.parse('2026-12-03T13:32:00Z'))).toBe('3.12., 14:32 Uhr');
	});
});
