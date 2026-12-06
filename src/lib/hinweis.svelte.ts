// Kurze Rückmeldung unten am Bildschirm, z. B. „mitgemacht“ mit „Rückgängig“.
// Es gibt immer höchstens einen Hinweis; ein neuer ersetzt den alten.

export interface HinweisAktion {
	label: string;
	ausfuehren: () => unknown;
}

export interface Hinweis {
	id: number;
	text: string;
	aktion?: HinweisAktion;
}

/** So lange bleibt ein Hinweis stehen, solange niemand mit ihm beschäftigt ist. */
export const HINWEIS_DAUER_MS = 6000;

class HinweisState {
	aktuell = $state<Hinweis | null>(null);

	#timer: ReturnType<typeof setTimeout> | undefined;
	#naechsteId = 0;

	zeige(text: string, aktion?: HinweisAktion) {
		const id = ++this.#naechsteId;
		this.aktuell = { id, text, aktion };
		this.#starte(id);
	}

	schliesse(id = this.aktuell?.id) {
		if (!this.aktuell || this.aktuell.id !== id) return;
		clearTimeout(this.#timer);
		this.aktuell = null;
	}

	/** Zeiger oder Fokus auf dem Hinweis: nicht ausblenden, solange jemand ihn gerade nutzt. */
	halte() {
		clearTimeout(this.#timer);
	}

	weiter() {
		if (this.aktuell) this.#starte(this.aktuell.id);
	}

	#starte(id: number) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.schliesse(id), HINWEIS_DAUER_MS);
	}
}

export const hinweis = new HinweisState();
