// Gemeinsame Konstanten für App, Edge Functions und Datenbank-Constraints.
// Änderungen hier müssen in supabase/migrations/*_schema.sql nachgezogen werden.

/** Regionen, die ein Gewinnspiel zulassen kann. */
export const REGIONEN = ['DE', 'AT', 'CH', 'EU', 'weltweit', 'US', 'unbekannt'] as const;
export type Region = (typeof REGIONEN)[number];

export const REGION_LABEL: Record<Region, string> = {
	DE: 'Deutschland',
	AT: 'Österreich',
	CH: 'Schweiz',
	EU: 'EU',
	weltweit: 'Weltweit',
	US: 'USA',
	unbekannt: 'Unbekannt'
};

/** Aufgaben, die ein Gewinnspiel verlangen kann. */
export const AUFGABEN = [
	'folgen',
	'liken',
	'kommentieren',
	'markieren',
	'story_teilen',
	'frage_beantworten',
	'newsletter',
	'kauf',
	'sonstiges'
] as const;
export type Aufgabe = (typeof AUFGABEN)[number];

export const AUFGABEN_LABEL: Record<Aufgabe, string> = {
	folgen: 'Folgen',
	liken: 'Liken',
	kommentieren: 'Kommentieren',
	markieren: 'Freunde markieren',
	story_teilen: 'In der Story teilen',
	frage_beantworten: 'Frage beantworten',
	newsletter: 'Newsletter',
	kauf: 'Kauf nötig',
	sonstiges: 'Sonstiges'
};

/** EU-Mitgliedstaaten (ISO 3166-1 alpha-2). */
export const EU_LAENDER = [
	'AT',
	'BE',
	'BG',
	'CY',
	'CZ',
	'DE',
	'DK',
	'EE',
	'ES',
	'FI',
	'FR',
	'GR',
	'HR',
	'HU',
	'IE',
	'IT',
	'LT',
	'LU',
	'LV',
	'MT',
	'NL',
	'PL',
	'PT',
	'RO',
	'SE',
	'SI',
	'SK'
] as const;

/** Länder, die im Profil zur Auswahl stehen. */
export const PROFIL_LAENDER: ReadonlyArray<{ code: string; name: string }> = [
	{ code: 'DE', name: 'Deutschland' },
	{ code: 'AT', name: 'Österreich' },
	{ code: 'CH', name: 'Schweiz' },
	{ code: 'LU', name: 'Luxemburg' },
	{ code: 'NL', name: 'Niederlande' },
	{ code: 'BE', name: 'Belgien' },
	{ code: 'FR', name: 'Frankreich' },
	{ code: 'IT', name: 'Italien' },
	{ code: 'PL', name: 'Polen' },
	{ code: 'US', name: 'USA' }
];

export function isEuLand(land: string): boolean {
	return (EU_LAENDER as readonly string[]).includes(land);
}
