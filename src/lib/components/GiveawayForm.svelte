<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		AUFGABEN,
		AUFGABEN_LABEL,
		REGION_LABEL,
		REGIONEN,
		type Aufgabe
	} from '#shared/regions.ts';
	import type { FormFehler, FormWerte } from '#lib/giveaway-form.ts';

	interface Props {
		werte: FormWerte;
		fehler: FormFehler;
		busy: boolean;
		submitLabel: string;
		onsubmit: () => void;
		/** Platz unter dem Link-Feld, z. B. für den Hinweis „schon eingetragen“. */
		nachLink?: Snippet;
		/** Weitere Knöpfe neben „Speichern“. */
		aktionen?: Snippet;
	}

	let {
		werte = $bindable(),
		fehler,
		busy,
		submitLabel,
		onsubmit,
		nachLink,
		aktionen
	}: Props = $props();

	function toggle<T>(liste: T[], wert: T): T[] {
		return liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert];
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		onsubmit();
	}
</script>

<form class="flex flex-col gap-5" onsubmit={submit} novalidate>
	<div>
		<label class="label" for="url">Link zum Post</label>
		<input
			id="url"
			class="input"
			type="url"
			inputmode="url"
			autocomplete="off"
			placeholder="https://www.instagram.com/p/…"
			aria-invalid={!!fehler.url}
			aria-describedby={fehler.url ? 'url-fehler' : undefined}
			bind:value={werte.url}
		/>
		{#if fehler.url}<p id="url-fehler" class="field-error">{fehler.url}</p>{/if}
		{@render nachLink?.()}
	</div>

	<div>
		<label class="label" for="gewinn">Was gibt es zu gewinnen?</label>
		<input
			id="gewinn"
			class="input"
			maxlength="300"
			placeholder="z. B. Adventskalender mit Pflegeprodukten"
			aria-invalid={!!fehler.gewinn}
			bind:value={werte.gewinn}
		/>
		{#if fehler.gewinn}<p class="field-error">{fehler.gewinn}</p>{/if}
	</div>

	<div>
		<label class="label" for="veranstalter">Veranstalter</label>
		<input
			id="veranstalter"
			class="input"
			maxlength="100"
			placeholder="z. B. @marke"
			bind:value={werte.veranstalter}
		/>
		{#if fehler.veranstalter}<p class="field-error">{fehler.veranstalter}</p>{/if}
	</div>

	<div>
		<label class="label" for="ende">Endet am (deutsche Zeit)</label>
		<input
			id="ende"
			class="input"
			type="datetime-local"
			aria-invalid={!!fehler.ende}
			bind:value={werte.ende}
		/>
		{#if fehler.ende}<p class="field-error">{fehler.ende}</p>{/if}
		<label class="mt-2 flex items-center gap-2 text-sm">
			<input
				type="checkbox"
				class="rounded border-stone-300 text-rose-700 focus:ring-rose-600"
				bind:checked={werte.endeUnsicher}
			/>
			Enddatum ist unsicher
		</label>
	</div>

	<fieldset>
		<legend class="label">Wer darf mitmachen?</legend>
		<div class="flex flex-wrap gap-2">
			{#each REGIONEN as region (region)}
				<button
					type="button"
					class="chip"
					aria-pressed={werte.regionen.includes(region)}
					onclick={() => (werte.regionen = toggle(werte.regionen, region))}
				>
					{REGION_LABEL[region]}
				</button>
			{/each}
		</div>
	</fieldset>

	<div>
		<label class="label" for="alter">Mindestalter</label>
		<input
			id="alter"
			class="input w-32"
			inputmode="numeric"
			pattern="[0-9]*"
			maxlength="2"
			placeholder="keins"
			aria-invalid={!!fehler.minAlter}
			bind:value={werte.minAlter}
		/>
		{#if fehler.minAlter}<p class="field-error">{fehler.minAlter}</p>{/if}
	</div>

	<fieldset>
		<legend class="label">Aufgaben</legend>
		<div class="flex flex-wrap gap-2">
			{#each AUFGABEN as aufgabe (aufgabe)}
				<button
					type="button"
					class="chip"
					aria-pressed={werte.aufgaben.includes(aufgabe)}
					onclick={() => (werte.aufgaben = toggle<Aufgabe>(werte.aufgaben, aufgabe))}
				>
					{AUFGABEN_LABEL[aufgabe]}
				</button>
			{/each}
		</div>
	</fieldset>

	<div>
		<label class="label" for="tb">Teilnahmebedingungen (Link)</label>
		<input
			id="tb"
			class="input"
			type="url"
			inputmode="url"
			placeholder="https://…"
			aria-invalid={!!fehler.teilnahmebedingungen}
			bind:value={werte.teilnahmebedingungen}
		/>
		{#if fehler.teilnahmebedingungen}
			<p class="field-error">{fehler.teilnahmebedingungen}</p>
		{/if}
	</div>

	<div>
		<label class="label" for="warnungen">Hinweise und Warnungen (eine pro Zeile)</label>
		<textarea
			id="warnungen"
			class="input"
			rows="2"
			placeholder="z. B. Kauf nötig"
			bind:value={werte.warnungen}></textarea>
		{#if fehler.warnungen}<p class="field-error">{fehler.warnungen}</p>{/if}
	</div>

	<div class="flex flex-col gap-2">
		<button class="btn-primary" type="submit" disabled={busy}>
			{busy ? 'Speichere …' : submitLabel}
		</button>
		{@render aktionen?.()}
	</div>
</form>
