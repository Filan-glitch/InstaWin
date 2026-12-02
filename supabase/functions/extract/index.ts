// Einstieg der Edge Function `extract`. Die Logik steht in handler.ts.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { createHandler } from './handler.ts';

const STANDARD_ORIGINS = [
	'https://instawin.finn-dilan.workers.dev',
	'http://localhost:5173',
	'http://localhost:4173',
	'http://127.0.0.1:5173',
	'http://127.0.0.1:4173'
];

/** Service-Schlüssel: neue Secret Keys bevorzugt, sonst der klassische Service-Role-Key. */
function serviceKey(): string {
	try {
		const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
		if (keys.default) return keys.default;
	} catch {
		// Nicht gesetzt oder kein JSON.
	}
	const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
	if (!key) throw new Error('Kein Service-Schlüssel in der Umgebung');
	return key;
}

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey(), {
	auth: { persistSession: false, autoRefreshToken: false }
});

const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const claude = apiKey ? new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 }) : null;

const erlaubteOrigins =
	Deno.env
		.get('ALLOWED_ORIGINS')
		?.split(',')
		.map((o) => o.trim())
		.filter(Boolean) ?? STANDARD_ORIGINS;

const handle = createHandler({
	claude,
	erlaubteOrigins,
	jetzt: () => new Date(),
	async nutzerAusToken(token) {
		const { data, error } = await admin.auth.getUser(token);
		return error ? null : (data.user?.id ?? null);
	},
	async aufrufeHeute(userId) {
		const { data, error } = await admin.rpc('extractions_today', { _user_id: userId });
		if (error) throw error;
		return Number(data ?? 0);
	},
	async protokolliere(eintrag) {
		const { error } = await admin.from('extraction_log').insert(eintrag);
		if (error) throw error;
	}
});

Deno.serve(handle);
