import { defineEnvVars } from '@sveltejs/kit/env';
import { z } from 'zod';

// Öffentliche Werte, die beim Build in die App eingebettet werden.
// Lokal: Werte aus `pnpm db:start`, in Produktion: Supabase-Dashboard → Project Settings → API Keys.
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		public: true,
		static: true,
		schema: z.url(),
		description: 'URL des Supabase-Projekts, lokal http://127.0.0.1:54321'
	},
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: {
		public: true,
		static: true,
		schema: z.string().min(20),
		description: 'Publishable Key (sb_publishable_…) des Supabase-Projekts'
	},
	// Angaben für Impressum und Datenschutzerklärung. Sie stehen nicht im (öffentlichen) Repo,
	// sondern als Variablen in GitHub; ohne sie lässt sich die App nicht bauen.
	PUBLIC_IMPRESSUM_NAME: {
		public: true,
		static: true,
		schema: z.string().trim().min(3),
		description: 'Vor- und Nachname der verantwortlichen Person (Impressum, Datenschutz)'
	},
	PUBLIC_IMPRESSUM_STRASSE: {
		public: true,
		static: true,
		schema: z.string().trim().min(3),
		description: 'Straße und Hausnummer einer ladungsfähigen Anschrift (kein Postfach)'
	},
	PUBLIC_IMPRESSUM_ORT: {
		public: true,
		static: true,
		schema: z.string().trim().min(3),
		description: 'Postleitzahl und Ort, z. B. „12345 Musterstadt“'
	},
	PUBLIC_IMPRESSUM_EMAIL: {
		public: true,
		static: true,
		schema: z.email(),
		description: 'E-Mail-Adresse für Kontakt und Datenschutzanfragen'
	},
	PUBLIC_IMPRESSUM_TELEFON: {
		public: true,
		static: true,
		schema: (value) => value?.trim() || undefined,
		description: 'Telefonnummer (optional)'
	}
});
