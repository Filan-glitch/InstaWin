<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	auth.start();

	// Seiten, die ohne Anmeldung erreichbar sind.
	const isPublic = $derived(page.route.id === '/login' || page.route.id === '/join/[code]');

	$effect(() => {
		if (!auth.ready || auth.session || isPublic) return;
		const weiter = page.url.pathname + page.url.search;
		void goto(resolve(`/login?weiter=${encodeURIComponent(weiter)}`), { replaceState: true });
	});

	$effect(() => {
		const userId = auth.user?.id;
		if (userId) void groups.load(userId);
		else groups.reset();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Gewinnspiel-Radar</title>
</svelte:head>

<div
	class="mx-auto min-h-dvh max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
>
	{#if !auth.ready || (!auth.session && !isPublic)}
		<p class="py-24 text-center text-stone-500" role="status">Lädt …</p>
	{:else}
		{@render children()}
	{/if}
</div>
