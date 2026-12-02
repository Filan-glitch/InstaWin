<script lang="ts">
	import { resolve } from '$app/paths';
	import { errorMessage } from '#lib/errors.ts';
	import { groups } from '#lib/groups.svelte.ts';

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
	<main class="flex flex-col gap-6 pt-2">
		<header class="flex items-center justify-between gap-4">
			<div>
				<p class="text-sm text-stone-500">Gruppe</p>
				<h1 class="text-2xl font-semibold">{groups.current.name}</h1>
			</div>
			<a class="btn-secondary" href={resolve('/einstellungen')}>Einstellungen</a>
		</header>

		<section class="card text-center">
			<h2 class="font-semibold">Noch keine Liste</h2>
			<p class="mt-2 text-sm text-stone-600 dark:text-stone-400">
				Hier erscheinen bald alle Gewinnspiele deiner Gruppe, sortiert nach „endet bald“. Lade bis
				dahin schon deine Freunde ein.
			</p>
			<a class="btn-link mt-2" href={resolve('/einstellungen')}>Einladungslink anzeigen</a>
		</section>
	</main>
{/if}
