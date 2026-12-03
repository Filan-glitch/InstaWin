import { erinnere, istNetzfehler, merke } from './offline';
import { supabase, type Tables } from './supabase';

export type Group = Pick<Tables<'groups'>, 'id' | 'name' | 'invite_code' | 'created_at'>;
export type Membership = Group & { role: Tables<'members'>['role'] };

const STORAGE_KEY = 'radar.currentGroup';

function readStoredGroup(): string | null {
	try {
		return localStorage.getItem(STORAGE_KEY);
	} catch {
		return null;
	}
}

function storeGroup(id: string) {
	try {
		localStorage.setItem(STORAGE_KEY, id);
	} catch {
		// Privater Modus o. Ä.: Auswahl gilt dann nur bis zum Neuladen.
	}
}

class GroupsState {
	list = $state<Membership[]>([]);
	loaded = $state(false);
	error = $state<unknown>(null);
	currentId = $state<string | null>(null);

	current = $derived(this.list.find((g) => g.id === this.currentId) ?? this.list[0] ?? null);

	#userId: string | null = null;

	async load(userId: string) {
		this.#userId = userId;
		if (!this.loaded) {
			// Sofort den letzten Stand zeigen; die Abfrage unten bringt ihn auf den neuesten Stand.
			const stand = erinnere<Membership[]>('gruppen', userId);
			if (stand) {
				this.list = stand.daten;
				this.currentId ??= readStoredGroup();
				this.loaded = true;
			}
		}
		const { data, error } = await supabase
			.from('members')
			.select('role, joined_at, group:groups(id, name, invite_code, created_at)')
			.eq('user_id', userId)
			.order('joined_at');
		if (this.#userId !== userId) return; // Inzwischen abgemeldet oder Konto gewechselt.
		if (error) {
			// Ohne Netz zählt der letzte Stand; ein Fehler vom Server wird immer gemeldet.
			if (!(this.loaded && istNetzfehler(error))) this.error = error;
			this.loaded = true;
			return;
		}
		this.error = null;
		this.list = data.flatMap((m) => (m.group ? [{ ...m.group, role: m.role }] : []));
		this.currentId ??= readStoredGroup();
		this.loaded = true;
		merke('gruppen', userId, $state.snapshot(this.list));
	}

	reset() {
		this.#userId = null;
		this.list = [];
		this.loaded = false;
		this.error = null;
		this.currentId = null;
	}

	select(id: string) {
		this.currentId = id;
		storeGroup(id);
	}

	async create(name: string): Promise<Group> {
		const { data, error } = await supabase.rpc('create_group', { _name: name });
		if (error) throw error;
		await this.#reloadAndSelect(data.id);
		return data;
	}

	async join(inviteCode: string): Promise<Group> {
		const { data, error } = await supabase.rpc('join_group', { _invite_code: inviteCode });
		if (error) throw error;
		await this.#reloadAndSelect(data.id);
		return data;
	}

	async leave(groupId: string) {
		if (!this.#userId) return;
		const { error } = await supabase
			.from('members')
			.delete()
			.eq('group_id', groupId)
			.eq('user_id', this.#userId);
		if (error) throw error;
		if (this.currentId === groupId) this.currentId = null;
		await this.load(this.#userId);
	}

	async #reloadAndSelect(groupId: string) {
		if (this.#userId) await this.load(this.#userId);
		this.select(groupId);
	}
}

export const groups = new GroupsState();

export function inviteLink(group: Pick<Group, 'invite_code'>, origin = location.origin): string {
	return `${origin}/join/${group.invite_code}`;
}
