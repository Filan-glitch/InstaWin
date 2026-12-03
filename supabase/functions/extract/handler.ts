// Edge Function `extract`: liest aus Link, Post-Text und Screenshots ein Gewinnspiel aus.
// Alles, was von außen kommt (Supabase, Claude, Uhr), wird übergeben, damit die Tests es ersetzen können.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import {
	GiveawayExtraction,
	MAX_POSTTEXT,
	MAX_SCREENSHOTS,
	normalisiere,
	type Extraktion
} from '../_shared/extraction-schema.ts';
import { findInstagramLink } from '../_shared/instagram.ts';
import { nutzerText, SYSTEM_PROMPT } from './prompt.ts';

export const MODELL = 'claude-haiku-5-5';
/** Aufrufe pro Person und Tag (deutsche Zeit), auch fehlgeschlagene. */
export const TAGESLIMIT = 50;
/** 1,5 MB Bilddaten als Base64. */
export const MAX_BILD_BASE64 = Math.ceil((1.5 * 1024 * 1024 * 4) / 3);

const Eingabe = z.object({
	/** Fehlt, wenn nur Screenshots geteilt wurden; der Link kommt dann vor dem Speichern dazu. */
	url: z.string().max(500).optional(),
	text: z.string().max(MAX_POSTTEXT).optional(),
	bilder: z
		.array(
			z.object({
				media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
				data: z
					.string()
					.min(1)
					.max(MAX_BILD_BASE64)
					.regex(/^[A-Za-z0-9+/]+={0,2}$/)
			})
		)
		.max(MAX_SCREENSHOTS)
		.optional()
});
export type ExtractEingabe = z.infer<typeof Eingabe>;

export interface ProtokollEintrag {
	user_id: string;
	model: string;
	input_tokens: number | null;
	output_tokens: number | null;
	ok: boolean;
}

export interface Abhaengigkeiten {
	/** `null`, wenn kein API-Key hinterlegt ist. */
	claude: Pick<Anthropic, 'messages'> | null;
	/** Prüft das Zugriffstoken und liefert die Nutzer-ID, sonst `null`. */
	nutzerAusToken(token: string): Promise<string | null>;
	aufrufeHeute(userId: string): Promise<number>;
	protokolliere(eintrag: ProtokollEintrag): Promise<void>;
	jetzt(): Date;
	erlaubteOrigins: readonly string[];
}

export type Antwort =
	| { daten: Extraktion }
	| {
			fehler: string;
			code:
				| 'methode'
				| 'anmeldung'
				| 'eingabe'
				| 'kein_link'
				| 'kein_inhalt'
				| 'limit'
				| 'nicht_lesbar'
				| 'nicht_eingerichtet'
				| 'ki_nicht_erreichbar'
				| 'ki_konto'
				| 'intern';
	  };

const VON_HAND = 'Die KI konnte den Post nicht auslesen. Bitte von Hand ausfüllen.';

/**
 * Liegt es am Claude-Konto (API-Key, Guthaben, Ausgabenlimit) und nicht an der Anfrage?
 * Anthropic meldet fehlendes Guthaben teils als 400 `invalid_request_error`, deshalb zählt auch der Text.
 */
function istKontoproblem(err: InstanceType<typeof Anthropic.APIError>): boolean {
	if (err.status === 401 || err.status === 402 || err.status === 403) return true;
	if (
		err.type === 'authentication_error' ||
		err.type === 'permission_error' ||
		err.type === 'billing_error'
	) {
		return true;
	}
	if (err.errorCode && /spend_limit|billing/.test(err.errorCode)) return true;
	return /credit balance|billing|spend limit|spending limit/i.test(err.apiMessage ?? '');
}

