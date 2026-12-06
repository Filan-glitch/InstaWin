<script lang="ts">
	import { resolve } from '$app/paths';
	import { clock } from '#lib/clock.svelte.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import { installation } from '#lib/installation.svelte.ts';
	import { STANDARD_FILTER, sichtbareListe, zaehleNachStatus, type ListFilter } from '#lib/list.ts';
	import { profile } from '#lib/profile.svelte.ts';
	import FilterBar from '#lib/components/FilterBar.svelte';
	import GiveawayCard from '#lib/components/GiveawayCard.svelte';
	import InstallHinweis from '#lib/components/InstallHinweis.svelte';

	const FILTER_KEY = 'radar.filter';

	function gespeicherterFilter(): ListFilter {
		try {
			const raw = localStorage.getItem(FILTER_KEY);
			if (raw) return { ...STANDARD_FILTER, ...(JSON.parse(raw) as Partial<ListFilter>) };
		} catch {
			// Kein Speicher verfügbar: Standardfilter.
		}
		return STANDARD_FILTER;
	}

	let filter = $state(gespeicherterFilter());

	$effect(() => {
		try {
			localStorage.setItem(FILTER_KEY, JSON.stringify(filter));
		} catch {
			// Privater Modus o. Ä.: Filter gilt bis zum Neuladen.
		}
	});

	const hatProfil = $derived(
		!!profile.profil && (!!profile.profil.land || !!profile.profil.geburtsjahr)
	);
	const liste = $derived(
		sichtbareListe(giveaways.items, filter, giveaways.statusVon, profile.profil, clock.now)
	);
	const zahlen = $derived(
		zaehleNachStatus(
			giveaways.items,
			filter.passtZuMir,
			giveaways.statusVon,
			profile.profil,
			clock.now
		)
	);

	let groupName = $state('');
	let inviteCode = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);

	async function run(action: () => Promise<unknown>) {
		busy = true;
		error = null;
		try {
			await action();
		} catch (err) {
			error = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	function createGroup(event: SubmitEvent) {
		event.preventDefault();
		void run(() => groups.create(groupName));
	}

	function joinGroup(event: SubmitEvent) {
		event.preventDefault();
		void run(() => groups.join(inviteCode));
	}
</script>

<svelte:head>
	<title>Gewinnspiel-Radar</title>
</svelte:head>

{#if !groups.loaded}
	<p class="py-24 text-center text-stone-500" role="status">Lädt …</p>
{:else if groups.error}
	<p class="alert-error mt-8" role="alert">{errorMessage(groups.error)}</p>
{:else if !groups.current}
	<main class="flex flex-col gap-6 pt-6">
		<header>
			<h1 class="text-2xl font-semibold">Willkommen!</h1>
			<p class="mt-2 text-stone-600 dark:text-stone-400">
				Gründe eine Gruppe für deinen Freundeskreis oder tritt einer bestehenden bei.
			</p>
		</header>

		<form class="card flex flex-col gap-4" onsubmit={joinGroup}>
			<h2 class="font-semibold">Einladungscode eingeben</h2>
			<div>
				<label class="label" for="invite">Code</label>
				<input
					id="invite"
					class="input uppercase"
					autocapitalize="characters"
					autocomplete="off"
					placeholder="z. B. ADVENT2026"
					required
					bind:value={inviteCode}
				/>
			</div>
			<button class="btn-primary" type="submit" disabled={busy}>Beitreten</button>
		</form>

		<form class="card flex flex-col gap-4" onsubmit={createGroup}>
			<h2 class="font-semibold">Neue Gruppe gründen</h2>
			<div>
				<label class="label" for="name">Name der Gruppe</label>
				<input
					id="name"
					class="input"
					maxlength="60"
					placeholder="z. B. Adventsrunde"
					required
					bind:value={groupName}
				/>
			</div>
			<button class="btn-secondary" type="submit" disabled={busy}>Gruppe gründen</button>
		</form>

		{#if error}
			<p class="alert-error" role="alert">{error}</p>
		{/if}
	</main>
{:else}
	<main class="flex flex-col gap-4 pt-2">
		<header class="flex items-end justify-between gap-4">
			<div class="min-w-0">
				<p class="truncate text-sm text-stone-500">
					{groups.current.name}
					{#if giveaways.live}
						<span
							class="ml-1 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
						>
							<span class="size-1.5 rounded-full bg-current"></span>live
						</span>
					{/if}
				</p>
				<h1 class="text-2xl font-semibold">Gewinnspiele</h1>
			</div>
			<a class="btn-primary shrink-0" href={resolve('/neu')}>＋ Eintragen</a>
		</header>

		{#if installation.sinnvoll && !installation.ausgeblendet}
			<InstallHinweis schliessbar />
		{/if}

		{#if !giveaways.loaded}
			<div
				class="flex animate-pulse flex-col gap-3 motion-reduce:animate-none"
				role="status"
				aria-label="Gewinnspiele werden geladen"
			>
				{#each [0, 1, 2] as i (i)}
					<div class="card flex flex-col gap-3" aria-hidden="true">
						<div class="h-5 w-3/4 rounded-md bg-stone-200 dark:bg-stone-800"></div>
						<div class="flex gap-2">
							<div class="h-5 w-16 rounded-full bg-stone-200 dark:bg-stone-800"></div>
							<div class="h-5 w-24 rounded-full bg-stone-200 dark:bg-stone-800"></div>
						</div>
						<div class="h-11 rounded-xl bg-stone-100 dark:bg-stone-800/60"></div>
					</div>
				{/each}
			</div>
		{:else if giveaways.error}
			<p class="alert-error" role="alert">{errorMessage(giveaways.error)}</p>
		{:else if zahlen.alle === 0 && !filter.passtZuMir}
			<section class="card text-center">
				<h2 class="font-semibold">Noch keine Gewinnspiele</h2>
				<p class="mt-2 text-sm text-stone-600 dark:text-stone-400">
					Teile ein Gewinnspiel von Instagram oder trag es von Hand ein. Alle in „{groups.current
						.name}“ sehen es sofort.
				</p>
				<a class="btn-primary mt-4" href={resolve('/neu')}>Erstes Gewinnspiel eintragen</a>
				<a class="btn-link mt-2" href={resolve('/einstellungen')}>Freunde einladen</a>
			</section>
		{:else}
			<FilterBar bind:filter {zahlen} {hatProfil} />
			{#if liste.length === 0}
				<p class="alert-info">
					{filter.status === 'offen'
						? 'Nichts mehr offen. Gut gemacht!'
						: 'In diesem Filter ist gerade nichts.'}
				</p>
			{:else}
				<ul class="flex flex-col gap-3">
					{#each liste as giveaway (giveaway.id)}
						<li><GiveawayCard {giveaway} /></li>
					{/each}
				</ul>
			{/if}
		{/if}
	</main>
{/if}
