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
	}
});
