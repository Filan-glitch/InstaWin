import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

class AuthState {
	session = $state<Session | null>(null);
	/** `true`, sobald die gespeicherte Sitzung gelesen wurde. */
	ready = $state(false);
	user = $derived(this.session?.user ?? null);

	#started = false;

	start() {
		if (this.#started) return;
		this.#started = true;
		// Liefert sofort INITIAL_SESSION und danach jede Änderung (Login, Logout, Token-Refresh).
		supabase.auth.onAuthStateChange((_event, session) => {
			this.session = session;
			this.ready = true;
		});
	}

	async signOut() {
		await supabase.auth.signOut();
	}
}

export const auth = new AuthState();
