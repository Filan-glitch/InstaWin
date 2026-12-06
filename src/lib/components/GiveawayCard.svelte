<script lang="ts">
	import { resolve } from '$app/paths';
	import { AUFGABEN_LABEL, type Aufgabe } from '#shared/regions.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { STATUS_LABEL, type Giveaway } from '#lib/list.ts';
	import Countdown from './Countdown.svelte';
	import StatusToggle from './StatusToggle.svelte';

	interface Props {
		giveaway: Giveaway;
		/** Im Archiv: Status nur anzeigen, nicht mehr ändern. */
		archiv?: boolean;
	}

	let { giveaway, archiv = false }: Props = $props();

	const status = $derived(giveaways.statusVon(giveaway.id));
	const aufgaben = $derived(
		giveaway.aufgaben.map((a) => AUFGABEN_LABEL[a as Aufgabe] ?? a).join(' · ')
	);
</script>

<article class="card flex flex-col gap-3 p-4">
	<div class="flex items-center justify-between gap-2">
		<Countdown endsAt={giveaway.ends_at} unsicher={giveaway.ends_at_unsicher} />
		{#if giveaway.regionen.length > 0}
			<span class="truncate text-xs text-stone-500">{giveaway.regionen.join(', ')}</span>
		{/if}
	</div>

	<a class="group block" href={resolve('/g/[id]', { id: giveaway.id })}>
		{#if giveaway.veranstalter}
			<p class="truncate text-sm text-stone-500">{giveaway.veranstalter}</p>
		{/if}
		<h2 class="font-semibold group-hover:underline">
			{giveaway.gewinn || 'Gewinnspiel ohne Beschreibung'}
		</h2>
		{#if aufgaben}
			<p class="mt-1 text-sm text-stone-600 dark:text-stone-400">{aufgaben}</p>
		{/if}
		{#if giveaway.warnungen.length > 0}
			<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">
				⚠ {giveaway.warnungen.length === 1
					? giveaway.warnungen[0]
					: `${giveaway.warnungen.length} Hinweise`}
			</p>
		{/if}
	</a>

	{#if archiv}
		<p class="text-sm text-stone-600 dark:text-stone-400">
			Mein Status: <span class="font-medium">{STATUS_LABEL[status]}</span>
		</p>
	{:else}
		<div class="flex flex-col gap-2">
			<StatusToggle giveawayId={giveaway.id} titel={giveaway.gewinn} rueckgaengig />
			<a
				class="btn-secondary min-h-10 text-sm"
				href={giveaway.url}
				target="_blank"
				rel="external noopener noreferrer"
			>
				Bei Instagram öffnen ↗
			</a>
		</div>
	{/if}
</article>
