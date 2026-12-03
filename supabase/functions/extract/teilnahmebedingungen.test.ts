// Tests für das Laden der Teilnahmebedingungen, ohne Netz. Ausführen: pnpm check:functions
import assert from 'node:assert/strict';
import {
	googleExport,
	htmlZuText,
	istPrivateAdresse,
	type LadeOptionen,
	ladeTeilnahmebedingungen,
	MAX_BYTES,
	MAX_ZEICHEN,
	pruefeZiel
} from './teilnahmebedingungen.ts';

const LANG = 'Teilnahmeberechtigt sind Personen ab 18 Jahren mit Wohnsitz in Deutschland. '.repeat(
	5
);

type Antwort = { status?: number; headers?: Record<string, string>; body?: BodyInit | null };

/** Nachgebautes `fetch`: Antworten je URL, merkt sich alle Aufrufe. */
function netz(antworten: Record<string, Antwort>) {
	const aufrufe: Array<{ url: string; init?: RequestInit }> = [];
	const fetch = ((input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		aufrufe.push({ url, init });
		const a = antworten[url];
		if (!a) {
			return Promise.reject(new TypeError('error sending request for url'));
		}
		const { status = 200, headers = {}, body = '' } = a;
		return Promise.resolve(new Response(body, { status, headers }));
	}) as typeof globalThis.fetch;
	return { fetch, aufrufe };
}

const html = (body: string, headers: Record<string, string> = {}): Antwort => ({
	headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
	body
});

Deno.test('htmlZuText: Skripte raus, Absätze und Listen bleiben, Entities dekodiert', () => {
	const text = htmlZuText(`<!doctype html><html><head><title>TB</title>
		<style>p{color:red}</style><script>alert("x")</script></head>
		<body><!-- Kommentar --><h1>Teilnahmebedingungen</h1>
		<p>Gewinn: 1&times; Kaffeemaschine im Wert von 300&nbsp;&euro;.</p>
		<p>Ende: 24.12.2026, 23:59&nbsp;Uhr<br>Teilnahme ab 18 &amp; nur in &Ouml;sterreich&#x2F;Deutschland &#8211; &bdquo;DACH&ldquo;</p>
		<ul><li>Folgen</li><li>Kommentieren</li></ul><noscript>Bitte JS</noscript><svg><text>x</text></svg></body></html>`);
	assert.equal(
		text,
		'TB\n\nTeilnahmebedingungen\n\nGewinn: 1× Kaffeemaschine im Wert von 300 €.\n\nEnde: 24.12.2026, 23:59 Uhr\nTeilnahme ab 18 & nur in Österreich/Deutschland – „DACH“\n\n• Folgen\n• Kommentieren'
	);
	assert.ok(!text.includes('alert') && !text.includes('color') && !text.includes('Bitte JS'));
});

Deno.test('pruefeZiel: nur öffentliche http(s)-Adressen ohne eigenen Port', () => {
	const gesperrt = [
		'ftp://example.com/tb',
		'file:///etc/passwd',
		'http://localhost/tb',
		'http://127.0.0.1/tb',
		'http://2130706433/tb', // = 127.0.0.1
		'http://0x7f.1/tb',
		'http://[::1]/tb',
		'http://169.254.169.254/latest/meta-data',
		'http://kong/rest/v1',
		'https://example.com:8443/tb',
		'https://nutzer:pw@example.com/tb',
		'https://drucker.local/tb',
		'https://db.internal/tb',
		'https://fritz.box.home.arpa/'
	];
	for (const adresse of gesperrt) {
		assert.notEqual(pruefeZiel(new URL(adresse)), null, adresse);
	}
	assert.equal(pruefeZiel(new URL('https://www.example.com/tb?x=1')), null);
	assert.equal(pruefeZiel(new URL('http://example.de/tb.pdf')), null);
	// Lokaler Testmodus
	assert.equal(pruefeZiel(new URL('http://127.0.0.1:8799/tb'), true), null);
	assert.notEqual(pruefeZiel(new URL('http://10.0.0.1/tb'), true), null);
});

Deno.test('istPrivateAdresse', () => {
	for (const ip of [
		'10.1.2.3',
		'127.0.0.1',
		'172.20.0.5',
		'192.168.1.1',
		'169.254.169.254',
		'100.64.0.1',
		'0.0.0.0',
		'::1',
		'fd00::1',
		'fe80::1',
		'::ffff:10.0.0.1'
	]) {
		assert.equal(istPrivateAdresse(ip), true, ip);
	}
	for (const ip of ['93.184.216.34', '172.32.0.1', '2a00:1450:4001::200e']) {
		assert.equal(istPrivateAdresse(ip), false, ip);
	}
});

