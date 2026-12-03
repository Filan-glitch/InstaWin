// Tests der Edge Function `extract` mit nachgebautem Claude-Client. Ausführen: pnpm test:functions
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import type { GiveawayExtraction } from '../_shared/extraction-schema.ts';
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
		aufrufe?: number;
		ohneClaude?: boolean;
	} = {}
) {
	const aufrufe: unknown[] = [];
	const protokoll: ProtokollEintrag[] = [];
	const antwort = opts.antwort ?? {
		stop_reason: 'end_turn',
		parsed_output: ROH,
		usage: { input_tokens: 1200, output_tokens: 300 }
	};
	const claude = {
		messages: {
			parse(params: unknown) {
				aufrufe.push(params);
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
		}
	};
	return { handle: createHandler(deps), aufrufe, protokoll };
}

function anfrage(body: unknown, token = 'gut', origin = ORIGIN): Request {
	return new Request('http://localhost/extract', {
		method: 'POST',
		headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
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
		[{ ...GUELTIG, bilder: [{ media_type: 'image/jpeg', data: 'kein base64!' }] }, 'eingabe']
	];
	for (const [body, code] of faelle) {
		const res = await handle(anfrage(body));
		assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
		assert.equal((await res.json()).code, code);
	}
	assert.equal(aufrufe.length, 0);
});

Deno.test('Tageslimit greift vor dem Claude-Aufruf', async () => {
	const { handle, aufrufe, protokoll } = setup({ aufrufe: TAGESLIMIT });
	const res = await handle(anfrage(GUELTIG));
	assert.equal(res.status, 429);
	assert.equal((await res.json()).code, 'limit');
	assert.equal(aufrufe.length, 0);
	assert.equal(protokoll.length, 0);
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
