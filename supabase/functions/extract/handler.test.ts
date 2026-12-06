// Tests der Edge Function `extract` mit nachgebautem Claude-Client. Ausführen: pnpm test:functions
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import type { GiveawayExtraction } from '../_shared/extraction-schema.ts';
import type { TbErgebnis } from './teilnahmebedingungen.ts';
import {
	createHandler,
	TAGESLIMIT,
	type Abhaengigkeiten,
	type ProtokollEintrag
} from './handler.ts';

const ORIGIN = 'https://app.example';
const JETZT = new Date('2026-12-02T21:30:00Z'); // Mittwoch, 22:30 Uhr in Berlin

const ROH: GiveawayExtraction = {
	ist_gewinnspiel: true,
	veranstalter: '  @kaffeeroesterei ',
	gewinn: 'Jahresvorrat Kaffee',
	ende: '2026-12-24T23:59',
	ende_unsicher: false,
	regionen: ['DE', 'AT', 'DE'],
	min_alter: 18,
	aufgaben: ['folgen', 'kommentieren'],
	teilnahmebedingungen_url: 'Link in Bio',
	teilnahmebedingungen_hinweis: null,
	warnungen: ['Kauf nötig', ''],
	unsichere_felder: []
};

type Antwort = {
	stop_reason: string;
	parsed_output: GiveawayExtraction | null;
	usage: { input_tokens: number; output_tokens: number };
};

function setup(
	opts: {
		antwort?: Antwort | (() => never);
		/** Weitere Antworten für den zweiten Durchlauf. */
		danach?: Array<Antwort | (() => never)>;
		aufrufe?: number;
		ohneClaude?: boolean;
		tb?: Record<string, TbErgebnis>;
	} = {}
) {
	const aufrufe: unknown[] = [];
	const geladen: string[] = [];
	const protokoll: ProtokollEintrag[] = [];
	const antwort = opts.antwort ?? {
		stop_reason: 'end_turn',
		parsed_output: ROH,
		usage: { input_tokens: 1200, output_tokens: 300 }
	};
	const antworten = [antwort, ...(opts.danach ?? [])];
	const claude = {
		messages: {
			parse(params: unknown) {
				aufrufe.push(params);
				const antwort = antworten[Math.min(aufrufe.length, antworten.length) - 1];
				if (typeof antwort !== 'function') return Promise.resolve(antwort);
				try {
					antwort();
				} catch (err) {
					return Promise.reject(err);
				}
			}
		}
	} as unknown as Pick<Anthropic, 'messages'>;
	const deps: Abhaengigkeiten = {
		claude: opts.ohneClaude ? null : claude,
		erlaubteOrigins: [ORIGIN],
		jetzt: () => JETZT,
		nutzerAusToken: (token) => Promise.resolve(token === 'gut' ? 'user-1' : null),
		aufrufeHeute: () => Promise.resolve(opts.aufrufe ?? 0),
		protokolliere: (eintrag) => {
			protokoll.push(eintrag);
			return Promise.resolve();
		},
		ladeTb: (url) => {
			geladen.push(url);
			return Promise.resolve(opts.tb?.[url] ?? { fehler: 'die Seite ist nicht erreichbar' });
		}
	};
	return { handle: createHandler(deps), aufrufe, protokoll, geladen };
}

