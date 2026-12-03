import { erinnere, istNetzfehler, merke } from './offline';
import { supabase, type Tables } from './supabase';

export type Profil = Pick<Tables<'profiles'>, 'display_name' | 'land' | 'geburtsjahr'>;

/** Eigenes Profil. Land und Geburtsjahr steuern den Filter „passt zu mir“. */
class ProfileState {
	profil = $state<Profil | null>(null);
	error = $state<unknown>(null);

	#userId: string | null = null;

	async load(userId: string) {
		this.#userId = userId;
		this.profil ??= erinnere<Profil>('profil', userId)?.daten ?? null;
		const { data, error } = await supabase
			.from('profiles')
			.select('display_name, land, geburtsjahr')
			.eq('user_id', userId)
			.single();
		if (this.#userId !== userId) return;
		this.error = error && this.profil && istNetzfehler(error) ? null : error;
		if (data) {
			this.profil = data;
			merke('profil', userId, data);
		}
	}

	async save(changes: Profil) {
		const userId = this.#userId;
		if (!userId) return;
		const { data, error } = await supabase
			.from('profiles')
			.update(changes)
			.eq('user_id', userId)
			.select('display_name, land, geburtsjahr')
			.single();
		if (error) throw error;
		this.profil = data;
		merke('profil', userId, data);
	}

	reset() {
		this.#userId = null;
		this.profil = null;
		this.error = null;
	}
}

export const profile = new ProfileState();
