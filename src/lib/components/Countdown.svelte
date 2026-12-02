<script lang="ts">
	import { clock } from '#lib/clock.svelte.ts';
	import { countdown, formatEnde, type Dringlichkeit } from '#lib/time.ts';

	interface Props {
		endsAt: string | null;
		unsicher?: boolean;
	}

	let { endsAt, unsicher = false }: Props = $props();

	const info = $derived(countdown(endsAt, clock.now));

	const FARBE: Record<Dringlichkeit, string> = {
		dringend: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
		bald: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
		spaeter: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200',
		abgelaufen: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400',
		unbekannt:
			'border border-dashed border-stone-300 text-stone-500 dark:border-stone-600 dark:text-stone-400'
	};
</script>

<span
	class="badge {FARBE[info.dringlichkeit]}"
	title={endsAt ? `Endet ${formatEnde(endsAt)}${unsicher ? ' (unsicher)' : ''}` : undefined}
>
	{info.text}{#if unsicher && endsAt}<span aria-label="unsicher">&nbsp;?</span>{/if}
</span>
