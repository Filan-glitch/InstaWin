<script lang="ts">
	import { errorMessage } from '#lib/errors.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import type { Status } from '#lib/list.ts';

	interface Props {
		giveawayId: string;
	}

	let { giveawayId }: Props = $props();

	const OPTIONEN: Array<{ status: Status; label: string }> = [
		{ status: 'offen', label: 'Offen' },
		{ status: 'teilgenommen', label: 'Mitgemacht' },
		{ status: 'ignoriert', label: 'Ignorieren' }
	];

	const aktuell = $derived(giveaways.statusVon(giveawayId));
	let error = $state<string | null>(null);

	async function setze(status: Status) {
		if (status === aktuell) return;
		error = null;
		try {
			await giveaways.setStatus(giveawayId, status);
		} catch (err) {
			error = errorMessage(err);
		}
	}
</script>

<div>
	<div
		class="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800"
		role="radiogroup"
		aria-label="Mein Status"
	>
		{#each OPTIONEN as option (option.status)}
			<button
				type="button"
				role="radio"
				aria-checked={aktuell === option.status}
				class="min-h-10 rounded-lg text-sm font-medium text-stone-600 transition focus-visible:outline-2 focus-visible:outline-rose-700 aria-checked:bg-white aria-checked:shadow-sm dark:text-stone-300 dark:aria-checked:bg-stone-950 {option.status ===
				'teilgenommen'
					? 'aria-checked:text-emerald-700 dark:aria-checked:text-emerald-300'
					: 'aria-checked:text-stone-900 dark:aria-checked:text-white'}"
				onclick={() => setze(option.status)}
			>
				{option.status === 'teilgenommen' && aktuell === 'teilgenommen' ? '✓ ' : ''}{option.label}
			</button>
		{/each}
	</div>
	{#if error}
		<p class="field-error" role="alert">{error}</p>
	{/if}
</div>
