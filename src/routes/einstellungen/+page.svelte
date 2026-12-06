<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { PROFIL_LAENDER } from '#shared/regions.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { groups, inviteLink } from '#lib/groups.svelte.ts';
	import { installation } from '#lib/installation.svelte.ts';
	import { profile } from '#lib/profile.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import InstallHinweis from '#lib/components/InstallHinweis.svelte';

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

	// Formular einmalig mit dem geladenen Profil füllen; danach gehören die Felder der Eingabe.
	$effect(() => {
		const p = profile.profil;
		if (!p || profileState !== 'loading') return;
		displayName = p.display_name;
		land = p.land ?? '';
		geburtsjahr = p.geburtsjahr;
		profileState = 'ready';
	});

	$effect(() => {
		if (profile.error) error = errorMessage(profile.error);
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
		try {
			await profile.save({
				display_name: displayName.trim(),
				land: land || null,
				geburtsjahr: geburtsjahr || null
			});
			profileState = 'saved';
		} catch (err) {
			error = errorMessage(err);
			profileState = 'ready';
		}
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

	let loescht = $state(false);

	async function kontoLoeschen() {
		if (
			!confirm(
				'Konto wirklich endgültig löschen? Profil, Mitgliedschaften und dein Status bei allen Gewinnspielen sind dann weg. Das lässt sich nicht rückgängig machen.'
			)
		) {
			return;
		}
		loescht = true;
		error = null;
		const { error: err } = await supabase.rpc('delete_account');
		if (err) {
			error = errorMessage(err);
			loescht = false;
			return;
		}
		await auth.signOut(true);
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
				Land und Geburtsjahr steuern den Filter „Nur, wo ich mitmachen darf“.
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

	<section class="card flex flex-col gap-4" aria-labelledby="teilen-titel">
		<h2 id="teilen-titel" class="font-semibold">So kommen Gewinnspiele in den Radar</h2>
		{#if installation.geraet.plattform !== 'ios'}
			<div>
				<h3 class="text-sm font-medium text-stone-700 dark:text-stone-300">Android</h3>
				<ul
					class="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm text-stone-600 dark:text-stone-400"
				>
					<li>
						In Instagram beim Post auf „Teilen“ tippen und im Teilen-Menü „Radar“ wählen (eventuell
						erst „Mehr“ oder „Teilen über …“). Der Link ist dann schon eingetragen.
					</li>
					<li>
						Für die KI: Screenshots vom Post und von der Beschreibung machen, in der Galerie
						auswählen und über „Teilen“ an „Radar“ schicken.
					</li>
				</ul>
				<p class="mt-1 text-xs text-stone-500">
					Das geht, wenn der Radar über Chrome installiert ist (mit Google-Play-Diensten). Andere
					Browser wie Vanadium oder Firefox legen nur eine Verknüpfung an, die im Teilen-Menü nicht
					erscheint. Dann geht es wie beim iPhone: Screenshots beim „＋“ wählen und den Link mit
					„Link kopieren“ und „Einfügen“ holen.
				</p>
			</div>
		{/if}
		{#if installation.geraet.plattform !== 'android'}
			<div>
				<h3 class="text-sm font-medium text-stone-700 dark:text-stone-300">iPhone</h3>
				<ul
					class="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm text-stone-600 dark:text-stone-400"
				>
					<li>
						Screenshots vom Post und von der Beschreibung machen. Im Radar auf „＋ Eintragen“ und
						beim „＋“ die Screenshots wählen.
					</li>
					<li>
						Den Link holst du in Instagram mit „Teilen“ und „Link kopieren“, im Radar tippst du dann
						auf „Einfügen“.
					</li>
				</ul>
				<p class="mt-1 text-xs text-stone-500">
					Im Teilen-Menü des iPhones können Web-Apps nicht erscheinen, deshalb der Weg über
					Kopieren.
				</p>
			</div>
		{/if}
	</section>

	{#if installation.installiert}
		<p class="alert-info">Der Radar ist auf diesem Gerät als App installiert.</p>
	{:else}
		<InstallHinweis />
	{/if}

	<section class="card flex items-center justify-between gap-4">
		<p class="truncate text-sm text-stone-600 dark:text-stone-400">{auth.user?.email}</p>
		<button class="btn-secondary" type="button" onclick={signOut}>Abmelden</button>
	</section>

	<section class="card flex flex-col gap-2" aria-labelledby="konto-titel">
		<h2 id="konto-titel" class="font-semibold">Konto löschen</h2>
		<p class="text-sm text-stone-600 dark:text-stone-400">
			Löscht dein Konto mit Profil, Mitgliedschaften und deinem Status bei allen Gewinnspielen.
			Gruppen, in denen sonst niemand ist, verschwinden mit allen Einträgen. Was du in Gruppen mit
			anderen eingetragen hast, bleibt für sie erhalten, aber ohne Bezug zu dir.
		</p>
		<button
			class="btn-link justify-start text-red-700 dark:text-red-400"
			type="button"
			disabled={loescht}
			onclick={kontoLoeschen}
		>
			{loescht ? 'Lösche …' : 'Konto endgültig löschen'}
		</button>
	</section>
</main>
