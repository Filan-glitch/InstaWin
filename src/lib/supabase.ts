import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import type { Database } from './database.types';

export const supabase = createClient<Database>(
	PUBLIC_SUPABASE_URL,
	PUBLIC_SUPABASE_PUBLISHABLE_KEY,
	{
		auth: {
			persistSession: true,
			autoRefreshToken: true,
			// Der Link in der Login-Mail funktioniert am Computer weiterhin.
			detectSessionInUrl: true
		}
	}
);

/** Hier legt supabase-js die Sitzung ab (Standardname, siehe createClient). */
export const AUTH_STORAGE_KEY = `sb-${new URL(PUBLIC_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

export type { Database, Tables, TablesInsert, TablesUpdate } from './database.types';
