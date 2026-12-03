// Lädt die Teilnahmebedingungen eines Gewinnspiels, damit die KI sie mitlesen kann.
//
// Der Link kommt von Nutzern oder aus dem Post, also von außen. Deshalb nur öffentliche Adressen
// (kein localhost, keine IPs, keine internen Namen), Weiterleitungen von Hand mit erneuter Prüfung,
// feste Grenzen für Zeit und Größe. Ins Log kommen nie Link oder Inhalt.

export type TbInhalt = { art: 'text'; text: string } | { art: 'pdf'; base64: string };
/** `fehler` ist ein kurzer Grund auf Deutsch, kleingeschrieben, für „… (Grund)“ in der App. */
export type TbErgebnis = TbInhalt | { fehler: string };

export interface LadeOptionen {
	fetch: typeof fetch;
	/** Löst einen Namen in IP-Adressen auf. Fehlt er oder scheitert er, wird nur der Name geprüft. */
	resolveDns?: (host: string) => Promise<string[]>;
	/** Nur für den lokalen Test: erlaubt localhost und 127.0.0.1 mit beliebigem Port. */
	erlaubeLocalhost?: boolean;
	timeoutMs?: number;
}

export const MAX_BYTES = 4 * 1024 * 1024;
export const MAX_ZEICHEN = 40_000;
export const MIN_ZEICHEN = 200;
export const MAX_WEITERLEITUNGEN = 3;
const TIMEOUT_MS = 8000;
const USER_AGENT = 'Mozilla/5.0 (compatible; Gewinnspiel-Radar/1.0)';

const GESPERRT = 'dieser Link wird aus Sicherheitsgründen nicht geladen';
const ENDUNGEN_INTERN = ['.local', '.localhost', '.internal', '.home.arpa', '.lan'];

function istLokal(host: string): boolean {
	return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

/** Prüft ein Ziel ohne Netz. Liefert den Grund, wenn es nicht geladen werden darf. */
export function pruefeZiel(url: URL, erlaubeLocalhost = false): string | null {
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return GESPERRT;
	if (url.username || url.password) return GESPERRT;
	const host = url.hostname.toLowerCase();
	if (erlaubeLocalhost && istLokal(host)) return null;
	if (url.port) return GESPERRT;
	// IP-Adressen (der URL-Parser schreibt auch Dezimal- und Hex-Formen in diese Form um).
	if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) {
		return GESPERRT;
	}
	if (!host.includes('.') || host === 'localhost') return GESPERRT;
	if (ENDUNGEN_INTERN.some((e) => host.endsWith(e))) return GESPERRT;
	return null;
}

/** Private, lokale und sonst nicht öffentliche Adressen. */
export function istPrivateAdresse(ip: string): boolean {
	const v4 = ip.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i);
	if (v4) {
		const [a, b] = [Number(v4[1]), Number(v4[2])];
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			(a === 192 && b === 0 && Number(v4[3]) === 0) ||
			(a === 198 && (b === 18 || b === 19)) ||
			a >= 224
		);
	}
	const v6 = ip.toLowerCase();
	return (
		v6 === '::' ||
		v6 === '::1' ||
		/^f[cd]/.test(v6) || // fc00::/7
		/^fe[89ab]/.test(v6) // fe80::/10
	);
}

/** Google Docs und Drive liefern als Seite fast nur JavaScript; die Export-Links liefern den Inhalt. */
export function googleExport(adresse: string): string {
	try {
		const url = new URL(adresse);
		if (url.hostname === 'docs.google.com') {
			const doc = url.pathname.match(/^\/document\/d\/([\w-]{10,})/);
			if (doc) {
				return `https://docs.google.com/document/d/${doc[1]}/export?format=txt`;
			}
		}
		if (url.hostname === 'drive.google.com') {
			const id =
				url.pathname.match(/^\/file\/d\/([\w-]{10,})/)?.[1] ??
				(url.pathname === '/open' ? url.searchParams.get('id') : null);
			if (id && /^[\w-]{10,}$/.test(id)) {
				return `https://drive.google.com/uc?export=download&id=${id}`;
			}
		}
	} catch {
		// Ungültig: wird beim Laden gemeldet.
	}
	return adresse;
}

const BENANNT: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	shy: '',
	auml: 'ä',
	ouml: 'ö',
	uuml: 'ü',
	Auml: 'Ä',
	Ouml: 'Ö',
	Uuml: 'Ü',
	szlig: 'ß',
	euro: '€',
	sect: '§',
	ndash: '–',
	mdash: '—',
	bdquo: '„',
	ldquo: '“',
	rdquo: '”',
	sbquo: '‚',
	lsquo: '‘',
	rsquo: '’',
	laquo: '«',
	raquo: '»',
	hellip: '…',
	bull: '•',
	middot: '·',
	deg: '°',
	copy: '©',
	reg: '®',
	trade: '™',
	times: '×',
	eacute: 'é',
	egrave: 'è',
	aacute: 'á',
	agrave: 'à',
	ccedil: 'ç'
};

function dekodiere(text: string): string {
	return text.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi, (treffer, name: string) => {
		if (name.startsWith('#')) {
			const hex = name[1] === 'x' || name[1] === 'X';
			const code = hex ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : treffer;
		}
		return BENANNT[name] ?? treffer;
	});
}

