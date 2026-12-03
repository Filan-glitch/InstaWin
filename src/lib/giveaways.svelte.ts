// Gewinnspiele der aktuellen Gruppe und der eigene Status je Gewinnspiel, live per Supabase Realtime.
import {
	REALTIME_SUBSCRIBE_STATES,
	type RealtimeChannel,
	type RealtimePostgresChangesPayload
} from '@supabase/supabase-js';
import { erinnere, istNetzfehler, merke } from './offline';
import { supabase, type Tables, type TablesInsert, type TablesUpdate } from './supabase';
import type { Giveaway, Status } from './list';

type Participation = Tables<'participations'>;
export type GiveawayInput = Omit<TablesInsert<'giveaways'>, 'group_id' | 'id' | 'created_by'>;
export type GiveawayChanges = Omit<TablesUpdate<'giveaways'>, 'group_id' | 'id' | 'created_by'>;

/** Was offline im Gerät liegt: die Liste ohne Post-Texte (spart Platz) und die eigenen Status. */
interface ListenStand {
	items: Giveaway[];
	status: Record<string, Status>;
}

export interface Teilnahme {
	user_id: string;
	name: string;
	status: Status;
}

/** Nach so langer Zeit im Hintergrund wird beim Zurückkehren neu geladen (iOS kappt die Verbindung). */
const NEU_LADEN_NACH_MS = 60_000;
const ARCHIV_SEITE = 30;

class GiveawaysState {
	items = $state<Giveaway[]>([]);
	/** Eigener Status je Gewinnspiel. Fehlt ein Eintrag, gilt „offen“. */
	status = $state<Record<string, Status>>({});
	loaded = $state(false);
	error = $state<unknown>(null);
	/** Realtime-Verbindung steht. */
	live = $state(false);
	/** IDs, die während der Sitzung gelöscht wurden, damit offene Detailseiten das merken. */
	geloescht = $state<Record<string, true>>({});
	/** Zeitpunkt des gezeigten Stands, wenn er nicht frisch vom Server kommt (offline), sonst `null`. */
	stand = $state<number | null>(null);
	/** Das letzte Laden scheiterte am Netz (offline oder Funkloch). */
	netzfehler = $state(false);

	#groupId: string | null = null;
	#userId: string | null = null;
	#channel: RealtimeChannel | null = null;
	#lastSync = 0;
	#onVisible = () => {
		if (document.visibilityState === 'hidden') this.#merke();
		else if (Date.now() - this.#lastSync > NEU_LADEN_NACH_MS) void this.refresh();
	};

	statusVon = (id: string): Status => this.status[id] ?? 'offen';

