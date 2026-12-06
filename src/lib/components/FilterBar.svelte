<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ListFilter, StatusFilter } from '#lib/list.ts';

	interface Props {
		filter: ListFilter;
		zahlen: Record<StatusFilter, number>;
		hatProfil: boolean;
	}

	let { filter = $bindable(), zahlen, hatProfil }: Props = $props();

	const OPTIONEN: Array<{ wert: StatusFilter; label: string }> = [
		{ wert: 'offen', label: 'Offen' },
		{ wert: 'teilgenommen', label: 'Mitgemacht' },
		{ wert: 'ignoriert', label: 'Ignoriert' },
		{ wert: 'alle', label: 'Alle' }
	];
</script>

<div class="flex flex-col gap-2">
	<div
		class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
		role="group"
		aria-label="Nach Status filtern"
	>
		{#each OPTIONEN as option (option.wert)}
			<button
				type="button"
				class="chip min-h-10 shrink-0"
				aria-pressed={filter.status === option.wert}
				onclick={() => (filter = { ...filter, status: option.wert })}
			>
				{option.label}
				<span class="tabular-nums opacity-70">{zahlen[option.wert]}</span>
			</button>
		{/each}
	</div>
	<label class="flex min-h-9 items-center gap-2 text-sm">
		<input
			type="checkbox"
			class="rounded border-stone-300 text-rose-700 focus:ring-rose-600"
			checked={filter.passtZuMir}
			onchange={(e) => (filter = { ...filter, passtZuMir: e.currentTarget.checked })}
		/>
		Nur, wo ich mitmachen darf
		{#if filter.passtZuMir && !hatProfil}
			<a class="text-rose-700 underline dark:text-rose-400" href={resolve('/einstellungen')}>
				Land und Alter angeben
			</a>
		{/if}
	</label>
</div>