function anfrage(body: unknown, token = 'gut', origin = ORIGIN): Request {
	return new Request('http://localhost/extract', {
		method: 'POST',
		headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
}

const TB_URL = 'https://marke.example/teilnahmebedingungen';
const TB_TEXT =
	'Teilnahmeschluss ist der 20.12.2026 um 18:00 Uhr. Teilnahme ab 18 mit Wohnsitz in DE.';

function nachricht(aufruf: unknown) {
	const params = aufruf as Anthropic.MessageCreateParams;
	const inhalt = params.messages[0].content as Anthropic.ContentBlockParam[];
	return { inhalt, text: (inhalt.at(-1) as Anthropic.TextBlockParam).text };
}

const GUELTIG = {
	url: 'https://www.instagram.com/p/AbCdE12345/?igsh=xyz',
	text: 'Wir verlosen einen Jahresvorrat Kaffee! Folgt uns und kommentiert. Ende 24.12.',
	bilder: [{ media_type: 'image/jpeg', data: 'aGFsbG8=' }]
};

Deno.test('Preflight erlaubt nur die App-Domain', async () => {
	const { handle } = setup();
	const ok = await handle(
		new Request('http://x', { method: 'OPTIONS', headers: { origin: ORIGIN } })
	);
	assert.equal(ok.status, 204);
	assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
	const fremd = await handle(
		new Request('http://x', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })
	);
	assert.equal(fremd.headers.get('access-control-allow-origin'), null);
});

Deno.test('Ohne gültige Anmeldung 401, Claude wird nicht gefragt', async () => {
	const { handle, aufrufe } = setup();
	const res = await handle(anfrage(GUELTIG, 'falsch'));
	assert.equal(res.status, 401);
	assert.equal((await res.json()).code, 'anmeldung');
	assert.equal(aufrufe.length, 0);
});

Deno.test('Ungültige Eingaben werden abgelehnt', async () => {
	const { handle, aufrufe } = setup();
	const faelle: Array<[unknown, string]> = [
		['kein json', 'eingabe'],
		[{ url: 'https://example.com/x', text: 'Gewinnspiel' }, 'kein_link'],
		[{ url: GUELTIG.url }, 'kein_inhalt'],
		[{}, 'kein_inhalt'],
		[{ url: GUELTIG.url, text: 'x'.repeat(5001) }, 'eingabe'],
		[{ ...GUELTIG, bilder: Array(4).fill(GUELTIG.bilder[0]) }, 'eingabe'],
		[{ ...GUELTIG, bilder: [{ media_type: 'image/gif', data: 'aGFsbG8=' }] }, 'eingabe'],
		[{ ...GUELTIG, bilder: [{ media_type: 'image/jpeg', data: 'kein base64!' }] }, 'eingabe'],
		[{ ...GUELTIG, teilnahmebedingungen_url: 'javascript:alert(1)' }, 'eingabe'],
		[{ ...GUELTIG, teilnahmebedingungen_url: 'siehe Website' }, 'eingabe'],
		[{ url: GUELTIG.url, teilnahmebedingungen_url: '   ' }, 'kein_inhalt']
	];
	for (const [body, code] of faelle) {
		const res = await handle(anfrage(body));
		assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
		assert.equal((await res.json()).code, code);
	}
	assert.equal(aufrufe.length, 0);
});

Deno.test('Tageslimit greift vor dem Claude-Aufruf und vor dem Laden der TB', async () => {
	const { handle, aufrufe, protokoll, geladen } = setup({ aufrufe: TAGESLIMIT });
	const res = await handle(anfrage({ ...GUELTIG, teilnahmebedingungen_url: TB_URL }));
	assert.equal(res.status, 429);
	assert.equal((await res.json()).code, 'limit');
	assert.equal(aufrufe.length, 0);
	assert.equal(protokoll.length, 0);
	assert.equal(geladen.length, 0);
});

Deno.test('Ohne API-Key: 503 mit Hinweis auf Handeingabe', async () => {
	const { handle } = setup({ ohneClaude: true });
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 503);
	assert.equal((await res.json()).code, 'nicht_eingerichtet');
});

