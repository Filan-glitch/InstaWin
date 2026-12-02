// Übersetzt Fehler von Supabase (Postgres, PostgREST, Auth) in verständliche Meldungen.

interface ErrorLike {
	code?: string;
	message?: string;
	status?: number;
}

const BY_CODE: Record<string, string> = {
	P0002: 'Diesen Einladungscode gibt es nicht. Bitte prüfe ihn noch einmal.',
	'23505': 'Dieses Gewinnspiel ist schon eingetragen.',
	'42501': 'Dafür fehlt dir die Berechtigung.',
	'28000': 'Bitte melde dich zuerst an.',
	otp_expired: 'Der Code ist falsch oder abgelaufen. Fordere einfach einen neuen an.',
	over_email_send_rate_limit: 'Zu viele Mails in kurzer Zeit. Warte bitte eine Minute.',
	over_request_rate_limit: 'Zu viele Versuche. Warte bitte eine Minute.',
	email_address_invalid: 'Diese E-Mail-Adresse sieht ungültig aus.',
	validation_failed: 'Bitte prüfe deine Eingabe.'
};

export function errorMessage(error: unknown): string {
	if (error && typeof error === 'object') {
		const e = error as ErrorLike;
		if (e.code && BY_CODE[e.code]) return BY_CODE[e.code];
		if (e.status === 429) return BY_CODE.over_request_rate_limit;
	}
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		return 'Keine Internetverbindung.';
	}
	return 'Das hat nicht geklappt. Bitte versuche es noch einmal.';
}

/** Erlaubt nur interne Pfade als Weiterleitungsziel (kein offener Redirect). */
export function safeRedirect(target: string | null | undefined, fallback = '/'): string {
	if (!target || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) {
		return fallback;
	}
	return target;
}
