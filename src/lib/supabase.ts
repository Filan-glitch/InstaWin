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

export type { Database, Tables, TablesInsert, TablesUpdate } from './database.types';
