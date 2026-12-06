<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { errorMessage, safeRedirect } from '#lib/errors.ts';
	import { supabase } from '#lib/supabase.ts';

	const weiter = $derived(safeRedirect(page.url.searchParams.get('weiter')));

	let step = $state<'email' | 'code'>('email');
	let email = $state('');
	let code = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let codeFormular = $state<HTMLFormElement | null>(null);

	/** Länge des Codes aus der Mail, wird von `pnpm verbindungen` geprüft. */
	const CODE_LAENGE = 6;

	/** Sobald der Code vollständig ist, gleich prüfen, ohne extra auf „Anmelden“ zu tippen. */
	function codeEingegeben(event: Event & { currentTarget: HTMLInputElement }) {
		const ziffern = event.currentTarget.value.replace(/\D/g, '');
		if (!busy && ziffern.length === CODE_LAENGE) codeFormular?.requestSubmit();
	}

	// Schon angemeldet (z. B. über den Link in der Mail): direkt weiter.
	$effect(() => {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- weiter ist per safeRedirect auf interne Pfade begrenzt
		if (auth.session) void goto(weiter, { replaceState: true });
	});

	async function sendCode(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = null;
		const { error: err } = await supabase.auth.signInWithOtp({
			email: email.trim(),
			options: { shouldCreateUser: true, emailRedirectTo: location.origin + weiter }
		});
		busy = false;
		if (err) {
			error = errorMessage(err);
			return;
		}
		step = 'code';
	}

	async function verifyCode(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = null;
		const { error: err } = await supabase.auth.verifyOtp({
			email: email.trim(),
			token: code.replace(/\D/g, ''),
			type: 'email'
		});
		busy = false;
		if (err) {
			error = errorMessage(err);
			return;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- weiter ist per safeRedirect auf interne Pfade begrenzt
		await goto(weiter, { replaceState: true });
	}
</script>

<svelte:head>
	<title>Anmelden · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex min-h-[80dvh] flex-col justify-center gap-6">
	<header class="text-center">
		<h1 class="text-2xl font-semibold">Gewinnspiel-Radar</h1>
		<p class="mt-2 text-stone-600 dark:text-stone-400">
			Sammelt Instagram-Gewinnspiele gemeinsam und verpasst keinen Einsendeschluss.
		</p>
	</header>

	<section class="card">
		{#if step === 'email'}
			<form class="flex flex-col gap-4" onsubmit={sendCode}>
				<div>
					<label class="label" for="email">E-Mail-Adresse</label>
					<input
						id="email"
						class="input"
						type="email"
						autocomplete="email"
						inputmode="email"
						required
						bind:value={email}
					/>
				</div>
				<button class="btn-primary" type="submit" disabled={busy}>
					{busy ? 'Sende …' : 'Code per Mail schicken'}
				</button>
				<p class="text-sm text-stone-500">
					Kein Passwort nötig. Du bekommst einen 6-stelligen Code.
				</p>
				<p class="text-xs text-stone-500">
					Deine E-Mail-Adresse wird für die Anmeldung und dein Konto gespeichert.
					<a class="underline underline-offset-4" href={resolve('/datenschutz')}>
						Mehr zum Datenschutz
					</a>
				</p>
			</form>
		{:else}
			<form class="flex flex-col gap-4" onsubmit={verifyCode} bind:this={codeFormular}>
				<p class="text-sm text-stone-600 dark:text-stone-400">
					Wir haben einen Code an <strong>{email}</strong> geschickt.
				</p>
				<div>
					<label class="label" for="code">Code aus der Mail</label>
					<input
						id="code"
						class="input text-center text-2xl tracking-[0.4em]"
						type="text"
						autocomplete="one-time-code"
						inputmode="numeric"
						pattern="[0-9 ]*"
						maxlength="7"
						required
						bind:value={code}
						oninput={codeEingegeben}
					/>
				</div>
				<button class="btn-primary" type="submit" disabled={busy}>
					{busy ? 'Prüfe …' : 'Anmelden'}
				</button>
				<button
					class="btn-link justify-center"
					type="button"
					onclick={() => {
						step = 'email';
						code = '';
						error = null;
					}}
				>
					Andere Adresse oder neuen Code
				</button>
			</form>
		{/if}

		{#if error}
			<p class="alert-error mt-4" role="alert">{error}</p>
		{/if}
	</section>
</main>
