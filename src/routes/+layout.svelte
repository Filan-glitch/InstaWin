<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page, updated } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { giveaways } from '#lib/giveaways.svelte.ts';
	import { groups } from '#lib/groups.svelte.ts';
	import { installation } from '#lib/installation.svelte.ts';
	import { formatStand } from '#lib/offline.ts';
	import { profile } from '#lib/profile.svelte.ts';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import Hinweisleiste from '#lib/components/Hinweisleiste.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	auth.start();
	clock.start();
	installation.start();

	let online = $state(navigator.onLine);

	function wiederOnline() {
		online = true;
		void auth.wiederOnline();
		if (!userId) return;
		void groups.load(userId);
		void profile.load(userId);
		void giveaways.refresh();
	}

	// Neue Version veröffentlicht: beim nächsten Seitenwechsel die Seite ganz neu laden,
	// damit sich alte und neue App-Dateien nicht mischen. Wichtig für die installierte App,
	// die oft tagelang offen bleibt.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});

	// Seiten, die ohne Anmeldung erreichbar sind. Impressum und Datenschutzerklärung müssen
	// von jeder Seite aus erreichbar sein, auch vor dem Anmelden.
	const isLogin = $derived(page.route.id === '/login' || page.route.id === '/join/[code]');
	const isRechtliches = $derived(
		page.route.id === '/impressum' || page.route.id === '/datenschutz'
	);
	const isPublic = $derived(isLogin || isRechtliches);
	const showNav = $derived(!!auth.session && !isLogin && !!groups.current);

	$effect(() => {
		if (!auth.ready || auth.session || isPublic) return;
		const weiter = page.url.pathname + page.url.search;
		void goto(resolve(`/login?weiter=${encodeURIComponent(weiter)}`), { replaceState: true });
	});

	// Nur die ID zählt: Ein erneuertes Token liefert ein neues user-Objekt, aber keinen neuen Nutzer.
	const userId = $derived(auth.user?.id ?? null);
	const groupId = $derived(groups.current?.id ?? null);

	// Die Stores lesen beim Laden ihren eigenen Zustand (z. B. den Offline-Stand). `untrack`
	// verhindert, dass dieser Effekt davon abhängt und sich nach jedem Laden neu startet.
	$effect(() => {
		const id = userId;
		untrack(() => {
			if (id) {
				void groups.load(id);
				void profile.load(id);
			} else {
				groups.reset();
				profile.reset();
			}
		});
	});

	// Liste und Live-Abo folgen der gewählten Gruppe.
	$effect(() => {
		const id = userId;
		const gruppe = groupId;
		untrack(() => {
			if (id && gruppe) giveaways.start(gruppe, id);
			else giveaways.stop();
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Gewinnspiel-Radar</title>
</svelte:head>

<svelte:window ononline={wiederOnline} onoffline={() => (online = false)} />

<div
	class="mx-auto min-h-dvh max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] {showNav
		? 'pb-28'
		: 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'}"
>
	{#if !auth.ready || (!auth.session && !isPublic)}
		<p class="py-24 text-center text-stone-500" role="status">Lädt …</p>
	{:else}
		{#if !online || giveaways.netzfehler}
			<div class="alert-warn mb-4 flex items-start justify-between gap-3" role="status">
				<p>
					{online ? 'Keine Verbindung.' : 'Offline.'} Du siehst den zuletzt geladenen Stand{giveaways.stand
						? ` (${formatStand(giveaways.stand)})`
						: ''}. Ändern und Eintragen geht erst wieder mit Internet.
				</p>
				{#if online}
					<button
						type="button"
						class="shrink-0 font-medium underline underline-offset-4"
						onclick={() => giveaways.refresh()}
					>
						Erneut versuchen
					</button>
				{/if}
			</div>
		{/if}
		{@render children()}
	{/if}

	<footer class="mt-10 flex justify-center gap-6 text-xs text-stone-500 dark:text-stone-400">
		<a
			class="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
			href={resolve('/impressum')}
			aria-current={page.route.id === '/impressum' ? 'page' : undefined}
		>
			Impressum
		</a>
		<a
			class="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
			href={resolve('/datenschutz')}
			aria-current={page.route.id === '/datenschutz' ? 'page' : undefined}
		>
			Datenschutz
		</a>
	</footer>
</div>

{#if showNav}
	<BottomNav />
{/if}

<Hinweisleiste ueberNavigation={showNav} />
