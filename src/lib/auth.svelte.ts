import type { Session } from '@supabase/supabase-js';
import { vergissAlles } from './offline';
import { AUTH_STORAGE_KEY, supabase } from './supabase';

/**
 * Die gespeicherte Sitzung, solange das Gerät offline ist. Supabase meldet beim Start sonst
 * „keine Sitzung“, sobald das Zugriffstoken (1 Stunde gültig) abgelaufen ist und sich ohne Netz
 * nicht erneuern lässt. Gelöscht ist sie dabei nicht: Mit Netz erneuert Supabase sie selbst.
 */
function offlineSitzung(): Session | null {
	if (navigator.onLine) return null;
	try {
		const roh = localStorage.getItem(AUTH_STORAGE_KEY);
		const sitzung = roh ? (JSON.parse(roh) as Partial<Session>) : null;
		return sitzung?.user?.id && sitzung.refresh_token ? (sitzung as Session) : null;
	} catch {
		return null;
	}
}

class AuthState {
	session = $state<Session | null>(null);
	/** `true`, sobald die gespeicherte Sitzung gelesen wurde. */
	ready = $state(false);
	/** Die Sitzung stammt ungeprüft aus dem Speicher, weil das Gerät offline ist. */
	offline = $state(false);
	user = $derived(this.session?.user ?? null);

	#started = false;

	start() {
		if (this.#started) return;
		this.#started = true;
		// Liefert INITIAL_SESSION und danach jede Änderung (Login, Logout, Token-Refresh).
		supabase.auth.onAuthStateChange((event, session) => {
			if (event === 'SIGNED_OUT') vergissAlles();
			if (!session && event === 'INITIAL_SESSION') {
				const gespeichert = offlineSitzung();
				if (gespeichert) return this.#setze(gespeichert, true);
			}
			this.#setze(session, false);
		});
		// Ohne Netz versucht Supabase bis zu 30 Sekunden, das Token zu erneuern. So lange soll
		// die App nicht „Lädt …“ zeigen.
		const gespeichert = offlineSitzung();
		if (gespeichert) this.#setze(gespeichert, true);
	}

	#setze(session: Session | null, offline: boolean) {
		this.session = session;
		this.offline = offline;
		this.ready = true;
	}

	/** Wieder online: Sitzung prüfen und, falls nötig, erneuern lassen. */
	async wiederOnline() {
		if (!this.offline) return;
		const { data } = await supabase.auth.getSession();
		if (data.session) this.#setze(data.session, false);
	}

	/**
	 * Ohne Netz lässt sich die Sitzung nicht beim Server beenden; dann nur auf diesem Gerät.
	 * Nach dem Löschen des Kontos gibt es dort auch nichts mehr zu beenden.
	 */
	async signOut(nurDiesesGeraet = !navigator.onLine) {
		await supabase.auth.signOut(nurDiesesGeraet ? { scope: 'local' } : undefined);
		vergissAlles();
		this.#setze(null, false);
	}
}

export const auth = new AuthState();
