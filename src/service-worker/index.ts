// Service Worker: App offline startbar halten und Inhalte aus dem Teilen-Menü annehmen.
//
// - App-Dateien (JS, CSS, Icons) kommen aus dem Cache dieser Version.
// - Seiten kommen aus dem Netz, damit ein neuer Deploy sofort ankommt. Ohne Netz (oder wenn
//   das Netz nach 4 Sekunden nicht antwortet) startet die App aus dem Cache und zeigt den
//   zuletzt gespeicherten Stand der Liste (siehe src/lib/offline.ts).
// - Daten von Supabase laufen nie über diesen Cache.
// - POST /teilen ist das Ziel aus dem Manifest (share_target). Link, Text und Screenshots
//   landen kurz im Cache „radar-geteilt“, dann geht es weiter zu /neu?geteilt=<id>.
import { self } from '$app/service-worker';
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';

const CACHE = `radar-app-${version}`;
const GETEILT = 'radar-geteilt';
const APP_SHELL = '/';
const FRIST_MS = 4000;
/** Mehr Bilder nimmt /neu ohnehin nicht; der Rest wird gar nicht erst gespeichert. */
const MAX_BILDER = 10;
const MAX_TEXT = 10_000;

const pfad = (p: string) => new URL(p, self.location.href).pathname;
const VORAB = [...immutable, ...assets].map(({ path }) => pfad(path));
const STATISCH = new Set(VORAB);

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll([...VORAB, APP_SHELL]);
			// Sofort übernehmen: Seiten kommen ohnehin frisch aus dem Netz.
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key !== CACHE && key !== GETEILT) await caches.delete(key);
			}
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.method === 'POST' && url.pathname === '/teilen') {
		event.respondWith(nimmGeteiltes(request));
		return;
	}
	if (request.method !== 'GET') return;

	if (STATISCH.has(url.pathname)) {
		event.respondWith(ausCache(request));
	} else if (request.mode === 'navigate') {
		event.respondWith(seite(request));
	}
	// Alles andere (z. B. _app/version.json) geht ohne Umweg ins Netz.
});

// `ignoreVary`: Server, die `Vary: Origin` senden (z. B. der lokale Vite-Server), würden sonst
// Treffer verhindern, weil Modul-Skripte mit Origin-Header angefragt werden, cache.addAll ohne.
async function ausCache(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE);
	return (await cache.match(request, { ignoreVary: true })) ?? fetch(request);
}

/** Netz zuerst; ohne Antwort nach FRIST_MS oder ohne Netz die App aus dem Cache. */
async function seite(request: Request): Promise<Response> {
	const netz = fetch(request);
	netz.catch(() => {
		// Wird unten behandelt; verhindert nur die Meldung „unhandled rejection“.
	});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const frist = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), FRIST_MS)));
	try {
		const antwort = await Promise.race([netz, frist]);
		if (antwort) return antwort;
	} catch {
		// Offline: weiter mit dem Cache.
	} finally {
		clearTimeout(timer);
	}
	const shell = await (await caches.open(CACHE)).match(APP_SHELL, { ignoreVary: true });
	return shell ?? netz;
}

function text(form: FormData, name: string): string {
	const wert = form.get(name);
	return typeof wert === 'string' ? wert.slice(0, MAX_TEXT) : '';
}

/** Speichert, was aus dem Teilen-Menü kommt, und leitet zu /neu weiter. */
async function nimmGeteiltes(request: Request): Promise<Response> {
	const ziel = new URL('/neu', self.location.origin);
	try {
		const form = await request.formData();
		const bilder = form
			.getAll('bilder')
			.filter((f): f is File => f instanceof File && f.size > 0 && f.type.startsWith('image/'));
		// Immer nur das zuletzt Geteilte aufheben.
		await caches.delete(GETEILT);
		const cache = await caches.open(GETEILT);
		const id = crypto.randomUUID();
		const daten = {
			title: text(form, 'title'),
			text: text(form, 'text'),
			url: text(form, 'url'),
			bilder: Math.min(bilder.length, MAX_BILDER),
			weitereBilder: Math.max(0, bilder.length - MAX_BILDER)
		};
		await cache.put(
			`/geteilt/${id}`,
			new Response(JSON.stringify(daten), { headers: { 'content-type': 'application/json' } })
		);
		for (const [i, bild] of bilder.slice(0, MAX_BILDER).entries()) {
			await cache.put(
				`/geteilt/${id}/${i}`,
				new Response(bild, { headers: { 'content-type': bild.type } })
			);
		}
		ziel.searchParams.set('geteilt', id);
	} catch (err) {
		console.error('teilen', err);
		ziel.searchParams.set('geteilt', 'fehler');
	}
	return Response.redirect(ziel.href, 303);
}
