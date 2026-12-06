<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		gueltigeUrl,
		MAX_POSTTEXT,
		MAX_SCREENSHOTS,
		type Extraktion,
		type TbStatus
	} from '#shared/extraction-schema.ts';
	import { findInstagramLink } from '#shared/instagram.ts';
	import { verkleinere, type Screenshot } from '#lib/bilder.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { liesAus } from '#lib/extract.ts';
	import { bereiteAuf, holeGeteiltes } from '#lib/teilen.ts';
	import {
		leereWerte,
		markierungAus,
		pruefe,
		TB_FEHLER,
		werteAusExtraktion,
		type FormFehler,
		type Markierung
	} from '#lib/giveaway-form.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import GiveawayForm from '#lib/components/GiveawayForm.svelte';

	// Vorbefüllt aus einem Link (?url=…, ?text=…, ?title=…) oder aus dem Teilen-Menü
	// (?geteilt=<id>, abgelegt vom Service Worker, siehe onMount).
	const params = page.url.searchParams;
	const start = bereiteAuf({
		url: params.get('url'),
		text: params.get('text'),
		title: params.get('title')
	});

	let werte = $state(leereWerte(start.url));
	let fehler = $state<FormFehler>({});
	let markiert = $state<Markierung>({});
	let busy = $state(false);
	let error = $state<string | null>(null);
	let dublette = $state<{ id: string; gewinn: string | null } | null>(null);

	let posttext = $state(start.posttext);
	let screenshots = $state<Screenshot[]>([]);
	let kiLaeuft = $state(false);
	let kiFehler = $state<string | null>(null);
	let kiErgebnis = $state<Extraktion | null>(null);
	let kiTb = $state<TbStatus | null>(null);
	let teilenHinweis = $state<{ fehler: boolean; text: string } | null>(null);
	let einfuegenFehler = $state<string | null>(null);
	const kannEinfuegen = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
	let ergebnisBereich = $state<HTMLElement | null>(null);

	const link = $derived(findInstagramLink(werte.url));
	const offeneFelder = $derived(Object.values(markiert).filter(Boolean).length);
	const tbLink = $derived(gueltigeUrl(werte.teilnahmebedingungen));
	// Die Teilnahmebedingungen allein reichen der KI auch.
	const hatInhalt = $derived(posttext.trim().length > 0 || screenshots.length > 0 || !!tbLink);

	// Schon eingetragen? Sobald ein gültiger Link im Feld steht, in der Gruppe nachsehen.
	const shortcode = $derived(link?.shortcode ?? null);
	$effect(() => {
		const code = shortcode;
		const groupId = groups.current?.id;
		dublette = null;
		if (!code || !groupId || !giveaways.loaded) return;
		let aktuell = true;
		const timer = setTimeout(() => {
			giveaways
				.findByShortcode(code)
				.then((treffer) => {
					if (aktuell) dublette = treffer;
				})
				.catch(() => {
					// Die Prüfung ist nur ein Hinweis; beim Speichern greift der Unique-Index.
				});
		}, 300);
		return () => {
			aktuell = false;
			clearTimeout(timer);
		};
	});

	/** Fügt Bilder bis zur Höchstzahl hinzu und gibt zurück, wie viele es geschafft haben. */
	async function fuegeBilderHinzu(dateien: File[]): Promise<number> {
		kiFehler = null;
		let hinzu = 0;
		for (const datei of dateien.slice(0, MAX_SCREENSHOTS - screenshots.length)) {
			try {
				screenshots.push(await verkleinere(datei));
				hinzu++;
			} catch {
				kiFehler = `„${datei.name}“ ließ sich nicht als Bild lesen.`;
			}
		}
		return hinzu;
	}

	async function waehleBilder(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const dateien = [...(input.files ?? [])];
		input.value = '';
		await fuegeBilderHinzu(dateien);
	}

	const LINK_KOPIEREN =
		'In Instagram auf „Teilen“ und „Link kopieren“ tippen, dann hier „Einfügen“.';

	onMount(() => {
		const id = params.get('geteilt');
		if (id) void uebernimmGeteiltes(id);
	});

	/** Übernimmt, was der Service Worker aus dem Teilen-Menü abgelegt hat. */
	async function uebernimmGeteiltes(id: string) {
		// Adresse aufräumen, damit Neuladen nicht noch einmal danach sucht.
		void replaceState(resolve('/neu'), {});
		if (id === 'fehler') {
			teilenHinweis = {
				fehler: true,
				text: 'Das Teilen hat diesmal nicht geklappt, weil die App gerade erst eingerichtet wurde. Bitte teile noch einmal.'
			};
			return;
		}
		const paket = await holeGeteiltes(id).catch(() => null);
		if (!paket) {
			teilenHinweis = {
				fehler: true,
				text: 'Das Geteilte ist nicht mehr da. Bitte teile noch einmal.'
			};
			return;
		}
		const geteilt = bereiteAuf(paket);
		if (geteilt.url && !werte.url.trim()) werte.url = geteilt.url;
		if (geteilt.posttext && !posttext.trim()) posttext = geteilt.posttext;
		const hinzu = await fuegeBilderHinzu(paket.bilder);
		if (hinzu === 0) return;
		const teile = [hinzu === 1 ? '1 Screenshot übernommen.' : `${hinzu} Screenshots übernommen.`];
		if (paket.bilder.length + paket.weitereBilder > hinzu && !kiFehler) {
			teile.push(`Mehr als ${MAX_SCREENSHOTS} gehen nicht, den Rest habe ich weggelassen.`);
		}
		teile.push('Tippe auf „Mit KI ausfüllen“.');
		if (!geteilt.link) teile.push(`Den Link zum Post brauchst du zum Speichern: ${LINK_KOPIEREN}`);
		teilenHinweis = { fehler: false, text: teile.join(' ') };
	}

	async function einfuegen() {
		einfuegenFehler = null;
		let inhalt: string;
		try {
			inhalt = await navigator.clipboard.readText();
		} catch {
			einfuegenFehler =
				'Einfügen wurde nicht erlaubt. Tippe lange ins Feld und wähle dort „Einfügen“.';
			return;
		}
		const eingefuegt = bereiteAuf({ text: inhalt });
		if (!eingefuegt.link) {
			einfuegenFehler = `In der Zwischenablage ist kein Instagram-Link. ${LINK_KOPIEREN}`;
			return;
		}
		werte.url = eingefuegt.link.url;
		if (eingefuegt.posttext && !posttext.trim()) posttext = eingefuegt.posttext;
		fehler = { ...fehler, url: undefined };
	}

	function entferneBild(index: number) {
		URL.revokeObjectURL(screenshots[index].vorschau);
		screenshots.splice(index, 1);
	}

	onDestroy(() => screenshots.forEach((s) => URL.revokeObjectURL(s.vorschau)));

	async function mitKi() {
		kiFehler = null;
		// Ohne Link geht es auch (z. B. nur geteilte Screenshots); ein falscher Link wird aber gemeldet.
		if (werte.url.trim() && !link) {
			fehler = {
				...fehler,
				url: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.'
			};
			return;
		}
		if (werte.teilnahmebedingungen.trim() && !tbLink) {
			fehler = { ...fehler, teilnahmebedingungen: TB_FEHLER };
			return;
		}
		if (!hatInhalt) {
			kiFehler = 'Füge den Text des Posts ein oder wähle einen Screenshot.';
			return;
		}
		kiLaeuft = true;
		let ausgefuellt = false;
		try {
			const ergebnis = await liesAus({
				url: link?.url,
				teilnahmebedingungen_url: tbLink ?? undefined,
				text: posttext.trim() || undefined,
				bilder: screenshots.map(({ media_type, data }) => ({ media_type, data }))
			});
			if (ergebnis.ok) {
				werte = werteAusExtraktion(ergebnis.daten, werte.url, werte.teilnahmebedingungen);
				markiert = markierungAus(ergebnis.daten);
				kiErgebnis = ergebnis.daten;
				kiTb = ergebnis.teilnahmebedingungen;
				fehler = {};
				ausgefuellt = true;
			} else {
				kiFehler = ergebnis.fehler;
			}
		} finally {
			kiLaeuft = false;
		}
		if (ausgefuellt) await zeigeErgebnis();
	}

	/** Führt zum Ergebnis, direkt darunter folgen die gelb markierten Felder. */
	async function zeigeErgebnis() {
		// Erst wenn die Ladeanzeige weg ist, steht das Ergebnis an seinem Platz.
		await tick();
		const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
		ergebnisBereich?.scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'start' });
		ergebnisBereich?.focus({ preventScroll: true });
	}

	async function speichern() {
		error = null;
		const ergebnis = pruefe(werte);
		if (!ergebnis.ok) {
			fehler = ergebnis.fehler;
			return;
		}
		fehler = {};
		busy = true;
		try {
			const neu = await giveaways.create({
				...ergebnis.daten,
				rohtext: posttext.trim().slice(0, MAX_POSTTEXT) || null
			});
			await goto(resolve('/g/[id]', { id: neu.id }), { replaceState: true });
		} catch (err) {
			error = errorMessage(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Eintragen · Gewinnspiel-Radar</title>
</svelte:head>

{#snippet funken(klasse: string)}
	<svg class="{klasse} shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d="M10 2.5l1.9 5.6 5.6 1.9-5.6 1.9L10 17.5l-1.9-5.6L2.5 10l5.6-1.9z" />
		<path d="M18.5 13.5l.95 2.55 2.55.95-2.55.95-.95 2.55-.95-2.55L15 17l2.55-.95z" />
	</svg>
{/snippet}

<main class="flex flex-col gap-6 pt-2">
	<h1 class="text-2xl font-semibold">Eintragen</h1>

	{#if !groups.current}
		<p class="alert-info">
			Tritt zuerst einer Gruppe bei oder gründe eine.
			<a class="font-medium underline underline-offset-4" href={resolve('/')}>Zur Startseite</a>
		</p>
	{:else}
		<p class="text-sm text-stone-600 dark:text-stone-400">
			Für „{groups.current.name}“. Pflicht sind nur der Link und was es zu gewinnen gibt.
		</p>

		{#if teilenHinweis}
			<p
				class={teilenHinweis.fehler ? 'alert-warn' : 'alert-info'}
				role={teilenHinweis.fehler ? 'alert' : 'status'}
			>
				{teilenHinweis.text}
			</p>
		{/if}

		<div class="card">
			<GiveawayForm
				bind:werte
				bind:markiert
				{fehler}
				{busy}
				submitLabel="Speichern"
				onsubmit={speichern}
			>
				{#snippet nebenLink()}
					{#if kannEinfuegen}
						<button type="button" class="btn-secondary shrink-0" onclick={einfuegen}>
							Einfügen
						</button>
					{/if}
				{/snippet}

				{#snippet nachLink()}
					{#if einfuegenFehler}
						<p class="field-error" role="alert">{einfuegenFehler}</p>
					{/if}
					{#if dublette}
						<p class="alert-warn mt-2" role="status">
							Schon eingetragen{dublette.gewinn ? `: ${dublette.gewinn}` : ''}.
							<a class="font-medium underline" href={resolve('/g/[id]', { id: dublette.id })}>
								Ansehen
							</a>
						</p>
					{/if}
				{/snippet}

				{#snippet nachTb()}
					{#if !dublette}
						<div class="flex flex-col gap-4">
							<section
								class="-mx-2 flex flex-col gap-4 rounded-2xl bg-rose-50 p-4 ring-1 ring-rose-200 dark:bg-rose-950/30 dark:ring-rose-900"
								aria-labelledby="ki-titel"
								aria-busy={kiLaeuft}
							>
								<div>
									<h2
										id="ki-titel"
										class="flex items-center gap-2 font-semibold text-rose-800 dark:text-rose-300"
									>
										{@render funken('size-5')}
										Mit KI ausfüllen
									</h2>
									<p class="mt-1 text-sm text-stone-700 dark:text-stone-300">
										Screenshots vom Post und der ganzen Beschreibung (vorher auf „mehr“ tippen)
										wählen oder Text einfügen. Die KI füllt den Rest aus und liest die
										Teilnahmebedingungen mit, wenn sie den Link dazu kennt.
									</p>
								</div>

								<div>
									<span class="label" id="screenshots-label">
										Screenshots (bis zu {MAX_SCREENSHOTS})
									</span>
									<ul class="flex flex-wrap gap-3" aria-labelledby="screenshots-label">
										{#each screenshots as bild, i (bild.vorschau)}
											<li class="relative">
												<img
													src={bild.vorschau}
													alt="Screenshot {i + 1}"
													class="h-24 w-16 rounded-lg object-cover ring-1 ring-stone-200 dark:ring-stone-700"
												/>
												<button
													type="button"
													class="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-stone-900 text-sm text-white dark:bg-stone-100 dark:text-stone-900"
													aria-label="Screenshot {i + 1} entfernen"
													onclick={() => entferneBild(i)}
												>
													✕
												</button>
											</li>
										{/each}
										{#if screenshots.length < MAX_SCREENSHOTS}
											<li>
												<label
													class="grid h-24 w-16 cursor-pointer place-items-center rounded-lg border border-dashed border-rose-300 bg-white text-2xl text-rose-700 focus-within:outline-2 focus-within:outline-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-stone-900 dark:text-rose-400 dark:hover:bg-rose-950"
												>
													<span aria-hidden="true">＋</span>
													<span class="sr-only">Screenshot hinzufügen</span>
													<input
														type="file"
														accept="image/*"
														multiple
														class="sr-only"
														onchange={waehleBilder}
													/>
												</label>
											</li>
										{/if}
									</ul>
								</div>

								<div>
									<label class="label" for="posttext">
										Text aus dem Post (falls du ihn kopieren kannst)
									</label>
									<textarea
										id="posttext"
										class="input"
										rows="3"
										maxlength={MAX_POSTTEXT}
										placeholder="Beschreibung aus Instagram hier einfügen"
										bind:value={posttext}></textarea>
								</div>

								<div class="flex flex-col gap-2">
									<button
										type="button"
										class="{kiErgebnis
											? 'btn-secondary'
											: 'btn-primary shadow-sm'} disabled:cursor-wait disabled:opacity-80"
										disabled={kiLaeuft}
										onclick={mitKi}
									>
										{#if kiLaeuft}
											<svg
												class="size-5 animate-spin motion-reduce:animate-none"
												viewBox="0 0 24 24"
												fill="none"
												aria-hidden="true"
											>
												<circle
													cx="12"
													cy="12"
													r="9"
													stroke="currentColor"
													stroke-opacity="0.25"
													stroke-width="3"
												/>
												<path
													d="M21 12a9 9 0 0 0-9-9"
													stroke="currentColor"
													stroke-width="3"
													stroke-linecap="round"
												/>
											</svg>
											KI liest den Post …
										{:else if kiErgebnis}
											{@render funken('size-4')}
											Noch einmal mit KI ausfüllen
										{:else}
											{@render funken('size-5')}
											Mit KI ausfüllen
										{/if}
									</button>
									{#if kiLaeuft}
										<p class="text-center text-xs text-stone-600 dark:text-stone-400" role="status">
											Das dauert ein paar Sekunden.
										</p>
									{/if}
									{#if kiFehler}
										<p class="alert-error" role="alert">{kiFehler}</p>
									{/if}
								</div>

								<p class="text-xs text-stone-600 dark:text-stone-400">
									Geht zur Auswertung an Claude (Anthropic), Screenshots werden nicht gespeichert.
									<a class="underline underline-offset-4" href="{resolve('/datenschutz')}#ki">
										Mehr zum Datenschutz
									</a>
								</p>
							</section>

							{#if kiErgebnis}
								<div
									bind:this={ergebnisBereich}
									class="flex scroll-mt-4 flex-col gap-2 rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
									tabindex="-1"
									role="status"
								>
									{#if !kiErgebnis.ist_gewinnspiel}
										<p class="alert-warn">
											Das sieht nicht nach einem Gewinnspiel aus. Prüf den Post, bevor du
											speicherst.
										</p>
									{/if}
									{#if !link}
										<p class="alert-warn">Jetzt fehlt noch der Link zum Post. {LINK_KOPIEREN}</p>
									{/if}
									<div class="alert-info flex flex-col gap-2">
										<p>
											<span class="font-semibold text-stone-900 dark:text-stone-100">
												<span aria-hidden="true">✓</span> Von der KI ausgefüllt.
											</span>
											{#if offeneFelder === 0}
												Bitte kurz prüfen und speichern.
											{:else if offeneFelder === 1}
												1 Feld ist gelb markiert, bitte prüfen.
											{:else}
												{offeneFelder} Felder sind gelb markiert, bitte prüfen.
											{/if}
										</p>
										{#if kiTb?.gelesen}
											<p>
												{kiTb.gefunden
													? 'Im Post stand ein Link zu den Teilnahmebedingungen, die KI hat sie mitgelesen.'
													: 'Die KI hat die Teilnahmebedingungen mitgelesen.'}
											</p>
										{:else if kiTb}
											<p class="text-amber-900 dark:text-amber-200">
												Die Teilnahmebedingungen ließen sich nicht lesen ({kiTb.grund}). Die KI hat
												nur den Post ausgewertet.
											</p>
										{/if}
										{#if markiert.teilnahmebedingungen && !werte.teilnahmebedingungen.trim()}
											<p>
												Trag den Link zu den Teilnahmebedingungen (z. B. aus der Bio) oben ein und
												tippe noch einmal auf die KI, dann liest sie sie mit.
											</p>
										{/if}
										{#if kiErgebnis.warnungen.length > 0}
											<ul
												class="flex flex-col gap-1 border-t border-stone-300 pt-2 text-amber-900 dark:border-stone-700 dark:text-amber-200"
												aria-label="Hinweise der KI"
											>
												{#each kiErgebnis.warnungen as warnung, i (i)}
													<li class="flex gap-2">
														<span aria-hidden="true">⚠</span>
														<span>{warnung}</span>
													</li>
												{/each}
											</ul>
										{/if}
									</div>
								</div>
							{/if}

							<p
								class="flex items-center gap-3 text-xs font-medium text-stone-500 before:h-px before:flex-1 before:bg-stone-200 after:h-px after:flex-1 after:bg-stone-200 dark:text-stone-400 dark:before:bg-stone-800 dark:after:bg-stone-800"
							>
								{kiErgebnis ? 'Angaben prüfen' : 'Oder von Hand ausfüllen'}
							</p>
						</div>
					{/if}
				{/snippet}
			</GiveawayForm>
		</div>

		{#if error}
			<p class="alert-error" role="alert">{error}</p>
		{/if}
	{/if}
</main>
