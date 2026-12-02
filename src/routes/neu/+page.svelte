<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { findInstagramLink } from '#shared/instagram.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { leereWerte, pruefe, type FormFehler } from '#lib/giveaway-form.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import GiveawayForm from '#lib/components/GiveawayForm.svelte';

	// Vorbefüllt aus dem Teilen-Menü (Phase 4) oder einem Link: ?url=…, ?text=…, ?title=…
	const params = page.url.searchParams;
	const geteilt = findInstagramLink(params.get('url'), params.get('text'), params.get('title'));

	let werte = $state(leereWerte(geteilt?.url ?? params.get('url') ?? ''));
	let fehler = $state<FormFehler>({});
	let busy = $state(false);
	let error = $state<string | null>(null);
	let dublette = $state<{ id: string; gewinn: string | null } | null>(null);

	// Schon eingetragen? Sobald ein gültiger Link im Feld steht, in der Gruppe nachsehen.
	const shortcode = $derived(findInstagramLink(werte.url)?.shortcode ?? null);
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
			const neu = await giveaways.create(ergebnis.daten);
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
			Für „{groups.current.name}“. Felder, die du nicht kennst, kannst du leer lassen.
		</p>

		<div class="card">
			<GiveawayForm bind:werte {fehler} {busy} submitLabel="Speichern" onsubmit={speichern}>
				{#snippet nachLink()}
					{#if dublette}
						<p class="alert-warn mt-2" role="status">
							Schon eingetragen{dublette.gewinn ? `: ${dublette.gewinn}` : ''}.
							<a class="font-medium underline" href={resolve('/g/[id]', { id: dublette.id })}>
								Ansehen
							</a>
						</p>
					{/if}
				{/snippet}
			</GiveawayForm>
		</div>

		{#if error}
			<p class="alert-error" role="alert">{error}</p>
		{/if}
	{/if}
</main>