Deno.test('googleExport: Docs als Text, Drive als Download', () => {
	assert.equal(
		googleExport('https://docs.google.com/document/d/1AbCdEfGhIjKlMn_opq/edit?usp=sharing'),
		'https://docs.google.com/document/d/1AbCdEfGhIjKlMn_opq/export?format=txt'
	);
	assert.equal(
		googleExport('https://drive.google.com/file/d/1XyZ-abcdefghijk/view?usp=drive_link'),
		'https://drive.google.com/uc?export=download&id=1XyZ-abcdefghijk'
	);
	assert.equal(
		googleExport('https://drive.google.com/open?id=1XyZ-abcdefghijk'),
		'https://drive.google.com/uc?export=download&id=1XyZ-abcdefghijk'
	);
	assert.equal(googleExport('https://example.com/tb'), 'https://example.com/tb');
	assert.equal(googleExport('kein link'), 'kein link');
});

Deno.test('HTML-Seite wird als Text geliefert, mit sicheren Optionen abgerufen', async () => {
	const { fetch, aufrufe } = netz({ 'https://marke.example/tb': html(`<p>${LANG}</p>`) });
	const ergebnis = await ladeTeilnahmebedingungen('https://marke.example/tb', { fetch });
	assert.deepEqual(ergebnis, { art: 'text', text: LANG.trim() });
	assert.equal(aufrufe[0].init?.redirect, 'manual');
	assert.ok(aufrufe[0].init?.signal);
});

Deno.test('Zeichensatz aus Header oder <meta>, auch Latin-1', async () => {
	const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
	const text = `Gewinnspiel für Österreich. ${LANG}`;
	const { fetch } = netz({
		'https://a.example/tb': {
			headers: { 'content-type': 'text/html; charset=iso-8859-1' },
			body: latin1(`<p>${text}</p>`)
		},
		'https://b.example/tb': {
			headers: { 'content-type': 'text/html' },
			body: latin1(`<meta charset="windows-1252"><p>${text}</p>`)
		}
	});
	for (const adresse of ['https://a.example/tb', 'https://b.example/tb']) {
		const ergebnis = await ladeTeilnahmebedingungen(adresse, { fetch });
		assert.ok(
			'text' in ergebnis && ergebnis.text.startsWith('Gewinnspiel für Österreich.'),
			adresse
		);
	}
});

Deno.test('PDF wird als base64 geliefert, auch ohne passenden Content-Type', async () => {
	const pdf = new TextEncoder().encode('%PDF-1.7\n…Teilnahmebedingungen…');
	const { fetch } = netz({
		'https://a.example/tb.pdf': { headers: { 'content-type': 'application/pdf' }, body: pdf },
		'https://b.example/download': {
			headers: { 'content-type': 'application/octet-stream' },
			body: pdf
		}
	});
	for (const adresse of ['https://a.example/tb.pdf', 'https://b.example/download']) {
		const ergebnis = await ladeTeilnahmebedingungen(adresse, { fetch });
		assert.ok('base64' in ergebnis, adresse);
		assert.equal(
			new TextDecoder().decode(Uint8Array.from(atob(ergebnis.base64), (c) => c.charCodeAt(0))),
			new TextDecoder().decode(pdf)
		);
	}
});

Deno.test('Langer Text wird gekürzt, fast leerer Text gemeldet', async () => {
	const { fetch } = netz({
		'https://lang.example/tb': {
			headers: { 'content-type': 'text/plain' },
			body: 'a'.repeat(MAX_ZEICHEN + 500)
		},
		'https://leer.example/tb': html('<div id="app"></div><script>render()</script>')
	});
	const lang = await ladeTeilnahmebedingungen('https://lang.example/tb', { fetch });
	assert.ok('text' in lang && lang.text.length === MAX_ZEICHEN + '\n[gekürzt]'.length);
	const leer = await ladeTeilnahmebedingungen('https://leer.example/tb', { fetch });
	assert.deepEqual(leer, {
		fehler: 'die Seite enthält kaum Text, sie braucht vermutlich JavaScript'
	});
});

