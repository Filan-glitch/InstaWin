// Läuft nur für /teilen (`run_worker_first` in wrangler.jsonc); alles andere sind statische Dateien.
//
// Normalerweise nimmt der Service Worker im Browser an, was aus dem Teilen-Menü kommt
// (src/service-worker/index.ts), und diese Anfrage erreicht Cloudflare gar nicht. Fehlt der
// Service Worker (gerade erst installiert oder vom Browser gelöscht), käme sonst eine leere
// Fehlerseite (405). Stattdessen geht es zu /neu mit dem Hinweis, noch einmal zu teilen.
export default {
	/**
	 * @param {Request} request
	 * @param {{ ASSETS: { fetch(request: Request): Promise<Response> } }} env
	 */
	fetch(request, env) {
		const url = new URL(request.url);
		if (url.pathname === '/teilen') {
			return Response.redirect(new URL('/neu?geteilt=fehler', url).href, 303);
		}
		return env.ASSETS.fetch(request);
	}
};
