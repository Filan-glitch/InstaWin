import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HINWEIS_DAUER_MS, hinweis } from './hinweis.svelte';

describe('hinweis', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		hinweis.schliesse();
		vi.useRealTimers();
	});

	it('zeigt einen Hinweis und blendet ihn nach der Dauer aus', () => {
		hinweis.zeige('„Reise“: mitgemacht');
		expect(hinweis.aktuell?.text).toBe('„Reise“: mitgemacht');

		vi.advanceTimersByTime(HINWEIS_DAUER_MS - 1);
		expect(hinweis.aktuell).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(hinweis.aktuell).toBeNull();
	});

	it('ersetzt den alten Hinweis und startet die Zeit neu', () => {
		hinweis.zeige('erster');
		vi.advanceTimersByTime(HINWEIS_DAUER_MS - 100);
		hinweis.zeige('zweiter');

		vi.advanceTimersByTime(200);
		expect(hinweis.aktuell?.text).toBe('zweiter');
		vi.advanceTimersByTime(HINWEIS_DAUER_MS);
		expect(hinweis.aktuell).toBeNull();
	});

	it('schließt nur den gemeinten Hinweis', () => {
		hinweis.zeige('alt');
		const alt = hinweis.aktuell!.id;
		hinweis.zeige('neu');

		// z. B. „Rückgängig“ im alten Hinweis ist erst fertig, als schon der neue steht
		hinweis.schliesse(alt);
		expect(hinweis.aktuell?.text).toBe('neu');
	});

	it('bleibt stehen, solange er gehalten wird', () => {
		hinweis.zeige('mit Aktion', { label: 'Rückgängig', ausfuehren: () => undefined });
		hinweis.halte();
		vi.advanceTimersByTime(HINWEIS_DAUER_MS * 3);
		expect(hinweis.aktuell?.aktion?.label).toBe('Rückgängig');

		hinweis.weiter();
		vi.advanceTimersByTime(HINWEIS_DAUER_MS);
		expect(hinweis.aktuell).toBeNull();
	});
});