Deno.test('Zu große Seiten und fremde Formate werden abgelehnt', async () => {
	const { fetch } = netz({
		'https://gross.example/angesagt': html('x', { 'content-length': String(MAX_BYTES + 1) }),
		'https://gross.example/gestreamt': {
			headers: { 'content-type': 'text/html' },
			body: new Uint8Array(MAX_BYTES + 10)
		},
		'https://bild.example/tb.jpg': { headers: { 'content-type': 'image/jpeg' }, body: 'jpg' }
	});
	for (const adresse of ['https://gross.example/angesagt', 'https://gross.example/gestreamt']) {
		assert.deepEqual(await ladeTeilnahmebedingungen(adresse, { fetch }), {
			fehler: 'die Seite ist größer als 4 MB'
		});
	}
	assert.deepEqual(await ladeTeilnahmebedingungen('https://bild.example/tb.jpg', { fetch }), {
		fehler: 'das Format wird nicht unterstützt'
	});
});

Deno.test('Weiterleitungen: höchstens 3, jedes Ziel wird neu geprüft', async () => {
	const weiter = (ziel: string): Antwort => ({ status: 302, headers: { location: ziel } });
	const { fetch, aufrufe } = netz({
		'https://kurz.example/tb': weiter('/lang'),
		'https://kurz.example/lang': weiter('https://marke.example/tb'),
		'https://marke.example/tb': html(`<p>${LANG}</p>`),
		'https://boese.example/tb': weiter('http://169.254.169.254/latest/meta-data'),
		'https://kreis.example/1': weiter('/2'),
		'https://kreis.example/2': weiter('/3'),
		'https://kreis.example/3': weiter('/4'),
		'https://kreis.example/4': weiter('/5')
	});
	const ok = await ladeTeilnahmebedingungen('https://kurz.example/tb', { fetch });
	assert.ok('text' in ok);
	assert.deepEqual(
		aufrufe.map((a) => a.url),
		['https://kurz.example/tb', 'https://kurz.example/lang', 'https://marke.example/tb']
	);

	aufrufe.length = 0;
	const boese = await ladeTeilnahmebedingungen('https://boese.example/tb', { fetch });
	assert.deepEqual(boese, { fehler: 'dieser Link wird aus Sicherheitsgründen nicht geladen' });
	assert.equal(aufrufe.length, 1, 'die interne Adresse wird nie abgerufen');

	const kreis = await ladeTeilnahmebedingungen('https://kreis.example/1', { fetch });
	assert.deepEqual(kreis, { fehler: 'zu viele Weiterleitungen' });
});

Deno.test('Namen, die auf private Adressen zeigen, werden nicht abgerufen', async () => {
	const { fetch, aufrufe } = netz({ 'https://intern.example/tb': html(`<p>${LANG}</p>`) });
	const opt: LadeOptionen = {
		fetch,
		resolveDns: (host) =>
			Promise.resolve(host === 'intern.example' ? ['10.0.0.5'] : ['93.184.216.34'])
	};
	assert.deepEqual(await ladeTeilnahmebedingungen('https://intern.example/tb', opt), {
		fehler: 'dieser Link wird aus Sicherheitsgründen nicht geladen'
	});
	assert.equal(aufrufe.length, 0);
	// Scheitert die Auflösung selbst, entscheidet der Abruf.
	const ohneDns = await ladeTeilnahmebedingungen('https://intern.example/tb', {
		fetch,
		resolveDns: () => Promise.reject(new Error('nicht erlaubt'))
	});
	assert.ok('text' in ohneDns);
});

Deno.test('Fehler beim Abruf werden als kurzer Grund gemeldet', async () => {
	const { fetch } = netz({
		'https://weg.example/tb': { status: 404, body: 'nicht da' },
		'https://privat.example/tb': { status: 403, body: 'nein' }
	});
	assert.deepEqual(await ladeTeilnahmebedingungen('https://weg.example/tb', { fetch }), {
		fehler: 'die Seite antwortet mit Fehler 404'
	});
	assert.deepEqual(await ladeTeilnahmebedingungen('https://privat.example/tb', { fetch }), {
		fehler: 'die Seite ist nicht öffentlich'
	});
	assert.deepEqual(await ladeTeilnahmebedingungen('https://unbekannt.example/tb', { fetch }), {
		fehler: 'die Seite ist nicht erreichbar'
	});
	assert.deepEqual(await ladeTeilnahmebedingungen('kein link', { fetch }), {
		fehler: 'der Link ist ungültig'
	});
	// Zeitlimit: echter Timer, der Abruf hängt, bis er abgebrochen wird.
	const lahm = await ladeTeilnahmebedingungen('https://lahm.example/tb', {
		fetch: (_url, init) =>
			new Promise((_, reject) =>
				init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
			),
		timeoutMs: 20
	});
	assert.deepEqual(lahm, { fehler: 'die Seite hat zu lange gebraucht' });
});