/** Macht aus einer HTML-Seite lesbaren Text mit Absätzen. */
export function htmlZuText(html: string): string {
	return dekodiere(
		html
			.replace(/<!--[\s\S]*?-->/g, ' ')
			.replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1\s*>/gi, ' ')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<li\b[^>]*>/gi, '\n• ')
			.replace(
				/<\/(p|div|h[1-6]|tr|table|ul|ol|section|article|header|footer|main|blockquote|pre|dd|dt|title)\s*>/gi,
				'\n'
			)
			.replace(/<(td|th)\b[^>]*>/gi, ' ')
			.replace(/<[^>]*>/g, '')
	)
		.replace(/[ \t\f\v ]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Zeichensatz aus dem Header oder aus `<meta charset>` in den ersten 2 KB. */
function zeichensatz(bytes: Uint8Array, contentType: string): string {
	const ausHeader = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
	if (ausHeader) return ausHeader;
	const anfang = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
	return anfang.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
}

function dekodiereBytes(bytes: Uint8Array, charset: string): string {
	try {
		return new TextDecoder(charset).decode(bytes);
	} catch {
		return new TextDecoder().decode(bytes);
	}
}

function base64(bytes: Uint8Array): string {
	let binaer = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binaer += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binaer);
}

/** Liest höchstens `max` Bytes; `null`, wenn es mehr sind. */
async function liesBytes(res: Response, max: number): Promise<Uint8Array | null> {
	const angegeben = Number(res.headers.get('content-length'));
	if (angegeben > max) {
		await res.body?.cancel();
		return null;
	}
	if (!res.body) return new Uint8Array();
	const reader = res.body.getReader();
	const teile: Uint8Array[] = [];
	let gesamt = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		gesamt += value.length;
		if (gesamt > max) {
			await reader.cancel();
			return null;
		}
		teile.push(value);
	}
	const alles = new Uint8Array(gesamt);
	let pos = 0;
	for (const teil of teile) {
		alles.set(teil, pos);
		pos += teil.length;
	}
	return alles;
}

function alsText(text: string): TbErgebnis {
	const sauber = text.replace(/\r\n?/g, '\n').trim();
	if (sauber.length < MIN_ZEICHEN) {
		return { fehler: 'die Seite enthält kaum Text, sie braucht vermutlich JavaScript' };
	}
	return {
		art: 'text',
		text: sauber.length > MAX_ZEICHEN ? `${sauber.slice(0, MAX_ZEICHEN)}\n[gekürzt]` : sauber
	};
}

async function werte(res: Response): Promise<TbErgebnis> {
	const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
	const bytes = await liesBytes(res, MAX_BYTES);
	if (!bytes) return { fehler: 'die Seite ist größer als 4 MB' };

	const istPdf =
		contentType.startsWith('application/pdf') ||
		(!contentType.startsWith('text/') &&
			new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-');
	if (istPdf) return { art: 'pdf', base64: base64(bytes) };

	const mime = contentType.split(';')[0].trim();
	if (mime === 'text/plain') {
		return alsText(dekodiereBytes(bytes, zeichensatz(bytes, contentType)));
	}
	if (mime === 'text/html' || mime === 'application/xhtml+xml' || mime === '') {
		return alsText(htmlZuText(dekodiereBytes(bytes, zeichensatz(bytes, contentType))));
	}
	return { fehler: 'das Format wird nicht unterstützt' };
}

async function gesperrtNachDns(url: URL, opt: LadeOptionen): Promise<boolean> {
	if (!opt.resolveDns || (opt.erlaubeLocalhost && istLokal(url.hostname))) {
		return false;
	}
	let adressen: string[];
	try {
		adressen = await opt.resolveDns(url.hostname);
	} catch {
		return false; // Nicht auflösbar: dann scheitert gleich auch der Abruf.
	}
	return adressen.some(istPrivateAdresse);
}

/** Lädt die Teilnahmebedingungen als Text oder PDF. Wirft nie. */
export async function ladeTeilnahmebedingungen(
	adresse: string,
	opt: LadeOptionen
): Promise<TbErgebnis> {
	let url: URL;
	try {
		url = new URL(googleExport(adresse));
	} catch {
		return { fehler: 'der Link ist ungültig' };
	}
	const signal = AbortSignal.timeout(opt.timeoutMs ?? TIMEOUT_MS);
	try {
		for (let weiterleitungen = 0; ; weiterleitungen++) {
			if (pruefeZiel(url, opt.erlaubeLocalhost) || (await gesperrtNachDns(url, opt))) {
				return { fehler: GESPERRT };
			}
			const res = await opt.fetch(url.href, {
				redirect: 'manual',
				signal,
				headers: {
					'user-agent': USER_AGENT,
					accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.1',
					'accept-language': 'de-DE,de;q=0.9,en;q=0.5'
				}
			});
			const ziel = res.headers.get('location');
			if (res.status >= 300 && res.status < 400 && ziel) {
				await res.body?.cancel();
				if (weiterleitungen >= MAX_WEITERLEITUNGEN) {
					return { fehler: 'zu viele Weiterleitungen' };
				}
				try {
					url = new URL(ziel, url);
				} catch {
					return { fehler: 'die Seite leitet auf einen ungültigen Link weiter' };
				}
				continue;
			}
			if (!res.ok) {
				await res.body?.cancel();
				return res.status === 401 || res.status === 403
					? { fehler: 'die Seite ist nicht öffentlich' }
					: { fehler: `die Seite antwortet mit Fehler ${res.status}` };
			}
			return await werte(res);
		}
	} catch {
		return signal.aborted
			? { fehler: 'die Seite hat zu lange gebraucht' }
			: { fehler: 'die Seite ist nicht erreichbar' };
	}
}
