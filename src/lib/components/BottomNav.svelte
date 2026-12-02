<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const routeId = $derived(page.route.id);
</script>

<nav
	class="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-stone-800 dark:bg-stone-950/95"
	aria-label="Hauptnavigation"
>
	<div class="mx-auto grid max-w-md grid-cols-4 text-xs font-medium">
		<a
			class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-stone-500 aria-[current=page]:text-rose-700 dark:aria-[current=page]:text-rose-400"
			href={resolve('/')}
			aria-current={routeId === '/' ? 'page' : undefined}
		>
			<svg
				class="size-6"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"
			>
				<path stroke-linecap="round" d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
			</svg>
			Liste
		</a>
		<a
			class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-stone-500 aria-[current=page]:text-rose-700 dark:aria-[current=page]:text-rose-400"
			href={resolve('/neu')}
			aria-current={routeId === '/neu' ? 'page' : undefined}
		>
			<svg
				class="size-6"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"
			>
				<circle cx="12" cy="12" r="9" />
				<path stroke-linecap="round" d="M12 8v8M8 12h8" />
			</svg>
			Eintragen
		</a>
		<a
			class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-stone-500 aria-[current=page]:text-rose-700 dark:aria-[current=page]:text-rose-400"
			href={resolve('/archiv')}
			aria-current={routeId === '/archiv' ? 'page' : undefined}
		>
			<svg
				class="size-6"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"
			>
				<path stroke-linejoin="round" d="M4 7h16v3H4zM5 10v9h14v-9M10 14h4" />
			</svg>
			Archiv
		</a>
		<a
			class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-stone-500 aria-[current=page]:text-rose-700 dark:aria-[current=page]:text-rose-400"
			href={resolve('/einstellungen')}
			aria-current={routeId === '/einstellungen' ? 'page' : undefined}
		>
			<svg
				class="size-6"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				aria-hidden="true"
			>
				<circle cx="12" cy="8" r="4" />
				<path stroke-linecap="round" d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
			</svg>
			Profil
		</a>
	</div>
</nav>
