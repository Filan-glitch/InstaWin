<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import { profile } from '#lib/profile.svelte.ts';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	auth.start();
	clock.start();

	// Seiten, die ohne Anmeldung erreichbar sind.
	const isPublic = $derived(page.route.id === '/login' || page.route.id === '/join/[code]');
	const showNav = $derived(!!auth.session && !isPublic && !!groups.current);

	$effect(() => {
		if (!auth.ready || auth.session || isPublic) return;
		const weiter = page.url.pathname + page.url.search;
		void goto(resolve(`/login?weiter=${encodeURIComponent(weiter)}`), { replaceState: true });
	});

	$effect(() => {
		const userId = auth.user?.id;
		if (userId) {
			void groups.load(userId);
			void profile.load(userId);
		} else {
			groups.reset();
			profile.reset();
		}
	});

	// Liste und Live-Abo folgen der gewählten Gruppe.
	$effect(() => {
		const userId = auth.user?.id;
		const groupId = groups.current?.id;
		if (userId && groupId) giveaways.start(groupId, userId);
		else giveaways.stop();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Gewinnspiel-Radar</title>
</svelte:head>

<div
	class="mx-auto min-h-dvh max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] {showNav
		? 'pb-28'
		: 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'}"
>
	{#if !auth.ready || (!auth.session && !isPublic)}
		<p class="py-24 text-center text-stone-500" role="status">Lädt …</p>
	{:else}
		{@render children()}
	{/if}
</div>

{#if showNav}
	<BottomNav />
{/if}
