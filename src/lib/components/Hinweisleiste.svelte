<script lang="ts">
	import { fly } from 'svelte/transition';
	import { errorMessage } from '#lib/errors.ts';
	import { hinweis, type Hinweis } from '#lib/hinweis.svelte.ts';

	interface Props {
		/** Die untere Navigation ist zu sehen: Hinweis darüber anzeigen. */
		ueberNavigation: boolean;
	}

	let { ueberNavigation }: Props = $props();

	const ruhig =
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	async function ausfuehren(h: Hinweis) {
		if (!h.aktion) return;
		try {
			await h.aktion.ausfuehren();
			hinweis.schliesse(h.id);
		} catch (err) {
			hinweis.zeige(errorMessage(err));
		}
	}
</script>

<!-- Der Bereich bleibt immer im DOM, damit Screenreader neue Hinweise vorlesen. -->
<div
	class="pointer-events-none fixed inset-x-0 z-20 px-4 {ueberNavigation
		? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]'
		: 'bottom-[max(1rem,env(safe-area-inset-bottom))]'}"
	role="status"
	aria-live="polite"
>
	{#if hinweis.aktuell}
		{@const h = hinweis.aktuell}
		{#key h.id}
			<div
				class="pointer-events-auto mx-auto flex max-w-md items-center gap-2 rounded-xl bg-stone-900 py-1.5 pr-1.5 pl-4 text-sm text-white shadow-lg dark:bg-stone-100 dark:text-stone-900"
				role="group"
				aria-label="Hinweis"
				transition:fly={{ y: 16, duration: ruhig ? 0 : 160 }}
				onpointerenter={() => hinweis.halte()}
				onpointerleave={() => hinweis.weiter()}
				onfocusin={() => hinweis.halte()}
				onfocusout={() => hinweis.weiter()}
			>
				<p class="line-clamp-2 min-w-0 flex-1 py-1.5">{h.text}</p>
				{#if h.aktion}
					<button
						type="button"
						class="min-h-10 shrink-0 rounded-lg px-3 font-semibold text-rose-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-rose-300 dark:text-rose-700 dark:hover:bg-black/5 dark:focus-visible:outline-rose-700"
						onclick={() => ausfuehren(h)}
					>
						{h.aktion.label}
					</button>
				{/if}
				<button
					type="button"
					class="grid size-10 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-white/10 dark:text-stone-500 dark:hover:bg-black/5"
					aria-label="Hinweis schließen"
					onclick={() => hinweis.schliesse(h.id)}
				>
					✕
				</button>
			</div>
		{/key}
	{/if}
</div>