Deno.test('Erfolg: Anfrage an Claude und bereinigtes Ergebnis', async () => {
	const { handle, aufrufe, protokoll } = setup();
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
	const { daten } = await res.json();
	assert.deepEqual(daten, {
		ist_gewinnspiel: true,
		veranstalter: '@kaffeeroesterei',
		gewinn: 'Jahresvorrat Kaffee',
		ende: '2026-12-24T23:59',
		ende_unsicher: false,
		regionen: ['DE', 'AT'],
		min_alter: 18,
		aufgaben: ['folgen', 'kommentieren'],
		teilnahmebedingungen_url: null,
		warnungen: ['Kauf nötig'],
		unsichere_felder: ['teilnahmebedingungen_url']
	});

	assert.equal(aufrufe.length, 1);
	const params = aufrufe[0] as Anthropic.MessageCreateParams;
	assert.equal(params.model, 'claude-haiku-5-5');
	assert.equal(params.output_config?.effort, 'low');
	assert.equal(params.output_config?.format?.type, 'json_schema');
	assert.equal('temperature' in params, false);
	const inhalt = params.messages[0].content as Anthropic.ContentBlockParam[];
	assert.equal(inhalt[0].type, 'image');
	const text = inhalt.at(-1) as Anthropic.TextBlockParam;
	assert.match(text.text, /Mittwoch, 2\. Dezember 2026, 22:30 Uhr/);
	// Tracking-Parameter sind entfernt, der Post-Text steht abgegrenzt in der Nachricht.
	assert.match(text.text, /Link zum Post: https:\/\/www\.instagram\.com\/p\/AbCdE12345\/\n/);
	assert.match(text.text, /<post>\nWir verlosen/);

	assert.deepEqual(protokoll, [
		{
			user_id: 'user-1',
			model: 'claude-haiku-5-5',
			input_tokens: 1200,
			output_tokens: 300,
			ok: true
		}
	]);
});

Deno.test('Nur Screenshots ohne Link (aus dem Teilen-Menü)', async () => {
	for (const url of [undefined, '', '   ']) {
		const { handle, aufrufe } = setup();
		const res = await handle(anfrage({ url, bilder: GUELTIG.bilder }));
		assert.equal(res.status, 200, `url: ${JSON.stringify(url)}`);
		const params = aufrufe[0] as Anthropic.MessageCreateParams;
		const inhalt = params.messages[0].content as Anthropic.ContentBlockParam[];
		const text = inhalt.at(-1) as Anthropic.TextBlockParam;
		assert.match(text.text, /Link zum Post: nicht angegeben\./);
		assert.match(text.text, /Kein Text kopiert, nur Screenshots\./);
	}
});

Deno.test('Ablehnung oder abgeschnittene Antwort: 422, protokolliert als Fehlschlag', async () => {
	for (const stop_reason of ['refusal', 'max_tokens']) {
		const { handle, protokoll } = setup({
			antwort: { stop_reason, parsed_output: null, usage: { input_tokens: 900, output_tokens: 10 } }
		});
		const res = await handle(anfrage(GUELTIG));
		assert.equal(res.status, 422);
		assert.equal((await res.json()).code, 'nicht_lesbar');
		assert.deepEqual(protokoll[0], {
			user_id: 'user-1',
			model: 'claude-haiku-5-5',
			input_tokens: 900,
			output_tokens: 10,
			ok: false
		});
	}
});

