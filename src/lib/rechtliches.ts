// Angaben für Impressum und Datenschutzerklärung. Die Werte kommen beim Build aus Variablen
// (src/env.ts), damit Name und Anschrift nicht im öffentlichen Repo stehen.
import {
	PUBLIC_IMPRESSUM_EMAIL,
	PUBLIC_IMPRESSUM_NAME,
	PUBLIC_IMPRESSUM_ORT,
	PUBLIC_IMPRESSUM_STRASSE,
	PUBLIC_IMPRESSUM_TELEFON
} from '$app/env/public';

export const verantwortlich: {
	name: string;
	strasse: string;
	ort: string;
	email: string;
	telefon: string | null;
} = {
	name: PUBLIC_IMPRESSUM_NAME,
	strasse: PUBLIC_IMPRESSUM_STRASSE,
	ort: PUBLIC_IMPRESSUM_ORT,
	email: PUBLIC_IMPRESSUM_EMAIL,
	telefon: PUBLIC_IMPRESSUM_TELEFON ?? null
};

/**
 * Stand der Datenschutzerklärung. Bei jeder Änderung an der Verarbeitung (neue Dienste,
 * Push-Erinnerungen in Phase 5, neue Daten) den Text in src/routes/datenschutz anpassen und
 * dieses Datum aktualisieren.
 */
export const DATENSCHUTZ_STAND = '6. Dezember 2026';

/** Wie lange das KI-Protokoll aufbewahrt wird (Cron-Job in der Migration 20261206000007). */
export const KI_PROTOKOLL_TAGE = 30;
