<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	let error = $state<string | null>(null);
	let attempted = $state(false);

	const loginHref = $derived(
		resolve(`/login?weiter=${encodeURIComponent(resolve('/join/[code]', { code: params.code }))}`)
	);

	// Angemeldet: sofort beitreten und zur Liste.
	$effect(() => {
		if (!auth.user || attempted) return;
		attempted = true;
		groups
			.join(params.code)
			.then(() => goto(resolve('/'), { replaceState: true }))
			.catch((err: unknown) => {
				error = errorMessage(err);
			});
	});
</script>

<svelte:head>
	<title>Einladung · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex min-h-[80dvh] flex-col justify-center gap-6">
	<section class="card flex flex-col gap-4 text-center">
		<h1 class="text-xl font-semibold">Du wurdest eingeladen</h1>

		{#if !auth.user}
			<p class="text-stone-600 dark:text-stone-400">
				Melde dich an, um der Gruppe beizutreten. Danach siehst du alle Gewinnspiele, die deine
				Freunde eintragen.
			</p>
			<a class="btn-primary" href={loginHref}>Anmelden und beitreten</a>
		{:else if error}
			<p class="alert-error" role="alert">{error}</p>
			<a class="btn-secondary" href={resolve('/')}>Zur Startseite</a>
		{:else}
			<p class="text-stone-600 dark:text-stone-400" role="status">Trete der Gruppe bei …</p>
		{/if}
	</section>
</main>