Deno.test('Antwort passt nicht zum Schema: 422', async () => {
	const { handle, protokoll } = setup({
		antwort: () => {
			throw new Anthropic.AnthropicError('Failed to parse structured output');
		}
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 422);
	assert.equal(protokoll[0].ok, false);
});

function fehlerAntwort(type: string, message: string) {
	return { type: 'error', error: { type, message } };
}

Deno.test('Kontoprobleme (Guthaben, Key, Limit): 503 ki_konto, Grund im Log', async () => {
	const faelle = [
		new Anthropic.BadRequestError(
			400,
			fehlerAntwort(
				'invalid_request_error',
				'Your credit balance is too low to access the Anthropic API.'
			),
			undefined,
			new Headers()
		),
		new Anthropic.AuthenticationError(
			401,
			fehlerAntwort('authentication_error', 'invalid x-api-key'),
			undefined,
			new Headers()
		),
		new Anthropic.PermissionDeniedError(
			403,
			fehlerAntwort('permission_error', 'not allowed'),
			undefined,
			new Headers()
		)
	];
	const original = console.error;
	const zeilen: string[] = [];
	console.error = (...args: unknown[]) => zeilen.push(args.join(' '));
	try {
		for (const fehler of faelle) {
			const { handle, protokoll } = setup({
				antwort: () => {
					throw fehler;
				}
			});
			const res = await handle(anfrage(GUELTIG));
			assert.equal(res.status, 503);
			assert.equal((await res.json()).code, 'ki_konto');
			assert.equal(protokoll[0].ok, false);
		}
	} finally {
		console.error = original;
	}
	assert.match(zeilen[0], /400 invalid_request_error .*credit balance is too low/);
});

Deno.test('Überlastung oder Verbindungsfehler: 503, ungültige Anfrage: 500', async () => {
	const ueberlastet = setup({
		antwort: () => {
			throw new Anthropic.RateLimitError(429, undefined, 'rate limited', new Headers());
		}
	});
	assert.equal((await ueberlastet.handle(anfrage(GUELTIG))).status, 503);

	const getrennt = setup({
		antwort: () => {
			throw new Anthropic.APIConnectionError({ message: 'offline' });
		}
	});
	assert.equal((await getrennt.handle(anfrage(GUELTIG))).status, 503);

	const ungueltig = setup({
		antwort: () => {
			throw new Anthropic.BadRequestError(
				400,
				fehlerAntwort('invalid_request_error', 'output_config.format: invalid schema'),
				undefined,
				new Headers()
			);
		}
	});
	const res = await ungueltig.handle(anfrage(GUELTIG));
	assert.equal(res.status, 500);
	assert.equal((await res.json()).code, 'intern');
});

Deno.test('Eigene TB als Text: in der Nachricht, eigener Link bleibt', async () => {
	const { handle, aufrufe, geladen, protokoll } = setup({
		tb: { [TB_URL]: { art: 'text', text: TB_TEXT } }
	});
	const res = await handle(anfrage({ ...GUELTIG, teilnahmebedingungen_url: ` ${TB_URL} ` }));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, { gelesen: true, gefunden: false });
	assert.equal(body.daten.teilnahmebedingungen_url, TB_URL);
	// „Link in Bio“ der KI macht das Feld sonst unsicher; der eigene Link ist es nicht.
	assert.deepEqual(body.daten.unsichere_felder, []);
	assert.deepEqual(geladen, [TB_URL]);
	assert.equal(aufrufe.length, 1);
	assert.equal(protokoll.length, 1);
	const { inhalt, text } = nachricht(aufrufe[0]);
	assert.deepEqual(
		inhalt.map((b) => b.type),
		['image', 'text']
	);
	assert.ok(
		text.includes(
			`Teilnahmebedingungen von ${TB_URL}:\n<teilnahmebedingungen>\n${TB_TEXT}\n</teilnahmebedingungen>`
		)
	);
	assert.ok(text.indexOf('<post>') < text.indexOf('<teilnahmebedingungen>'));
});

Deno.test('Eigene TB als PDF: Dokument nach den Bildern', async () => {
	const { handle, aufrufe } = setup({ tb: { [TB_URL]: { art: 'pdf', base64: 'JVBERi0xLjc=' } } });
	const res = await handle(anfrage({ ...GUELTIG, teilnahmebedingungen_url: TB_URL }));
	assert.equal(res.status, 200);
	const { inhalt, text } = nachricht(aufrufe[0]);
	assert.deepEqual(
		inhalt.map((b) => b.type),
		['image', 'document', 'text']
	);
	const dokument = inhalt[1] as Anthropic.DocumentBlockParam;
	assert.deepEqual(dokument.source, {
		type: 'base64',
		media_type: 'application/pdf',
		data: 'JVBERi0xLjc='
	});
	assert.match(
		text,
		/Die Teilnahmebedingungen von https:\/\/marke\.example\/teilnahmebedingungen liegen als PDF bei\./
	);
});

Deno.test('Eigene TB nicht ladbar: Post wird trotzdem ausgewertet', async () => {
	const { handle, aufrufe } = setup({
		tb: { [TB_URL]: { fehler: 'die Seite antwortet mit Fehler 404' } }
	});
	const res = await handle(anfrage({ ...GUELTIG, teilnahmebedingungen_url: TB_URL }));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, {
		gelesen: false,
		gefunden: false,
		grund: 'die Seite antwortet mit Fehler 404'
	});
	assert.equal(body.daten.teilnahmebedingungen_url, TB_URL);
	assert.equal(aufrufe.length, 1);
	assert.ok(!nachricht(aufrufe[0]).text.includes('<teilnahmebedingungen>'));
});

