import { describe, expect, it } from 'vitest';
import { findInstagramLink, parseInstagramUrl } from './instagram.ts';

describe('parseInstagramUrl', () => {
	it('liest den Shortcode eines Posts und entfernt Tracking-Parameter', () => {
		expect(parseInstagramUrl('https://www.instagram.com/p/C1aBcD2eFgH/?igsh=MWZ4dGx2')).toEqual({
			url: 'https://www.instagram.com/p/C1aBcD2eFgH/',
			shortcode: 'C1aBcD2eFgH',
			kind: 'post'
		});
	});

	it('erkennt Reels unter /reel/ und /reels/', () => {
		expect(parseInstagramUrl('https://instagram.com/reel/DAbc_12-xyz')?.shortcode).toBe(
			'DAbc_12-xyz'
		);
		expect(parseInstagramUrl('https://www.instagram.com/reels/DAbc_12-xyz/')).toMatchObject({
			kind: 'reel',
			url: 'https://www.instagram.com/reel/DAbc_12-xyz/'
		});
	});

	it('erkennt Links mit Benutzername vor /p/', () => {
		expect(
			parseInstagramUrl('https://www.instagram.com/beispielmarke/p/C1aBcD2eFgH/')
		).toMatchObject({ shortcode: 'C1aBcD2eFgH', kind: 'post' });
	});

	it('erkennt Kurz-Domain und mobile Domain', () => {
		expect(parseInstagramUrl('https://instagr.am/p/C1aBcD2eFgH')?.shortcode).toBe('C1aBcD2eFgH');
		expect(parseInstagramUrl('https://m.instagram.com/p/C1aBcD2eFgH/')?.shortcode).toBe(
			'C1aBcD2eFgH'
		);
	});

	it('gibt Stories ohne Shortcode zurück', () => {
		expect(
			parseInstagramUrl('https://www.instagram.com/stories/beispielmarke/3512345678901234567?utm=x')
		).toEqual({
			url: 'https://www.instagram.com/stories/beispielmarke/3512345678901234567/',
			shortcode: null,
			kind: 'story'
		});
	});

	it('lehnt fremde Hosts, Profile und Unsinn ab', () => {
		expect(parseInstagramUrl('https://example.com/p/C1aBcD2eFgH/')).toBeNull();
		expect(parseInstagramUrl('https://www.instagram.com/beispielmarke/')).toBeNull();
		expect(parseInstagramUrl('https://www.instagram.com/p/')).toBeNull();
		expect(parseInstagramUrl('kein link')).toBeNull();
	});
});

describe('findInstagramLink', () => {
	it('findet den Link im geteilten Text von Android', () => {
		const text =
			'Schau dir diesen Beitrag von @beispielmarke an: https://www.instagram.com/p/C1aBcD2eFgH/?igsh=abc.';
		expect(findInstagramLink(null, text)?.shortcode).toBe('C1aBcD2eFgH');
	});

	it('bevorzugt das erste Feld mit gültigem Link', () => {
		expect(
			findInstagramLink(
				'https://www.instagram.com/reel/DAbc_12-xyz/',
				'https://www.instagram.com/p/C1aBcD2eFgH/'
			)?.shortcode
		).toBe('DAbc_12-xyz');
	});

	it('gibt null zurück, wenn nirgends ein Instagram-Link steht', () => {
		expect(findInstagramLink(undefined, 'Hallo', 'https://example.com')).toBeNull();
	});
});
