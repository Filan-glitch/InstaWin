// Reine Listen-Logik: Filtern und Sortieren der Gewinnspiele. Ohne Svelte, damit sie testbar bleibt.
import { isEligible, type EligibilityProfile } from './eligibility';
import type { Database, Tables } from './database.types';

export type Giveaway = Tables<'giveaways'>;
export type Status = Database['public']['Enums']['participation_status'];
export type StatusFilter = Status | 'alle';

export interface ListFilter {
	status: StatusFilter;
	passtZuMir: boolean;
}

export const STANDARD_FILTER: ListFilter = { status: 'offen', passtZuMir: false };

export const STATUS_LABEL: Record<Status, string> = {
	offen: 'Offen',
	teilgenommen: 'Mitgemacht',
	ignoriert: 'Ignoriert'
};

export function istAbgelaufen(giveaway: Pick<Giveaway, 'ends_at'>, now: number): boolean {
	return giveaway.ends_at !== null && Date.parse(giveaway.ends_at) <= now;
}

/** „Endet bald“ zuerst; ohne Enddatum ans Ende, dort die neuesten zuerst. */
export function nachEnde(
	a: Pick<Giveaway, 'ends_at' | 'created_at'>,
	b: Pick<Giveaway, 'ends_at' | 'created_at'>
): number {
	if (a.ends_at && b.ends_at) {
		const diff = Date.parse(a.ends_at) - Date.parse(b.ends_at);
		if (diff !== 0) return diff;
	} else if (a.ends_at || b.ends_at) {
		return a.ends_at ? -1 : 1;
	}
	return Date.parse(b.created_at) - Date.parse(a.created_at);
}

/** Archiv: zuletzt abgelaufene zuerst. */
export function nachEndeAbsteigend(
	a: Pick<Giveaway, 'ends_at' | 'created_at'>,
	b: Pick<Giveaway, 'ends_at' | 'created_at'>
): number {
	return nachEnde(b, a);
}

/**
 * Die Liste auf der Startseite: nur laufende Gewinnspiele, gefiltert nach eigenem Status und
 * auf Wunsch nach „passt zu mir“, sortiert nach „endet bald“.
 */
export function sichtbareListe(
	giveaways: readonly Giveaway[],
	filter: ListFilter,
	statusVon: (id: string) => Status,
	profil: EligibilityProfile | null,
	now: number
): Giveaway[] {
	const heute = new Date(now);
	return giveaways
		.filter((g) => !istAbgelaufen(g, now))
		.filter((g) => filter.status === 'alle' || statusVon(g.id) === filter.status)
		.filter((g) => !filter.passtZuMir || !profil || isEligible(g, profil, heute))
		.sort(nachEnde);
}

/** Zählt laufende Gewinnspiele je Status (unter Beachtung von „passt zu mir“) für die Filter-Chips. */
export function zaehleNachStatus(
	giveaways: readonly Giveaway[],
	passtZuMir: boolean,
	statusVon: (id: string) => Status,
	profil: EligibilityProfile | null,
	now: number
): Record<StatusFilter, number> {
	const heute = new Date(now);
	const zahlen: Record<StatusFilter, number> = {
		alle: 0,
		offen: 0,
		teilgenommen: 0,
		ignoriert: 0
	};
	for (const g of giveaways) {
		if (istAbgelaufen(g, now)) continue;
		if (passtZuMir && profil && !isEligible(g, profil, heute)) continue;
		zahlen.alle += 1;
		zahlen[statusVon(g.id)] += 1;
	}
	return zahlen;
}
