import { isEuLand } from '#shared/regions.ts';

export interface EligibilityProfile {
	land: string | null;
	geburtsjahr: number | null;
}

export interface EligibilityGiveaway {
	regionen: readonly string[];
	min_alter: number | null;
}

/**
 * Filter „für mich teilnahmeberechtigt“. Im Zweifel gilt ein Gewinnspiel als passend:
 * Lieber einmal zu viel anzeigen als eines verstecken, für das man hätte mitmachen dürfen.
 */
export function isEligible(
	giveaway: EligibilityGiveaway,
	profile: EligibilityProfile,
	today: Date = new Date()
): boolean {
	return (
		regionPasst(giveaway.regionen, profile.land) &&
		alterPasst(giveaway.min_alter, profile.geburtsjahr, today)
	);
}

export function regionPasst(regionen: readonly string[], land: string | null): boolean {
	if (!land || regionen.length === 0) return true;
	if (regionen.includes('weltweit') || regionen.includes('unbekannt')) return true;
	if (regionen.includes(land)) return true;
	return regionen.includes('EU') && isEuLand(land);
}

/** Nur das Geburtsjahr ist bekannt, daher zählt das Alter, das man in diesem Jahr erreicht. */
export function alterPasst(
	minAlter: number | null,
	geburtsjahr: number | null,
	today: Date = new Date()
): boolean {
	if (minAlter == null || geburtsjahr == null) return true;
	return today.getFullYear() - geburtsjahr >= minAlter;
}