	/** Startet Laden und Live-Abo für eine Gruppe. Mehrfacher Aufruf mit denselben Werten ist folgenlos. */
	start(groupId: string, userId: string) {
		if (this.#groupId === groupId && this.#userId === userId) return;
		this.stop();
		this.#groupId = groupId;
		this.#userId = userId;
		const gespeichert = erinnere<ListenStand>(`liste.${groupId}`, userId);
		if (gespeichert) {
			this.items = gespeichert.daten.items;
			this.status = gespeichert.daten.status;
			this.stand = gespeichert.zeit;
			this.loaded = true;
		}
		this.#subscribe(groupId, userId);
		document.addEventListener('visibilitychange', this.#onVisible);
		void this.refresh();
	}

	/** Aktuellen Stand im Gerät ablegen, z. B. wenn die App in den Hintergrund geht. */
	#merke() {
		if (!this.#groupId || !this.#userId || !this.loaded || this.stand !== null) return;
		const stand: ListenStand = {
			items: $state.snapshot(this.items).map((g) => ({ ...g, rohtext: null })),
			status: $state.snapshot(this.status)
		};
		merke(`liste.${this.#groupId}`, this.#userId, stand, this.#lastSync || Date.now());
	}

	stop() {
		if (this.#channel) void supabase.removeChannel(this.#channel);
		document.removeEventListener('visibilitychange', this.#onVisible);
		this.#channel = null;
		this.#groupId = null;
		this.#userId = null;
		this.items = [];
		this.status = {};
		this.loaded = false;
		this.error = null;
		this.live = false;
		this.stand = null;
		this.netzfehler = false;
	}

	/** Lädt laufende Gewinnspiele und alle eigenen Status der Gruppe neu. */
	async refresh() {
		const groupId = this.#groupId;
		const userId = this.#userId;
		if (!groupId || !userId) return;
		const jetzt = new Date().toISOString();
		const [giveaways, participations] = await Promise.all([
			supabase
				.from('giveaways')
				.select('*')
				.eq('group_id', groupId)
				.or(`ends_at.is.null,ends_at.gt.${jetzt}`)
				.order('ends_at', { ascending: true, nullsFirst: false })
				.limit(500),
			supabase
				.from('participations')
				.select('giveaway_id, status, giveaway:giveaways!inner(group_id)')
				.eq('user_id', userId)
				.eq('giveaway.group_id', groupId)
		]);
		if (this.#groupId !== groupId) return; // Inzwischen Gruppe gewechselt.
		const error = giveaways.error ?? participations.error;
		if (giveaways.data && participations.data) {
			this.items = giveaways.data;
			this.status = Object.fromEntries(participations.data.map((p) => [p.giveaway_id, p.status]));
			this.#lastSync = Date.now();
			this.stand = null;
			this.netzfehler = false;
			this.error = null;
			this.#merke();
		} else if (this.loaded && istNetzfehler(error)) {
			// Ohne Netz bleibt der letzte Stand sichtbar.
			this.stand ??= this.#lastSync || Date.now();
			this.netzfehler = true;
		} else {
			this.error = error;
		}
		this.loaded = true;
	}

	#subscribe(groupId: string, userId: string) {
		this.#channel = supabase
			.channel(`gruppe:${groupId}`)
			.on<Giveaway>(
				'postgres_changes',
				{ event: '*', schema: 'public', table: 'giveaways', filter: `group_id=eq.${groupId}` },
				(payload) => this.#onGiveaway(payload)
			)
			// Löschungen lassen sich nicht filtern; sie kommen nur mit der ID und werden ignoriert,
			// wenn das Gewinnspiel nicht in dieser Gruppe ist.
			.on<Giveaway>(
				'postgres_changes',
				{ event: 'DELETE', schema: 'public', table: 'giveaways' },
				(payload) => this.#onGiveaway(payload)
			)
			.on<Participation>(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'participations',
					filter: `user_id=eq.${userId}`
				},
				(payload) => this.#onParticipation(payload)
			)
			.subscribe((state) => {
				const live = state === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED;
				// Nach einem Verbindungsabbruch Verpasstes nachladen.
				if (live && !this.live && this.loaded) void this.refresh();
				this.live = live;
			});
	}

	#onGiveaway(payload: RealtimePostgresChangesPayload<Giveaway>) {
		if (payload.eventType === 'DELETE') {
			const id = payload.old.id;
			if (id) this.#entferne(id);
			return;
		}
		this.#merge(payload.new);
	}

	#onParticipation(payload: RealtimePostgresChangesPayload<Participation>) {
		if (payload.eventType === 'DELETE') {
			const id = payload.old.giveaway_id;
			if (id) delete this.status[id];
			return;
		}
		this.status[payload.new.giveaway_id] = payload.new.status;
	}

	#merge(giveaway: Giveaway) {
		if (giveaway.group_id !== this.#groupId) return;
		const index = this.items.findIndex((g) => g.id === giveaway.id);
		if (index === -1) this.items.push(giveaway);
		else this.items[index] = giveaway;
	}

	/** Eigenen Status setzen. Die Anzeige ändert sich sofort und springt bei einem Fehler zurück. */
	async setStatus(giveawayId: string, status: Status) {
		const userId = this.#userId;
		if (!userId) return;
		const vorher = this.status[giveawayId];
		this.status[giveawayId] = status;
		const { error } = await supabase
			.from('participations')
			.upsert(
				{ giveaway_id: giveawayId, user_id: userId, status },
				{ onConflict: 'giveaway_id,user_id' }
			);
		if (error) {
			if (vorher) this.status[giveawayId] = vorher;
			else delete this.status[giveawayId];
			throw error;
		}
	}

	async create(input: GiveawayInput): Promise<Giveaway> {
		const groupId = this.#groupId;
		if (!groupId) throw new Error('Keine Gruppe ausgewählt');
		const { data, error } = await supabase
			.from('giveaways')
			.insert({ ...input, group_id: groupId })
			.select('*')
			.single();
		if (error) throw error;
		this.#merge(data);
		return data;
	}

	async update(id: string, changes: GiveawayChanges): Promise<Giveaway> {
		const { data, error } = await supabase
			.from('giveaways')
			.update(changes)
			.eq('id', id)
			.select('*')
			.single();
		if (error) throw error;
		this.#merge(data);
		return data;
	}

	async remove(id: string) {
		const { error, count } = await supabase
			.from('giveaways')
			.delete({ count: 'exact' })
			.eq('id', id);
		if (error) throw error;
		// RLS lässt fremde Einträge einfach stehen, ohne Fehler.
		if (count === 0) throw Object.assign(new Error('not allowed'), { code: '42501' });
		this.#entferne(id);
	}

	#entferne(id: string) {
		this.items = this.items.filter((g) => g.id !== id);
		this.geloescht[id] = true;
	}

	/** Ein Gewinnspiel aus dem Speicher oder, etwa aus dem Archiv, frisch aus der Datenbank. */
	async get(id: string): Promise<Giveaway | null> {
		const cached = this.items.find((g) => g.id === id);
		if (cached) return cached;
		const { data, error } = await supabase.from('giveaways').select('*').eq('id', id).maybeSingle();
		if (error) throw error;
		return data;
	}

	/** Gibt es diesen Post in der Gruppe schon? */
	async findByShortcode(shortcode: string): Promise<Pick<Giveaway, 'id' | 'gewinn'> | null> {
		const groupId = this.#groupId;
		if (!groupId) return null;
		const { data, error } = await supabase
			.from('giveaways')
			.select('id, gewinn')
			.eq('group_id', groupId)
			.eq('shortcode', shortcode)
			.maybeSingle();
		if (error) throw error;
		return data;
	}

	/** Abgelaufene Gewinnspiele, zuletzt abgelaufene zuerst, seitenweise. */
	async archiv(seite: number): Promise<{ items: Giveaway[]; mehr: boolean }> {
		const groupId = this.#groupId;
		if (!groupId) return { items: [], mehr: false };
		const von = seite * ARCHIV_SEITE;
		const { data, error } = await supabase
			.from('giveaways')
			.select('*')
			.eq('group_id', groupId)
			.lte('ends_at', new Date().toISOString())
			.order('ends_at', { ascending: false })
			.range(von, von + ARCHIV_SEITE);
		if (error) throw error;
		return { items: data.slice(0, ARCHIV_SEITE), mehr: data.length > ARCHIV_SEITE };
	}

	/** Wer hat bei diesem Gewinnspiel welchen Status gesetzt? */
	async teilnahmen(giveawayId: string): Promise<Teilnahme[]> {
		const { data, error } = await supabase
			.from('participations')
			.select('user_id, status')
			.eq('giveaway_id', giveawayId)
			.neq('status', 'offen');
		if (error) throw error;
		if (data.length === 0) return [];
		const { data: profile, error: profileError } = await supabase
			.from('profiles')
			.select('user_id, display_name')
			.in(
				'user_id',
				data.map((p) => p.user_id)
			);
		if (profileError) throw profileError;
		const namen = new Map(profile.map((p) => [p.user_id, p.display_name]));
		return data.map((p) => ({
			user_id: p.user_id,
			status: p.status,
			name: namen.get(p.user_id) || 'Ohne Namen'
		}));
	}
}

export const giveaways = new GiveawaysState();
