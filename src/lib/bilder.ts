// Screenshots für die KI im Browser verkleinern. Die Bilder verlassen das Gerät nur als
// verkleinertes JPEG in der Anfrage an die Edge Function und werden nirgends gespeichert.

/** Längste Kante, mit der Claude Bilder ohne weitere Verkleinerung verarbeitet. */
const MAX_KANTE = 1568;
/** Grenze der Edge Function: 1,5 MB Bilddaten. */
const MAX_BYTES = 1.5 * 1024 * 1024;

export interface Screenshot {
	media_type: 'image/jpeg';
	/** Base64 ohne `data:`-Präfix */
	data: string;
	/** Für die Vorschau */
	vorschau: string;
}

function alsBlob(canvas: HTMLCanvasElement, qualitaet: number): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Bild konnte nicht umgewandelt werden'))),
			'image/jpeg',
			qualitaet
		);
	});
}

async function base64(blob: Blob): Promise<string> {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binaer = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binaer += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binaer);
}

/** Verkleinert ein Bild auf höchstens 1568 px Kantenlänge und speichert es als JPEG. */
export async function verkleinere(datei: File): Promise<Screenshot> {
	const bild = await createImageBitmap(datei);
	const faktor = Math.min(1, MAX_KANTE / Math.max(bild.width, bild.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(bild.width * faktor));
	canvas.height = Math.max(1, Math.round(bild.height * faktor));
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Kein Canvas verfügbar');
	// Weißer Hintergrund, falls das Bild transparent ist (PNG).
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.drawImage(bild, 0, 0, canvas.width, canvas.height);
	bild.close();

	let blob = await alsBlob(canvas, 0.8);
	if (blob.size > MAX_BYTES) blob = await alsBlob(canvas, 0.6);
	if (blob.size > MAX_BYTES) throw new Error('Bild ist zu groß');
	return {
		media_type: 'image/jpeg',
		data: await base64(blob),
		vorschau: URL.createObjectURL(blob)
	};
}
