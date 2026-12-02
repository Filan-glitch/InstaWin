// Liest Instagram-Links aus geteiltem Text und normalisiert sie.
// Keine Netzwerkzugriffe: Instagram wird nie abgerufen, nur der Link ausgewertet.

export type InstagramKind = 'post' | 'reel' | 'tv' | 'story';

export interface InstagramLink {
	/** Bereinigte URL ohne Tracking-Parameter. */
	url: string;
	/** Shortcode des Posts oder Reels; `null` bei Stories. */
	shortcode: string | null;
	kind: InstagramKind;
}

const HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am']);
const SHORTCODE = /^[A-Za-z0-9_-]{5,40}$/;
const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/gi;

const KIND_BY_SEGMENT: Record<string, InstagramKind> = {
	p: 'post',
	reel: 'reel',
	reels: 'reel',
	tv: 'tv'
};

/** Wertet eine einzelne URL aus. Gibt `null` zurück, wenn es kein Instagram-Post, -Reel oder -Story ist. */
export function parseInstagramUrl(input: string): InstagramLink | null {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		return null;
	}
	if (!HOSTS.has(url.hostname.toLowerCase())) return null;

	const segments = url.pathname.split('/').filter(Boolean);
	// Optionaler Benutzername vor /p/ oder /reel/, z. B. instagram.com/marke/p/ABC123/
	const index = segments.findIndex((s) => s in KIND_BY_SEGMENT || s === 'stories');
	if (index === -1) return null;

	const segment = segments[index];
	if (segment === 'stories') {
		const user = segments[index + 1];
		const id = segments[index + 2];
		if (!user || !id || !/^\d+$/.test(id)) return null;
		return {
			url: `https://www.instagram.com/stories/${user}/${id}/`,
			shortcode: null,
			kind: 'story'
		};
	}

	const shortcode = segments[index + 1];
	if (!shortcode || !SHORTCODE.test(shortcode)) return null;
	const kind = KIND_BY_SEGMENT[segment];
	const path = kind === 'reel' ? 'reel' : kind === 'tv' ? 'tv' : 'p';
	return { url: `https://www.instagram.com/${path}/${shortcode}/`, shortcode, kind };
}

/**
 * Sucht den ersten Instagram-Link in beliebigen Texten, z. B. in den Feldern
 * `url`, `text` und `title` eines Web Share Targets. Android-Instagram legt den
 * Link oft im Feld `text` ab, zusammen mit einem Begleitsatz.
 */
export function findInstagramLink(
	...texts: Array<string | null | undefined>
): InstagramLink | null {
	for (const text of texts) {
		if (!text) continue;
		const direct = parseInstagramUrl(text);
		if (direct) return direct;
		for (const match of text.matchAll(URL_IN_TEXT)) {
			const candidate = match[0].replace(/[).,;!?]+$/, '');
			const link = parseInstagramUrl(candidate);
			if (link) return link;
		}
	}
	return null;
}
