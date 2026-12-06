<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import {
		AUFGABEN,
		AUFGABEN_LABEL,
		REGION_LABEL,
		REGIONEN,
		type Aufgabe
	} from '#shared/regions.ts';
	import type { FormFehler, FormWerte, Markierung } from '#lib/giveaway-form.ts';

	interface Props {
		werte: FormWerte;
		fehler: FormFehler;
		busy: boolean;
		submitLabel: string;
		onsubmit: () => void;
		/** Felder, die die KI unsicher oder gar nicht ausgefüllt hat. Bearbeiten nimmt die Markierung weg. */
		markiert?: Markierung;
		/** Platz neben dem Link-Feld, z. B. für „Einfügen“. */
		nebenLink?: Snippet;
		/** Platz unter dem Link-Feld, z. B. für den Hinweis „schon eingetragen“. */
		nachLink?: Snippet;
		/** Platz unter dem Feld für die Teilnahmebedingungen, z. B. für „Mit KI ausfüllen“. */
		nachTb?: Snippet;
		/** Weitere Knöpfe neben „Speichern“. */
		aktionen?: Snippet;
	}

	let {
		werte = $bindable(),
		fehler,
		busy,
		submitLabel,
		onsubmit,
		markiert = $bindable({}),
		nebenLink,
		nachLink,
		nachTb,
		aktionen
	}: Props = $props();

	function toggle<T>(liste: T[], wert: T): T[] {
		return liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert];
	}

	function geprueft(feld: keyof FormWerte) {
		if (markiert[feld]) markiert = { ...markiert, [feld]: false };
	}

	/** Namen der Felder für den Hinweis am Speichern-Knopf. */
	const FELD_NAME: Record<keyof FormWerte, string> = {
		url: 'Link zum Post',
		gewinn: 'Was gibt es zu gewinnen?',
		veranstalter: 'Veranstalter',
		ende: 'Endet am',
		endeUnsicher: 'Enddatum ist unsicher',
		regionen: 'Wer darf mitmachen?',
		minAlter: 'Mindestalter',
		aufgaben: 'Aufgaben',
		teilnahmebedingungen: 'Teilnahmebedingungen',
		warnungen: 'Hinweise und Warnungen'
	};

	const fehlerFelder = $derived(
		(Object.keys(FELD_NAME) as Array<keyof FormWerte>).filter((feld) => fehler[feld])
	);

	let formular: HTMLFormElement | undefined = $state();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		onsubmit();
		// Fehler stehen oft weit oben, der Knopf ist unten: zum ersten fehlerhaften Feld springen.
		await tick();
		const erstes = formular?.querySelector<HTMLElement>('[aria-invalid="true"]');
		if (erstes) {
			erstes.focus({ preventScroll: true });
			erstes.scrollIntoView({ block: 'center', behavior: 'smooth' });
		}
	}
</script>

