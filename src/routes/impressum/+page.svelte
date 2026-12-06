<script lang="ts">
	import { resolve } from '$app/paths';
	import { verantwortlich } from '#lib/rechtliches.ts';
</script>

<svelte:head>
	<title>Impressum · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex flex-col gap-6 pt-2">
	<header class="flex items-center gap-2">
		<a class="btn-link" href={resolve('/')}>← Zurück</a>
		<h1 class="text-2xl font-semibold">Impressum</h1>
	</header>

	<article class="card rechtstext">
		<h2 class="mt-0!">Angaben gemäß § 5 DDG</h2>
		<p>
			{verantwortlich.name}<br />
			{verantwortlich.strasse}<br />
			{verantwortlich.ort}<br />
			Deutschland
		</p>

		<h2>Kontakt</h2>
		<p>
			E-Mail: <a href="mailto:{verantwortlich.email}">{verantwortlich.email}</a>
			{#if verantwortlich.telefon}
				<br />Telefon: {verantwortlich.telefon}
			{/if}
		</p>

		<h2>Über diese App</h2>
		<p>
			Der Gewinnspiel-Radar ist ein privates, nicht kommerzielles Projekt für Freundeskreise. Es
			gibt keine Werbung und keine kostenpflichtigen Funktionen.
		</p>
		<p>
			Instagram ist eine Marke der Meta Platforms, Inc. Der Gewinnspiel-Radar ist kein Angebot von
			Instagram oder Meta und steht in keiner Verbindung zu ihnen. Auch mit den Veranstaltern der
			Gewinnspiele hat er nichts zu tun.
		</p>

		<h2>Angaben ohne Gewähr</h2>
		<p>
			Die Angaben zu den Gewinnspielen tragen Mitglieder der Gruppen ein oder lassen sie von einer
			KI auslesen. Sie können unvollständig, falsch oder veraltet sein. Maßgeblich sind immer der
			Post und die Teilnahmebedingungen des Veranstalters.
		</p>

		<h2>Inhalte von Mitgliedern und Links</h2>
		<p>
			Für Einträge, die Mitglieder einer Gruppe anlegen, und für die Inhalte verlinkter Seiten (etwa
			Instagram-Posts oder Teilnahmebedingungen) sind deren Urheber verantwortlich. Fällt dir ein
			rechtswidriger Inhalt auf, schreib bitte an die E-Mail-Adresse oben; er wird dann umgehend
			entfernt.
		</p>

		<p>
			Wie die App mit deinen Daten umgeht, steht in der
			<a href={resolve('/datenschutz')}>Datenschutzerklärung</a>.
		</p>
	</article>
</main>