Deno.test('Nur Post-Link und TB, ohne Text und Screenshots', async () => {
	const gut = setup({ tb: { [TB_URL]: { art: 'text', text: TB_TEXT } } });
	const res = await gut.handle(anfrage({ url: GUELTIG.url, teilnahmebedingungen_url: TB_URL }));
	assert.equal(res.status, 200);
	assert.match(
		nachricht(gut.aufrufe[0]).text,
		/weder Text noch Screenshots, nur die Teilnahmebedingungen/
	);

	const schlecht = setup();
	const fehler = await schlecht.handle(
		anfrage({ url: GUELTIG.url, teilnahmebedingungen_url: TB_URL })
	);
	assert.equal(fehler.status, 422);
	const body = await fehler.json();
	assert.equal(body.code, 'tb_nicht_lesbar');
	assert.match(body.fehler, /\(die Seite ist nicht erreichbar\)/);
	assert.equal(schlecht.aufrufe.length, 0);
});

const MIT_TB: GiveawayExtraction = { ...ROH, teilnahmebedingungen_url: TB_URL };
const NACH_TB: GiveawayExtraction = {
	...ROH,
	ende: '2026-12-20T18:00',
	teilnahmebedingungen_url: TB_URL,
	warnungen: ['Post und Teilnahmebedingungen nennen verschiedene Enddaten'],
	unsichere_felder: ['ende']
};
const usage = { input_tokens: 1000, output_tokens: 200 };