{#snippet pruefen(feld: keyof FormWerte)}
	{#if markiert[feld]}<span class="pruefen-hinweis">bitte prüfen</span>{/if}
{/snippet}

{#snippet pflicht()}<span class="pflicht" aria-hidden="true">*</span>{/snippet}

<form class="flex flex-col gap-5" onsubmit={submit} novalidate bind:this={formular}>
	<p class="-mb-2 text-xs text-stone-500 dark:text-stone-400">
		{@render pflicht()} Pflichtfeld, alles andere kannst du leer lassen.
	</p>

	<div>
		<label class="label" for="url">Link zum Post {@render pflicht()}</label>
		<div class="flex gap-2">
			<input
				id="url"
				class="input min-w-0 flex-1"
				type="url"
				inputmode="url"
				autocomplete="off"
				placeholder="https://www.instagram.com/p/…"
				aria-required="true"
				aria-invalid={!!fehler.url}
				aria-describedby={fehler.url ? 'url-fehler' : undefined}
				bind:value={werte.url}
			/>
			{@render nebenLink?.()}
		</div>
		{#if fehler.url}<p id="url-fehler" class="field-error">{fehler.url}</p>{/if}
		{@render nachLink?.()}
	</div>

	<div
		class:pruefen={markiert.teilnahmebedingungen}
		oninput={() => geprueft('teilnahmebedingungen')}
	>
		<label class="label" for="tb">
			Teilnahmebedingungen (Link) {@render pruefen('teilnahmebedingungen')}
		</label>
		<input
			id="tb"
			class="input"
			type="url"
			inputmode="url"
			placeholder="z. B. www.marke.de/teilnahmebedingungen"
			autocomplete="off"
			aria-invalid={!!fehler.teilnahmebedingungen}
			aria-describedby={fehler.teilnahmebedingungen ? 'tb-fehler' : undefined}
			bind:value={werte.teilnahmebedingungen}
		/>
		{#if fehler.teilnahmebedingungen}
			<p id="tb-fehler" class="field-error">{fehler.teilnahmebedingungen}</p>
		{/if}
	</div>

	{@render nachTb?.()}

	<div class:pruefen={markiert.gewinn} oninput={() => geprueft('gewinn')}>
		<label class="label" for="gewinn">
			Was gibt es zu gewinnen? {@render pflicht()}
			{@render pruefen('gewinn')}
		</label>
		<input
			id="gewinn"
			class="input"
			maxlength="300"
			placeholder="z. B. Adventskalender mit Pflegeprodukten"
			aria-required="true"
			aria-invalid={!!fehler.gewinn}
			aria-describedby={fehler.gewinn ? 'gewinn-fehler' : undefined}
			bind:value={werte.gewinn}
		/>
		{#if fehler.gewinn}<p id="gewinn-fehler" class="field-error">{fehler.gewinn}</p>{/if}
	</div>

	<div class:pruefen={markiert.veranstalter} oninput={() => geprueft('veranstalter')}>
		<label class="label" for="veranstalter">Veranstalter {@render pruefen('veranstalter')}</label>
		<input
			id="veranstalter"
			class="input"
			maxlength="100"
			placeholder="z. B. @marke"
			aria-invalid={!!fehler.veranstalter}
			bind:value={werte.veranstalter}
		/>
		{#if fehler.veranstalter}<p class="field-error">{fehler.veranstalter}</p>{/if}
	</div>

	<div class:pruefen={markiert.ende} oninput={() => geprueft('ende')}>
		<label class="label" for="ende">Endet am (deutsche Zeit) {@render pruefen('ende')}</label>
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

	<fieldset class:pruefen={markiert.regionen}>
		<legend class="label">Wer darf mitmachen? {@render pruefen('regionen')}</legend>
		<div class="flex flex-wrap gap-2">
			{#each REGIONEN as region (region)}
				<button
					type="button"
					class="chip"
					aria-pressed={werte.regionen.includes(region)}
					onclick={() => {
						werte.regionen = toggle(werte.regionen, region);
						geprueft('regionen');
					}}
				>
					{REGION_LABEL[region]}
				</button>
			{/each}
		</div>
	</fieldset>

	<div class:pruefen={markiert.minAlter} oninput={() => geprueft('minAlter')}>
		<label class="label" for="alter">Mindestalter {@render pruefen('minAlter')}</label>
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

	<fieldset class:pruefen={markiert.aufgaben}>
		<legend class="label">Aufgaben {@render pruefen('aufgaben')}</legend>
		<div class="flex flex-wrap gap-2">
			{#each AUFGABEN as aufgabe (aufgabe)}
				<button
					type="button"
					class="chip"
					aria-pressed={werte.aufgaben.includes(aufgabe)}
					onclick={() => {
						werte.aufgaben = toggle<Aufgabe>(werte.aufgaben, aufgabe);
						geprueft('aufgaben');
					}}
				>
					{AUFGABEN_LABEL[aufgabe]}
				</button>
			{/each}
		</div>
	</fieldset>

	<div>
		<label class="label" for="warnungen">Hinweise und Warnungen (eine pro Zeile)</label>
		<textarea
			id="warnungen"
			class="input"
			rows="2"
			placeholder="z. B. Kauf nötig"
			aria-invalid={!!fehler.warnungen}
			bind:value={werte.warnungen}></textarea>
		{#if fehler.warnungen}<p class="field-error">{fehler.warnungen}</p>{/if}
	</div>

	<div class="flex flex-col gap-2">
		{#if fehlerFelder.length > 0}
			<p class="alert-error" role="alert">
				Noch nicht gespeichert. Bitte prüfe {fehlerFelder
					.map((f) => `„${FELD_NAME[f]}“`)
					.join(', ')}
			</p>
		{/if}
		<button class="btn-primary" type="submit" disabled={busy}>
			{busy ? 'Speichere …' : submitLabel}
		</button>
		{@render aktionen?.()}
	</div>
</form>
