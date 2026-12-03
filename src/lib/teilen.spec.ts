import { describe, expect, it } from 'vitest';
import { bereiteAuf } from './teilen';

describe('bereiteAuf', () => {
	it('nimmt den Link aus dem Feld url und bereinigt ihn', () => {
		const a = bereiteAuf({ url: 'https://www.instagram.com/p/AbCdE12345/?igsh=xyz' });
		expect(a.url).toBe('https://www.instagram.com/p/AbCdE12345/');
		expect(a.link?.shortcode).toBe('AbCdE12345');
		expect(a.posttext).toBe('');
	});

	it('findet den Link im Text, wie ihn Android-Instagram teilt', () => {
		const a = bereiteAuf({ text: 'https://www.instagram.com/reel/XyZ987abc/?igsh=MTc4' });
		expect(a.url).toBe('https://www.instagram.com/reel/XyZ987abc/');
		expect(a.posttext).toBe('');
	});

	it('übernimmt längeren Text ohne Link als Beschreibung', () => {
		const a = bereiteAuf({
			title: 'Instagram',
			text: 'Wir verlosen 3 Adventskalender! Folgt uns. https://www.instagram.com/p/AbCdE12345/'
		});
		expect(a.url).toBe('https://www.instagram.com/p/AbCdE12345/');
		expect(a.posttext).toBe('Wir verlosen 3 Adventskalender! Folgt uns.');
	});

	it('ignoriert kurze Begleitsätze', () => {
		expect(bereiteAuf({ text: 'Schau mal https://instagr.am/p/AbCdE12345' }).posttext).toBe('');
	});

	it('lässt fremde Links stehen, damit das Formular sie bemängelt', () => {
		const a = bereiteAuf({ url: ' https://example.com/gewinnspiel ' });
		expect(a.link).toBeNull();
		expect(a.url).toBe('https://example.com/gewinnspiel');
	});

	it('kommt mit leerem Teilen zurecht (nur Screenshots)', () => {
		expect(bereiteAuf({ title: '', text: '', url: '' })).toEqual({
			link: null,
			url: '',
			posttext: ''
		});
		expect(bereiteAuf({})).toEqual({ link: null, url: '', posttext: '' });
	});

	it('kürzt sehr lange Texte auf die Grenze der KI', () => {
		const a = bereiteAuf({ text: 'x'.repeat(6000) });
		expect(a.posttext).toHaveLength(5000);
	});
});
