<script lang="ts">
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/errors.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import type { Giveaway } from '#lib/list.ts';
	import GiveawayCard from '#lib/components/GiveawayCard.svelte';

	let items = $state<Giveaway[]>([]);
	let seite = $state(0);
	let mehr = $state(false);
	let laedt = $state(true);
	let error = $state<string | null>(null);

	async function lade(naechsteSeite: number) {
		laedt = true;
		error = null;
		try {
			const ergebnis = await giveaways.archiv(naechsteSeite);
			const bekannt = new Set(items.map((g) => g.id));
			items = [...items, ...ergebnis.items.filter((g) => !bekannt.has(g.id))];
			mehr = ergebnis.mehr;
			seite = naechsteSeite;
		} catch (err) {
			error = errorMessage(err);
		} finally {
			laedt = false;
		}
	}

	// Bei Gruppenwechsel von vorn beginnen. Warten, bis die Liste der Gruppe steht.
	$effect(() => {
		const groupId = groups.current?.id;
		if (!groupId || !giveaways.loaded) return;
		items = [];
		mehr = false;
		void lade(0);
	});

	// Von anderen gelöschte Einträge ausblenden.
	const sichtbar = $derived(items.filter((g) => !giveaways.geloescht[g.id]));
</script>

<svelte:head>
	<title>Archiv · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex flex-col gap-6 pt-2">
	<header>
		<h1 class="text-2xl font-semibold">Archiv</h1>
		<p class="mt-1 text-sm text-stone-600 dark:text-stone-400">
			Abgelaufene Gewinnspiele, die zuletzt beendeten zuerst.
		</p>
	</header>

	{#if error}
		<p class="alert-error" role="alert">{error}</p>
	{/if}

	{#if sichtbar.length === 0 && laedt}
		<p class="py-12 text-center text-stone-500" role="status">Lädt …</p>
	{:else if sichtbar.length === 0 && !error}
		<p class="alert-info">
			Noch nichts abgelaufen. <a class="underline" href={resolve('/')}>Zur Liste</a>
		</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each sichtbar as giveaway (giveaway.id)}
				<li><GiveawayCard {giveaway} archiv /></li>
			{/each}
		</ul>
		{#if mehr}
			<button class="btn-secondary" type="button" disabled={laedt} onclick={() => lade(seite + 1)}>
				{laedt ? 'Lädt …' : 'Ältere laden'}
			</button>
		{/if}
	{/if}
</main>
