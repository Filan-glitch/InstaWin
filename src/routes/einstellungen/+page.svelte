<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { PROFIL_LAENDER } from '#shared/regions.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { groups, inviteLink } from '#lib/groups.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	interface Member {
		user_id: string;
		role: 'owner' | 'member';
		name: string;
	}

	let displayName = $state('');
	let land = $state('');
	let geburtsjahr = $state<number | null>(null);
	let profileState = $state<'loading' | 'ready' | 'saving' | 'saved'>('loading');
	let members = $state<Member[]>([]);
	let error = $state<string | null>(null);
	let copied = $state(false);

	const currentYear = new Date().getFullYear();
	const link = $derived(groups.current ? inviteLink(groups.current) : '');

	$effect(() => {
		const userId = auth.user?.id;
		if (!userId) return;
		void supabase
			.from('profiles')
			.select('display_name, land, geburtsjahr')
			.eq('user_id', userId)
			.single()
			.then(({ data, error: err }) => {
				if (err) {
					error = errorMessage(err);
					return;
				}
				displayName = data.display_name;
				land = data.land ?? '';
				geburtsjahr = data.geburtsjahr;
				profileState = 'ready';
			});
	});

	$effect(() => {
		const groupId = groups.current?.id;
		if (!groupId) return;
		void supabase
			.from('members')
			.select('user_id, role, profile:profiles(display_name)')
			.eq('group_id', groupId)
			.order('joined_at')
			.then(({ data }) => {
				members = (data ?? []).map((m) => ({
					user_id: m.user_id,
					role: m.role,
					name: m.profile?.display_name || 'Ohne Namen'
				}));
			});
	});

	async function saveProfile(event: SubmitEvent) {
		event.preventDefault();
		if (!auth.user) return;
		profileState = 'saving';
		error = null;
		const { error: err } = await supabase
			.from('profiles')
			.update({
				display_name: displayName.trim(),
				land: land || null,
				geburtsjahr: geburtsjahr || null
			})
			.eq('user_id', auth.user.id);
		if (err) {
			error = errorMessage(err);
			profileState = 'ready';
			return;
		}
		profileState = 'saved';
	}

	async function shareInvite() {
		if (!groups.current) return;
		const text = `Komm in unsere Gruppe „${groups.current.name}“ beim Gewinnspiel-Radar:`;
		if (navigator.share) {
			try {
				await navigator.share({ title: 'Gewinnspiel-Radar', text, url: link });
				return;
			} catch {
				// Abgebrochen oder nicht erlaubt: auf Kopieren ausweichen.
			}
		}
		await navigator.clipboard.writeText(link);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	async function leaveGroup() {
		const group = groups.current;
		if (!group || !confirm(`Gruppe „${group.name}“ wirklich verlassen?`)) return;
		try {
			await groups.leave(group.id);
			await goto(resolve('/'));
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function signOut() {
		await auth.signOut();
		await goto(resolve('/login'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>Einstellungen · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex flex-col gap-6 pt-2">
	<header class="flex items-center gap-2">
		<a class="btn-link" href={resolve('/')}>← Zurück</a>
		<h1 class="text-2xl font-semibold">Einstellungen</h1>
	</header>

	{#if error}
		<p class="alert-error" role="alert">{error}</p>
	{/if}

	<form class="card flex flex-col gap-4" onsubmit={saveProfile}>
		<div>
			<h2 class="font-semibold">Dein Profil</h2>
			<p class="mt-1 text-sm text-stone-500">
				Land und Geburtsjahr steuern den Filter „für mich teilnahmeberechtigt“.
			</p>
		</div>
		<div>
			<label class="label" for="name">Anzeigename</label>
			<input id="name" class="input" maxlength="40" bind:value={displayName} />
		</div>
		<div>
			<label class="label" for="land">Land</label>
			<select id="land" class="input" bind:value={land}>
				<option value="">Keine Angabe</option>
				{#each PROFIL_LAENDER as option (option.code)}
					<option value={option.code}>{option.name}</option>
				{/each}
			</select>
		</div>
		<div>
			<label class="label" for="jahr">Geburtsjahr</label>
			<input
				id="jahr"
				class="input"
				type="number"
				inputmode="numeric"
				min="1900"
				max={currentYear}
				placeholder="z. B. 1995"
				bind:value={geburtsjahr}
			/>
		</div>
		<button
			class="btn-primary"
			type="submit"
			disabled={profileState === 'loading' || profileState === 'saving'}
		>
			{profileState === 'saving'
				? 'Speichere …'
				: profileState === 'saved'
					? 'Gespeichert'
					: 'Speichern'}
		</button>
	</form>

	{#if groups.current}
		<section class="card flex flex-col gap-4">
			<div>
				<h2 class="font-semibold">Gruppe „{groups.current.name}“</h2>
				<p class="mt-1 text-sm text-stone-500">
					Code <span class="font-mono font-semibold tracking-wider">
						{groups.current.invite_code}
					</span>
				</p>
			</div>

			{#if groups.list.length > 1}
				<div>
					<label class="label" for="gruppe">Aktive Gruppe</label>
					<select
						id="gruppe"
						class="input"
						value={groups.current.id}
						onchange={(e) => groups.select(e.currentTarget.value)}
					>
						{#each groups.list as group (group.id)}
							<option value={group.id}>{group.name}</option>
						{/each}
					</select>
				</div>
			{/if}

			<button class="btn-primary" type="button" onclick={shareInvite}>
				{copied ? 'Link kopiert' : 'Einladungslink teilen'}
			</button>

			<div>
				<h3 class="text-sm font-medium text-stone-700 dark:text-stone-300">
					Mitglieder ({members.length})
				</h3>
				<ul class="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
					{#each members as member (member.user_id)}
						<li class="flex justify-between py-2 text-sm">
							<span>{member.name}{member.user_id === auth.user?.id ? ' (du)' : ''}</span>
							{#if member.role === 'owner'}<span class="text-stone-500">Gründer:in</span>{/if}
						</li>
					{/each}
				</ul>
			</div>

			<button class="btn-link justify-start text-red-700" type="button" onclick={leaveGroup}>
				Gruppe verlassen
			</button>
		</section>
	{/if}

	<section class="card flex items-center justify-between gap-4">
		<p class="truncate text-sm text-stone-600 dark:text-stone-400">{auth.user?.email}</p>
		<button class="btn-secondary" type="button" onclick={signOut}>Abmelden</button>
	</section>
</main>
