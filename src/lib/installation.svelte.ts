// Installation als App (Home-Bildschirm). Chrome unter Android bietet ein eigenes Fenster an
// (Ereignis `beforeinstallprompt`); auf dem iPhone geht es nur über das Teilen-Menü von Safari.

export type Plattform = 'ios' | 'android' | 'andere';

export interface Geraet {
	plattform: Plattform;
	/** Browser in einer anderen App (Instagram, Facebook): dort lässt sich nichts installieren. */
	inAppBrowser: boolean;
}

export function erkenneGeraet(userAgent: string, maxTouchPoints = 0): Geraet {
	// iPads melden sich als Mac, haben aber einen Touchscreen.
	const ios =
		/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
	const android = /Android/.test(userAgent);
	return {
		plattform: ios ? 'ios' : android ? 'android' : 'andere',
		inAppBrowser: /Instagram|FBAN|FBAV|FB_IAB/.test(userAgent)
	};
}

interface InstallAngebot extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const AUSGEBLENDET_KEY = 'radar.installHinweis';

class Installation {
	/** Läuft als installierte App. */
	installiert = $state(false);
	geraet = $state<Geraet>({ plattform: 'andere', inAppBrowser: false });
	/** Der Hinweis auf der Liste wurde weggeklickt. */
	ausgeblendet = $state(false);
	#angebot = $state<InstallAngebot | null>(null);

	/** Der Browser bietet die Installation mit eigenem Fenster an. */
	kannDirekt = $derived(this.#angebot !== null);

	/** Lohnt sich ein Hinweis auf diesem Gerät? */
	sinnvoll = $derived(
		!this.installiert &&
			(this.kannDirekt || this.geraet.inAppBrowser || this.geraet.plattform !== 'andere')
	);

	#started = false;

	start() {
		if (this.#started) return;
		this.#started = true;
		this.geraet = erkenneGeraet(navigator.userAgent, navigator.maxTouchPoints);
		this.installiert =
			matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;
		try {
			this.ausgeblendet = localStorage.getItem(AUSGEBLENDET_KEY) === 'ja';
		} catch {
			// Kein Speicher: Hinweis bleibt sichtbar.
		}
		addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault(); // Eigener Knopf statt der Leiste von Chrome.
			this.#angebot = event as InstallAngebot;
		});
		addEventListener('appinstalled', () => {
			this.installiert = true;
			this.#angebot = null;
		});
	}

	async installieren() {
		const angebot = this.#angebot;
		if (!angebot) return;
		await angebot.prompt();
		const { outcome } = await angebot.userChoice;
		// Das Angebot gilt nur einmal.
		this.#angebot = null;
		if (outcome === 'accepted') this.installiert = true;
	}

	ausblenden() {
		this.ausgeblendet = true;
		try {
			localStorage.setItem(AUSGEBLENDET_KEY, 'ja');
		} catch {
			// Kein Speicher: gilt bis zum Neuladen.
		}
	}
}

export const installation = new Installation();
