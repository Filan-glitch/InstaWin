<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { MAX_POSTTEXT, MAX_SCREENSHOTS, type Extraktion } from '#shared/extraction-schema.ts';
	import { findInstagramLink } from '#shared/instagram.ts';
	import { verkleinere, type Screenshot } from '#lib/bilder.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { liesAus } from '#lib/extract.ts';
	import {
		leereWerte,
		markierungAus,
		pruefe,
		werteAusExtraktion,
		type FormFehler,
		type Markierung
	} from '#lib/giveaway-form.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import GiveawayForm from '#lib/components/GiveawayForm.svelte';

	// Vorbefüllt aus dem Teilen-Menü (Phase 4) oder einem Link: ?url=…, ?text=…, ?title=…
	const params = page.url.searchParams;
	const geteilt = findInstagramLink(params.get('url'), params.get('text'), params.get('title'));
	// Android teilt oft Beschreibung und Link zusammen im Feld `text`.
	const geteilterText = (params.get('text') ?? '').replace(/https?:\/\/\S+/g, '').trim();

	let werte = $state(leereWerte(geteilt?.url ?? params.get('url') ?? ''));
	let fehler = $state<FormFehler>({});
	let markiert = $state<Markierung>({});
	let busy = $state(false);
	let error = $state<string | null>(null);
	let dublette = $state<{ id: string; gewinn: string | null } | null>(null);

	let posttext = $state(geteilterText.length >= 20 ? geteilterText.slice(0, MAX_POSTTEXT) : '');
	let screenshots = $state<Screenshot[]>([]);
	let kiLaeuft = $state(false);
	let kiFehler = $state<string | null>(null);
	let kiErgebnis = $state<Extraktion | null>(null);

	const link = $derived(findInstagramLink(werte.url));
	const hatInhalt = $derived(posttext.trim().length > 0 || screenshots.length > 0);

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

	async function waehleBilder(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const dateien = [...(input.files ?? [])].slice(0, MAX_SCREENSHOTS - screenshots.length);
		input.value = '';
		kiFehler = null;
		for (const datei of dateien) {
			try {
				screenshots.push(await verkleinere(datei));
			} catch {
				kiFehler = `„${datei.name}“ ließ sich nicht als Bild lesen.`;
			}
		}
	}

	function entferneBild(index: number) {
		URL.revokeObjectURL(screenshots[index].vorschau);
		screenshots.splice(index, 1);
	}

	onDestroy(() => screenshots.forEach((s) => URL.revokeObjectURL(s.vorschau)));

	async function mitKi() {
		kiFehler = null;
		if (!link) {
			fehler = {
				...fehler,
				url: 'Das ist kein Link zu einem Instagram-Post, Reel oder einer Story.'
			};
			return;
		}
		if (!hatInhalt) {
			kiFehler = 'Füge den Text des Posts ein oder wähle einen Screenshot.';
			return;
		}
		kiLaeuft = true;
		try {
			const ergebnis = await liesAus({
				url: link.url,
				text: posttext.trim() || undefined,
				bilder: screenshots.map(({ media_type, data }) => ({ media_type, data }))
			});
			if (ergebnis.ok) {
				werte = werteAusExtraktion(ergebnis.daten, werte.url);
				markiert = markierungAus(ergebnis.daten);
				kiErgebnis = ergebnis.daten;
				fehler = {};
			} else {
				kiFehler = ergebnis.fehler;
			}
		} finally {
			kiLaeuft = false;
		}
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

<main class="flex flex-col gap-6 pt-2">
	<header class="flex items-center gap-2">
		<a class="btn-link" href={resolve('/')}>← Liste</a>
		<h1 class="text-2xl font-semibold">Eintragen</h1>
	</header>

	{#if !groups.current}
		<p class="alert-info">Tritt zuerst einer Gruppe bei oder gründe eine.</p>
	{:else}
		<p class="text-sm text-stone-600 dark:text-stone-400">
			Für „{groups.current.name}“. Pflicht sind nur der Link und was es zu gewinnen gibt.
		</p>

		<div class="card">
			<GiveawayForm
				bind:werte
				bind:markiert
				{fehler}
				{busy}
				submitLabel="Speichern"
				onsubmit={speichern}
			>
				{#snippet nachLink()}
					{#if dublette}
						<p class="alert-warn mt-2" role="status">
							Schon eingetragen{dublette.gewinn ? `: ${dublette.gewinn}` : ''}.
							<a class="font-medium underline" href={resolve('/g/[id]', { id: dublette.id })}>
								Ansehen
							</a>
						</p>
					{:else}
						<section
							class="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-stone-300 p-3 dark:border-stone-700"
							aria-labelledby="ki-titel"
						>
							<div>
								<h2 id="ki-titel" class="font-semibold">Mit KI ausfüllen</h2>
								<p class="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
									Beschreibung einfügen oder Screenshots wählen. Beides geht zur Auswertung an
									Claude (Anthropic); Screenshots werden nicht gespeichert.
								</p>
							</div>

							<div>
								<label class="label" for="posttext">Text aus dem Post</label>
								<textarea
									id="posttext"
									class="input"
									rows="3"
									maxlength={MAX_POSTTEXT}
									placeholder="Beschreibung aus Instagram hier einfügen"
									bind:value={posttext}></textarea>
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
												class="grid h-24 w-16 cursor-pointer place-items-center rounded-lg border border-dashed border-stone-400 text-2xl text-stone-500 focus-within:outline-2 focus-within:outline-rose-700 hover:bg-stone-100 dark:border-stone-600 dark:hover:bg-stone-800"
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

							<button
								type="button"
								class="btn-secondary"
								disabled={kiLaeuft || !hatInhalt}
								onclick={mitKi}
							>
								{kiLaeuft ? 'KI liest den Post …' : 'Mit KI ausfüllen'}
							</button>
							{#if kiFehler}
								<p class="alert-error" role="alert">{kiFehler}</p>
							{/if}
						</section>

						{#if kiErgebnis}
							<div class="mt-3 flex flex-col gap-2" role="status">
								{#if !kiErgebnis.ist_gewinnspiel}
									<p class="alert-warn">
										Das sieht nicht nach einem Gewinnspiel aus. Prüf den Post, bevor du speicherst.
									</p>
								{/if}
								<p class="alert-info">
									Von der KI ausgefüllt.
									{#if Object.values(markiert).some(Boolean)}
										Gelb markierte Felder bitte prüfen.
									{:else}
										Bitte kurz prüfen und speichern.
									{/if}
								</p>
								{#if kiErgebnis.warnungen.length > 0}
									<ul class="alert-warn flex list-none flex-col gap-1">
										{#each kiErgebnis.warnungen as warnung, i (i)}
											<li>⚠ {warnung}</li>
										{/each}
									</ul>
								{/if}
							</div>
						{/if}
					{/if}
				{/snippet}
			</GiveawayForm>
		</div>

		{#if error}
			<p class="alert-error" role="alert">{error}</p>
		{/if}
	{/if}
</main>
