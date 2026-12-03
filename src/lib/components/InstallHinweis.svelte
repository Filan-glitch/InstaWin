<script lang="ts">
	import { installation } from '#lib/installation.svelte.ts';

	interface Props {
		/** Auf der Liste lässt sich der Hinweis wegklicken, in den Einstellungen nicht. */
		schliessbar?: boolean;
	}

	let { schliessbar = false }: Props = $props();

	const geraet = $derived(installation.geraet);
	let fehler = $state<string | null>(null);

	async function installieren() {
		fehler = null;
		try {
			await installation.installieren();
		} catch {
			fehler = 'Das Installieren hat nicht geklappt. Versuch es über das Browser-Menü.';
		}
	}
</script>

<section class="card flex flex-col gap-3" aria-labelledby="install-titel">
	<div class="flex items-start justify-between gap-3">
		<h2 id="install-titel" class="font-semibold">Als App installieren</h2>
		{#if schliessbar}
			<button
				type="button"
				class="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
				aria-label="Hinweis ausblenden"
				onclick={() => installation.ausblenden()}
			>
				✕
			</button>
		{/if}
	</div>

	{#if geraet.inAppBrowser}
		<p class="text-sm text-stone-600 dark:text-stone-400">
			Du bist im Browser von Instagram, dort lässt sich nichts installieren. Öffne die Seite über
			das Menü (⋯) mit „Im Browser öffnen“ in {geraet.plattform === 'ios' ? 'Safari' : 'Chrome'}.
		</p>
	{:else if geraet.plattform === 'ios'}
		<ol class="flex list-decimal flex-col gap-1 pl-5 text-sm text-stone-600 dark:text-stone-400">
			<li>
				In Safari unten auf <span class="font-medium">Teilen</span> tippen (Quadrat mit Pfeil).
			</li>
			<li>„<span class="font-medium">Zum Home-Bildschirm</span>“ wählen und „Hinzufügen“.</li>
			<li>Den Radar vom Home-Bildschirm öffnen und dort einmal neu anmelden.</li>
		</ol>
		<p class="text-xs text-stone-500">
			Die App hat einen eigenen Speicher, deshalb die neue Anmeldung. Danach bleibst du angemeldet.
		</p>
	{:else}
		<p class="text-sm text-stone-600 dark:text-stone-400">
			{#if geraet.plattform === 'android'}
				Über Chrome installiert, erscheint der Radar in Instagram unter „Teilen“, und du kannst
				Posts und Screenshots direkt hierher schicken. Andere Browser (z. B. Vanadium, Firefox)
				legen nur eine Verknüpfung an, die im Teilen-Menü fehlt.
			{:else}
				Dann startet der Radar wie eine eigene App.
			{/if}
			Die Liste geht auch ohne Internet.
		</p>
		{#if installation.kannDirekt}
			<button class="btn-primary" type="button" onclick={installieren}>Installieren</button>
		{:else}
			<p class="text-sm text-stone-600 dark:text-stone-400">
				Im Browser-Menü (⋮) auf „<span class="font-medium">App installieren</span>“ oder „Zum
				Startbildschirm hinzufügen“ tippen.
			</p>
		{/if}
	{/if}

	{#if fehler}
		<p class="alert-error" role="alert">{fehler}</p>
	{/if}
</section>
