// Gemeinsame Uhr für Countdowns. Läuft alle 30 Sekunden und sofort, wenn die App wieder sichtbar wird
// (Handys pausieren Timer im Hintergrund).

class Clock {
	now = $state(Date.now());

	#started = false;

	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		const tick = () => {
			this.now = Date.now();
		};
		setInterval(tick, 30_000);
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') tick();
		});
	}
}

export const clock = new Clock();