function corsHeaders(origin: string | null, erlaubt: readonly string[]): Headers {
	const headers = new Headers({
		'Access-Control-Allow-Methods': 'POST, OPTIONS',
		'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	});
	if (origin && erlaubt.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
	return headers;
}

export function createHandler(deps: Abhaengigkeiten) {
	return async function handle(req: Request): Promise<Response> {
		const cors = corsHeaders(req.headers.get('origin'), deps.erlaubteOrigins);
		const antworte = (status: number, body: Antwort) => {
			const headers = new Headers(cors);
			headers.set('Content-Type', 'application/json; charset=utf-8');
			return new Response(JSON.stringify(body), { status, headers });
		};

		if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
		if (req.method !== 'POST') {
			return antworte(405, { fehler: 'Nur POST ist erlaubt.', code: 'methode' });
		}

		const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
		const userId = token ? await deps.nutzerAusToken(token) : null;
		if (!userId) return antworte(401, { fehler: 'Bitte melde dich an.', code: 'anmeldung' });

		let eingabe: ExtractEingabe;
		try {
			const geprueft = Eingabe.safeParse(await req.json());
			if (!geprueft.success) {
				return antworte(400, {
					fehler: 'Text zu lang, zu viele oder zu große Bilder.',
					code: 'eingabe'
				});
			}
			eingabe = geprueft.data;
		} catch {
			return antworte(400, { fehler: 'Die Anfrage ist kein gültiges JSON.', code: 'eingabe' });
		}

		const link = eingabe.url?.trim() ? findInstagramLink(eingabe.url) : null;
		if (eingabe.url?.trim() && !link) {
			return antworte(400, {
				fehler: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.',
				code: 'kein_link'
			});
		}
		const bilder = eingabe.bilder ?? [];
		if (!eingabe.text?.trim() && bilder.length === 0) {
			return antworte(400, {
				fehler: 'Füge den Text des Posts ein oder wähle einen Screenshot.',
				code: 'kein_inhalt'
			});
		}

		if (!deps.claude) {
			return antworte(503, {
				fehler: 'Die KI ist noch nicht eingerichtet. Bitte von Hand ausfüllen.',
				code: 'nicht_eingerichtet'
			});
		}

		if ((await deps.aufrufeHeute(userId)) >= TAGESLIMIT) {
			return antworte(429, {
				fehler: `Du hast heute schon ${TAGESLIMIT}-mal die KI genutzt. Morgen geht es wieder, bis dahin bitte von Hand ausfüllen.`,
				code: 'limit'
			});
		}

		const protokolliere = async (ok: boolean, usage?: Anthropic.Usage) => {
			try {
				await deps.protokolliere({
					user_id: userId,
					model: MODELL,
					input_tokens: usage?.input_tokens ?? null,
					output_tokens: usage?.output_tokens ?? null,
					ok
				});
			} catch (err) {
				console.error('extraction_log', err);
			}
		};

		try {
			const antwort = await deps.claude.messages.parse({
				model: MODELL,
				max_tokens: 8000,
				output_config: { effort: 'low', format: zodOutputFormat(GiveawayExtraction) },
				system: SYSTEM_PROMPT,
				messages: [
					{
						role: 'user',
						content: [
							...bilder.map((bild): Anthropic.ImageBlockParam => ({
								type: 'image',
								source: { type: 'base64', media_type: bild.media_type, data: bild.data }
							})),
							{ type: 'text', text: nutzerText(deps.jetzt(), link?.url ?? null, eingabe.text) }
						]
					}
				]
			});

			const ergebnis = antwort.parsed_output;
			if (antwort.stop_reason === 'refusal' || antwort.stop_reason === 'max_tokens' || !ergebnis) {
				console.warn('extract: keine Daten', antwort.stop_reason);
				await protokolliere(false, antwort.usage);
				return antworte(422, { fehler: VON_HAND, code: 'nicht_lesbar' });
			}

			await protokolliere(true, antwort.usage);
			return antworte(200, { daten: normalisiere(ergebnis) });
		} catch (err) {
			await protokolliere(false);
			if (err instanceof Anthropic.APIError) {
				// Die Meldung von Anthropic enthält keine Inhalte aus der Anfrage, nur die Ursache.
				const grund = (err.apiMessage ?? err.message).replace(/\s+/g, ' ').slice(0, 200);
				console.error(
					'extract: Claude-Fehler',
					err.status,
					err.type,
					err.errorCode,
					grund,
					err.requestID
				);
				if (istKontoproblem(err)) {
					return antworte(503, {
						fehler:
							'Die KI ist gerade nicht nutzbar: Beim Claude-Konto fehlt Guthaben, oder der API-Key stimmt nicht. Bitte von Hand ausfüllen.',
						code: 'ki_konto'
					});
				}
				const voruebergehend =
					err instanceof Anthropic.APIConnectionError ||
					err instanceof Anthropic.RateLimitError ||
					(err.status ?? 0) >= 500;
				return voruebergehend
					? antworte(503, {
							fehler:
								'Die KI ist gerade nicht erreichbar. Versuch es gleich noch einmal oder füll von Hand aus.',
							code: 'ki_nicht_erreichbar'
						})
					: antworte(500, { fehler: VON_HAND, code: 'intern' });
			}
			if (err instanceof Anthropic.AnthropicError) {
				// Antwort passte nicht zum Schema (z. B. abgeschnittenes JSON).
				console.warn('extract: Antwort nicht lesbar', err.message.slice(0, 300));
				return antworte(422, { fehler: VON_HAND, code: 'nicht_lesbar' });
			}
			console.error('extract: unerwarteter Fehler', err);
			return antworte(500, { fehler: VON_HAND, code: 'intern' });
		}
	};
}
