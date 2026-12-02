<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { AUFGABEN_LABEL, REGION_LABEL, type Aufgabe, type Region } from '#shared/regions.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { pruefe, werteAus, type FormFehler, type FormWerte } from '#lib/giveaway-form.ts';
	import { giveaways, type Teilnahme } from '#lib/giveaways.svelte.ts';
	import { STATUS_LABEL, istAbgelaufen, type Giveaway } from '#lib/list.ts';
	import { formatEnde } from '#lib/time.ts';
	import Countdown from '#lib/components/Countdown.svelte';
	import GiveawayForm from '#lib/components/GiveawayForm.svelte';
	import StatusToggle from '#lib/components/StatusToggle.svelte';

	const id = $derived(page.params.id ?? '');

	// Laufende Gewinnspiele kommen live aus der Liste; abgelaufene (Archiv) werden einzeln geladen.
	let geladen = $state<Giveaway | null>(null);
	let ladeStatus = $state<'laedt' | 'fertig' | 'fehler'>('laedt');
	const live = $derived(giveaways.items.find((g) => g.id === id) ?? null);
	const geloescht = $derived(!!giveaways.geloescht[id]);
	const giveaway = $derived(geloescht ? null : (live ?? geladen));

	$effect(() => {
		const aktuelleId = id;
		if (!giveaways.loaded || live || geloescht) return;
		let aktuell = true;
		ladeStatus = 'laedt';
		giveaways
			.get(aktuelleId)
			.then((g) => {
				if (!aktuell) return;
				geladen = g;
				ladeStatus = 'fertig';
			})
			.catch(() => {
				if (aktuell) ladeStatus = 'fehler';
			});
		return () => {
			aktuell = false;
		};
	});

	const abgelaufen = $derived(!!giveaway && istAbgelaufen(giveaway, clock.now));
	const istErsteller = $derived(!!giveaway && giveaway.created_by === auth.user?.id);
	const meinStatus = $derived(giveaways.statusVon(id));

	// Wer hat mitgemacht? Neu laden, wenn sich der eigene Status ändert.
	let teilnahmen = $state<Teilnahme[]>([]);
	$effect(() => {
		const aktuelleId = id;
		void meinStatus;
		if (!giveaway) return;
		let aktuell = true;
		giveaways
			.teilnahmen(aktuelleId)
			.then((liste) => {
				if (aktuell) teilnahmen = liste;
			})
			.catch(() => {
				// Nur eine Zusatzinfo; die Seite bleibt nutzbar.
			});
		return () => {
			aktuell = false;
		};
	});
	const mitgemacht = $derived(teilnahmen.filter((t) => t.status === 'teilgenommen'));
	const ignoriert = $derived(teilnahmen.filter((t) => t.status === 'ignoriert'));

	let bearbeiten = $state(false);
	let werte = $state<FormWerte | null>(null);
	let fehler = $state<FormFehler>({});
	let busy = $state(false);
	let error = $state<string | null>(null);

	function startBearbeiten() {
		if (!giveaway) return;
		werte = werteAus(giveaway);
		fehler = {};
		error = null;
		bearbeiten = true;
	}

	async function speichern() {
		if (!werte) return;
		error = null;
		const ergebnis = pruefe(werte);
		if (!ergebnis.ok) {
			fehler = ergebnis.fehler;
			return;
		}
		fehler = {};
		busy = true;
		try {
			const neu = await giveaways.update(id, ergebnis.daten);
			if (!live) geladen = neu;
			bearbeiten = false;
		} catch (err) {
			error = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	async function loeschen() {
		if (!giveaway || !confirm('Dieses Gewinnspiel für alle in der Gruppe löschen?')) return;
		error = null;
		busy = true;
		try {
			await giveaways.remove(id);
			await goto(resolve('/'), { replaceState: true });
		} catch (err) {
			error = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	const regionen = $derived(
		giveaway?.regionen.map((r) => REGION_LABEL[r as Region] ?? r).join(', ') ?? ''
	);
	const aufgaben = $derived(giveaway?.aufgaben.map((a) => AUFGABEN_LABEL[a as Aufgabe] ?? a) ?? []);
</script>

<svelte:head>
	<title>{giveaway?.gewinn ?? 'Gewinnspiel'} · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex flex-col gap-6 pt-2">
	<header class="flex items-center gap-2">
		<a class="btn-link" href={resolve(abgelaufen ? '/archiv' : '/')}>
			← {abgelaufen ? 'Archiv' : 'Liste'}
		</a>
	</header>

	{#if geloescht}
		<p class="alert-info" role="status">
			Dieses Gewinnspiel wurde gelöscht. <a class="underline" href={resolve('/')}>Zur Liste</a>
		</p>
	{:else if !giveaway}
		{#if ladeStatus === 'laedt'}
			<p class="py-12 text-center text-stone-500" role="status">Lädt …</p>
		{:else if ladeStatus === 'fehler'}
			<p class="alert-error" role="alert">Das Gewinnspiel ließ sich nicht laden.</p>
		{:else}
			<p class="alert-info" role="status">
				Dieses Gewinnspiel gibt es nicht (mehr) oder es gehört zu einer anderen Gruppe.
			</p>
		{/if}
	{:else if bearbeiten && werte}
		<h1 class="text-2xl font-semibold">Bearbeiten</h1>
		<div class="card">
			<GiveawayForm
				bind:werte
				{fehler}
				{busy}
				submitLabel="Änderungen speichern"
				onsubmit={speichern}
			>
				{#snippet aktionen()}
					<button
						class="btn-secondary"
						type="button"
						disabled={busy}
						onclick={() => (bearbeiten = false)}
					>
						Abbrechen
					</button>
				{/snippet}
			</GiveawayForm>
		</div>
		{#if error}
			<p class="alert-error" role="alert">{error}</p>
		{/if}
	{:else}
		<article class="flex flex-col gap-4">
			<div class="flex flex-col gap-1">
				<div>
					<Countdown endsAt={giveaway.ends_at} unsicher={giveaway.ends_at_unsicher} />
				</div>
				{#if giveaway.veranstalter}
					<p class="mt-2 text-sm text-stone-500">{giveaway.veranstalter}</p>
				{/if}
				<h1 class="text-2xl font-semibold">
					{giveaway.gewinn || 'Gewinnspiel ohne Beschreibung'}
				</h1>
				<p class="text-sm text-stone-600 dark:text-stone-400">
					{#if giveaway.ends_at}
						{abgelaufen ? 'Endete' : 'Endet'}
						{formatEnde(giveaway.ends_at)}
						{#if giveaway.ends_at_unsicher}(unsicher, bitte im Post prüfen){/if}
					{:else}
						Enddatum unbekannt
					{/if}
				</p>
			</div>

			{#if giveaway.warnungen.length > 0}
				<ul class="alert-warn flex list-none flex-col gap-1">
					{#each giveaway.warnungen as warnung, i (i)}
						<li>⚠ {warnung}</li>
					{/each}
				</ul>
			{/if}

			{#if abgelaufen}
				<p class="text-sm text-stone-600 dark:text-stone-400">
					Mein Status: <span class="font-medium">{STATUS_LABEL[meinStatus]}</span>
				</p>
			{:else}
				<StatusToggle giveawayId={giveaway.id} />
			{/if}
			<a class="btn-primary" href={giveaway.url} target="_blank" rel="external noopener noreferrer">
				Bei Instagram öffnen ↗
			</a>

			<dl class="card grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
				<dt class="text-stone-500">Wer darf mitmachen</dt>
				<dd>{regionen || 'Nicht angegeben'}</dd>
				<dt class="text-stone-500">Mindestalter</dt>
				<dd>{giveaway.min_alter == null ? 'Keins angegeben' : `${giveaway.min_alter} Jahre`}</dd>
				<dt class="text-stone-500">Aufgaben</dt>
				<dd>{aufgaben.length > 0 ? aufgaben.join(', ') : 'Nicht angegeben'}</dd>
				{#if giveaway.teilnahmebedingungen_url}
					<dt class="text-stone-500">Bedingungen</dt>
					<dd>
						<a
							class="break-all text-rose-700 underline dark:text-rose-400"
							href={giveaway.teilnahmebedingungen_url}
							target="_blank"
							rel="external noopener noreferrer"
						>
							Teilnahmebedingungen ↗
						</a>
					</dd>
				{/if}
			</dl>

			<section class="card flex flex-col gap-2 text-sm">
				<h2 class="font-semibold">Wer hat mitgemacht?</h2>
				{#if mitgemacht.length === 0}
					<p class="text-stone-500">Noch niemand.</p>
				{:else}
					<ul class="flex flex-wrap gap-2">
						{#each mitgemacht as t (t.user_id)}
							<li
								class="badge bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
							>
								✓ {t.name}{t.user_id === auth.user?.id ? ' (du)' : ''}
							</li>
						{/each}
					</ul>
				{/if}
				{#if ignoriert.length > 0}
					<p class="text-stone-500">
						Ignoriert von {ignoriert
							.map((t) => t.name + (t.user_id === auth.user?.id ? ' (du)' : ''))
							.join(', ')}
					</p>
				{/if}
			</section>

			<div class="flex flex-col gap-2">
				<button class="btn-secondary" type="button" disabled={busy} onclick={startBearbeiten}>
					Bearbeiten
				</button>
				{#if istErsteller}
					<button
						class="btn-link text-red-700 dark:text-red-400"
						type="button"
						disabled={busy}
						onclick={loeschen}
					>
						Löschen
					</button>
				{/if}
			</div>
			{#if error}
				<p class="alert-error" role="alert">{error}</p>
			{/if}
		</article>
	{/if}
</main>