Deno.test('TB-Link im Post gefunden: laden und zweiter Durchlauf mit TB', async () => {
	const { handle, aufrufe, protokoll, geladen } = setup({
		antwort: { stop_reason: 'end_turn', parsed_output: MIT_TB, usage },
		danach: [{ stop_reason: 'end_turn', parsed_output: NACH_TB, usage }],
		tb: { [TB_URL]: { art: 'text', text: TB_TEXT } }
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, { gelesen: true, gefunden: true });
	assert.equal(body.daten.ende, '2026-12-20T18:00');
	assert.equal(body.daten.teilnahmebedingungen_url, TB_URL);
	assert.deepEqual(body.daten.warnungen, [
		'Post und Teilnahmebedingungen nennen verschiedene Enddaten'
	]);
	assert.deepEqual(geladen, [TB_URL]);
	assert.equal(aufrufe.length, 2);
	assert.ok(!nachricht(aufrufe[0]).text.includes('<teilnahmebedingungen>'));
	assert.ok(nachricht(aufrufe[1]).text.includes(TB_TEXT));
	// Beide Aufrufe zählen fürs Tageslimit.
	assert.deepEqual(
		protokoll.map((p) => p.ok),
		[true, true]
	);
});

Deno.test('Gefundene TB nicht ladbar: erstes Ergebnis mit Grund', async () => {
	const { handle, aufrufe } = setup({
		antwort: { stop_reason: 'end_turn', parsed_output: MIT_TB, usage }
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, {
		gelesen: false,
		gefunden: true,
		grund: 'die Seite ist nicht erreichbar'
	});
	assert.equal(body.daten.ende, '2026-12-24T23:59');
	assert.equal(aufrufe.length, 1);
});

Deno.test('Zweiter Durchlauf scheitert: erstes Ergebnis bleibt', async () => {
	const { handle, protokoll } = setup({
		antwort: { stop_reason: 'end_turn', parsed_output: MIT_TB, usage },
		danach: [
			() => {
				throw new Anthropic.APIConnectionError({ message: 'offline' });
			}
		],
		tb: { [TB_URL]: { art: 'text', text: TB_TEXT } }
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.equal(body.daten.ende, '2026-12-24T23:59');
	assert.equal(body.teilnahmebedingungen.gelesen, false);
	assert.match(body.teilnahmebedingungen.grund, /KI/);
	assert.deepEqual(
		protokoll.map((p) => p.ok),
		[true, false]
	);
});

Deno.test('TB-Link ohne https im Post: mit https laden und mitlesen', async () => {
	const ohneSchema = 'www.marke.example/teilnahmebedingungen';
	const mitSchema = `https://${ohneSchema}`;
	const { handle, aufrufe, geladen } = setup({
		antwort: {
			stop_reason: 'end_turn',
			parsed_output: { ...ROH, teilnahmebedingungen_url: ohneSchema },
			usage
		},
		danach: [
			{
				stop_reason: 'end_turn',
				parsed_output: { ...NACH_TB, teilnahmebedingungen_url: ohneSchema },
				usage
			}
		],
		tb: { [mitSchema]: { art: 'text', text: TB_TEXT } }
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, { gelesen: true, gefunden: true });
	assert.equal(body.daten.teilnahmebedingungen_url, mitSchema);
	assert.equal(body.daten.ende, '2026-12-20T18:00');
	assert.deepEqual(geladen, [mitSchema]);
	assert.equal(aufrufe.length, 2);
	assert.ok(nachricht(aufrufe[1]).text.includes(`Teilnahmebedingungen von ${mitSchema}:`));
});

Deno.test('Eigener TB-Link ohne https wird akzeptiert und mit https geladen', async () => {
	const { handle, geladen } = setup({ tb: { [TB_URL]: { art: 'text', text: TB_TEXT } } });
	const res = await handle(
		anfrage({ ...GUELTIG, teilnahmebedingungen_url: 'marke.example/teilnahmebedingungen' })
	);
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(body.teilnahmebedingungen, { gelesen: true, gefunden: false });
	assert.equal(body.daten.teilnahmebedingungen_url, TB_URL);
	assert.deepEqual(geladen, [TB_URL]);
});

const LINK_IN_BIO: GiveawayExtraction = {
	...ROH,
	teilnahmebedingungen_url: null,
	teilnahmebedingungen_hinweis: 'Teilnahmebedingungen über den Link in der Bio'
};

Deno.test('„Link in Bio“: Hinweis als erste Warnung, Feld markiert, nichts geladen', async () => {
	const { handle, geladen, aufrufe } = setup({
		antwort: { stop_reason: 'end_turn', parsed_output: LINK_IN_BIO, usage }
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.equal(body.teilnahmebedingungen, null);
	assert.equal(body.daten.teilnahmebedingungen_url, null);
	assert.deepEqual(body.daten.warnungen, [
		'Teilnahmebedingungen über den Link in der Bio',
		'Kauf nötig'
	]);
	assert.deepEqual(body.daten.unsichere_felder, ['teilnahmebedingungen_url']);
	assert.equal(geladen.length, 0);
	assert.equal(aufrufe.length, 1);
});

Deno.test('„Link in Bio“ mit eigenem TB-Link: kein Hinweis, keine Markierung', async () => {
	const { handle } = setup({
		antwort: { stop_reason: 'end_turn', parsed_output: LINK_IN_BIO, usage },
		tb: { [TB_URL]: { art: 'text', text: TB_TEXT } }
	});
	const res = await handle(anfrage({ ...GUELTIG, teilnahmebedingungen_url: TB_URL }));
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.equal(body.daten.teilnahmebedingungen_url, TB_URL);
	assert.deepEqual(body.daten.warnungen, ['Kauf nötig']);
	assert.deepEqual(body.daten.unsichere_felder, []);
});

Deno.test('Instagram-Links gelten nicht als Teilnahmebedingungen zum Laden', async () => {
	const { handle, geladen, aufrufe } = setup({
		antwort: {
			stop_reason: 'end_turn',
			parsed_output: { ...ROH, teilnahmebedingungen_url: 'https://www.instagram.com/marke/' },
			usage
		}
	});
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 200);
	assert.equal((await res.json()).teilnahmebedingungen, null);
	assert.equal(geladen.length, 0);
	assert.equal(aufrufe.length, 1);
});
