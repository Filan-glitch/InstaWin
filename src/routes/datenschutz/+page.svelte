<script lang="ts">
	// Bei jeder Änderung an der Verarbeitung (neue Dienste, Push-Erinnerungen in Phase 5, neue
	// Daten) diesen Text und DATENSCHUTZ_STAND in src/lib/rechtliches.ts anpassen.
	import { resolve } from '$app/paths';
	import { DATENSCHUTZ_STAND, KI_PROTOKOLL_TAGE, verantwortlich } from '#lib/rechtliches.ts';
</script>

<svelte:head>
	<title>Datenschutz · Gewinnspiel-Radar</title>
</svelte:head>

<main class="flex flex-col gap-6 pt-2">
	<header class="flex items-center gap-2">
		<a class="btn-link" href={resolve('/')}>← Zurück</a>
		<h1 class="text-2xl font-semibold">Datenschutz&shy;erklärung</h1>
	</header>

	<article class="card rechtstext">
		<p class="text-xs text-stone-500 dark:text-stone-400">Stand: {DATENSCHUTZ_STAND}</p>
		<p>
			Mit dem Gewinnspiel-Radar sammeln Freundesgruppen Instagram-Gewinnspiele gemeinsam. Hier
			steht, welche Daten dabei anfallen, wofür sie gebraucht werden, wer sie bekommt, wie lange sie
			gespeichert bleiben und welche Rechte du hast.
		</p>
		<p>
			<strong>Kurz gesagt:</strong> keine Werbung, kein Tracking, keine Analyse-Cookies, kein Verkauf
			von Daten. Gespeichert wird nur, was die App zum Funktionieren braucht, und dein Konto kannst du
			jederzeit selbst löschen.
		</p>

		<h2 id="verantwortlich">1. Verantwortlich</h2>
		<p>
			{verantwortlich.name}<br />
			{verantwortlich.strasse}<br />
			{verantwortlich.ort}<br />
			E-Mail: <a href="mailto:{verantwortlich.email}">{verantwortlich.email}</a>
		</p>
		<p>
			Für alle Fragen zum Datenschutz und um deine Rechte auszuüben, reicht eine E-Mail an diese
			Adresse.
		</p>

		<h2 id="aufruf">2. Aufruf der App</h2>
		<p>
			Wenn du die App öffnest, schickt dein Browser technisch nötige Daten mit: deine IP-Adresse,
			Datum und Uhrzeit, die aufgerufene Adresse und Angaben zu Browser und Betriebssystem. Damit
			wird die App ausgeliefert und vor Angriffen geschützt. Die App liegt bei Cloudflare (siehe
			Abschnitt 8). Eigene Zugriffsprotokolle werden dabei nicht geführt.
		</p>
		<p>
			Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse ist, die App sicher
			und zuverlässig bereitzustellen.
		</p>

		<h2 id="konto">3. Konto und Anmeldung</h2>
		<p>
			Zum Anmelden gibst du deine E-Mail-Adresse an und bekommst einen Code per Mail. Gespeichert
			werden deine E-Mail-Adresse, wann du dich registriert und zuletzt angemeldet hast und die
			technischen Daten deiner Sitzung. Bei der Anmeldung werden außerdem Protokolle mit deiner
			IP-Adresse geführt, um Missbrauch (etwa massenhafte Anmeldeversuche) zu erkennen.
		</p>
		<p>
			Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der App, die du nutzen
			möchtest), für die Protokolle Art. 6 Abs. 1 lit. f DSGVO (Schutz vor Missbrauch). Ohne
			E-Mail-Adresse lässt sich kein Konto anlegen; alle anderen Angaben sind freiwillig.
		</p>

		<h2 id="profil">4. Profil</h2>
		<p>Im Profil stehen:</p>
		<ul>
			<li>
				dein Anzeigename. Anfangs ist das der Teil deiner E-Mail-Adresse vor dem „@“; du kannst ihn
				jederzeit unter „Profil“ ändern.
			</li>
			<li>
				freiwillig dein Land und dein Geburtsjahr. Die App nutzt sie nur für den Filter „Nur, wo ich
				mitmachen darf“.
			</li>
		</ul>
		<p>
			Dein Profil ist für die Mitglieder deiner Gruppen abrufbar; angezeigt wird ihnen davon nur
			dein Anzeigename. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
		</p>

		<h2 id="gruppen">5. Gruppen und Gewinnspiele</h2>
		<p>
			Alles, was du in einer Gruppe einträgst (Link zum Post, Veranstalter, Gewinn, Enddatum,
			Bedingungen, Hinweise und gegebenenfalls den kopierten Text des Posts), sehen alle Mitglieder
			dieser Gruppe. Sie sehen auch, wer Mitglied ist und wer bei einem Gewinnspiel mitgemacht oder
			es ignoriert hat. Wer den Einladungscode einer Gruppe kennt, kann ihr beitreten.
		</p>
		<p>
			Posts können Namen oder Accounts anderer Personen enthalten. Gespeichert wird davon nur, was
			ihr selbst eintragt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
		</p>

		<h2 id="ki">6. Auslesen mit KI</h2>
		<p>
			Nur wenn du auf „Mit KI ausfüllen“ tippst, gehen der Link zum Post, der eingefügte Text, die
			gewählten Screenshots und, falls angegeben oder im Post gefunden, der Inhalt der
			Teilnahmebedingungen an die Claude-API von Anthropic (siehe Abschnitt 8). Die KI schlägt
			daraus Angaben für das Formular vor; was gespeichert wird, entscheidest du. Die Screenshots
			werden nicht gespeichert. Nach den Vertragsbedingungen von Anthropic werden Daten aus der API
			nicht zum Training der KI verwendet.
		</p>
		<p>
			Die Seite mit den Teilnahmebedingungen ruft ein Server der App ab, nicht dein Gerät. Der
			Betreiber dieser Seite sieht also nicht deine IP-Adresse.
		</p>
		<p>
			Für das Tageslimit und den Überblick über die Kosten wird jeder Aufruf protokolliert: wer,
			wann, welches Modell und wie viel Text, aber nicht der Inhalt. Dieses Protokoll wird nach
			{KI_PROTOKOLL_TAGE} Tagen automatisch gelöscht.
		</p>
		<p>
			Bitte wähle keine Screenshots mit Inhalten, die nicht an die KI gehen sollen, etwa private
			Nachrichten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für das Protokoll Art. 6 Abs. 1
			lit. f DSGVO (Schutz vor Missbrauch und unkontrollierten Kosten). Eine automatisierte
			Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt.
		</p>

		<h2 id="geraet">7. Speicher auf deinem Gerät</h2>
		<p>
			Die App legt im Speicher deines Browsers (Local Storage und Cache des Service Workers) nur ab,
			was sie zum Funktionieren braucht:
		</p>
		<ul>
			<li>deine Anmeldesitzung, damit du angemeldet bleibst,</li>
			<li>die gewählte Gruppe und deine Filter,</li>
			<li>die zuletzt geladene Liste, damit sie auch offline zu sehen ist,</li>
			<li>ob du den Hinweis zum Installieren ausgeblendet hast,</li>
			<li>die Dateien der App selbst und kurz das, was du über das Teilen-Menü schickst.</li>
		</ul>
		<p>
			Rechtsgrundlage ist § 25 Abs. 2 Nr. 2 TDDDG: Diese Speicherung ist unbedingt erforderlich,
			damit die App so funktioniert, wie du es willst. Deshalb gibt es keinen Cookie-Banner. Beim
			Abmelden werden Sitzung und gespeicherte Liste gelöscht; den Rest löschst du über die
			Einstellungen deines Browsers.
		</p>
		<p>
			Links zu Instagram-Posts sind einfache Links. Erst wenn du einen öffnest, bekommt Instagram
			(Meta) Daten von dir; dafür gilt die Datenschutzerklärung von Instagram.
		</p>

		<h2 id="empfaenger">8. Dienstleister</h2>
		<p>
			Die App nutzt die folgenden Dienstleister. Sie verarbeiten die Daten in unserem Auftrag und
			nur nach unseren Weisungen (Auftragsverarbeitung nach Art. 28 DSGVO):
		</p>
		<ul>
			<li><strong>Cloudflare, Inc.</strong> (USA): liefert die App aus.</li>
			<li>
				<strong>Supabase, Inc.</strong> (USA): Datenbank, Anmeldung und Server-Funktionen. Die Server
				stehen in Frankfurt am Main.
			</li>
			<li><strong>Resend</strong> (USA): verschickt die Mails mit dem Anmeldecode.</li>
			<li><strong>Anthropic, PBC</strong> (USA): KI zum Auslesen der Gewinnspiele.</li>
		</ul>
		<p>
			Dabei können Daten in die USA gelangen. Soweit der Anbieter nach dem EU-US Data Privacy
			Framework zertifiziert ist, ist das durch den Angemessenheitsbeschluss der EU-Kommission
			erlaubt (Art. 45 DSGVO), sonst durch die Standardvertragsklauseln der EU-Kommission (Art. 46
			Abs. 2 lit. c DSGVO). An andere werden deine Daten nicht weitergegeben, und sie werden nicht
			verkauft.
		</p>

		<h2 id="dauer">9. Wie lange Daten gespeichert bleiben</h2>
		<ul>
			<li>Konto und Profil: bis du dein Konto löschst.</li>
			<li>
				Einträge in Gruppen: bis sie jemand aus der Gruppe löscht. Löschst du dein Konto, bleiben
				deine Einträge in Gruppen mit anderen erhalten, aber ohne Bezug zu dir. Gruppen, in denen
				sonst niemand ist, werden mit allen Einträgen gelöscht.
			</li>
			<li>KI-Protokoll: {KI_PROTOKOLL_TAGE} Tage.</li>
			<li>
				Technische Protokolle bei Cloudflare und Supabase: nur so lange, wie es für Betrieb und
				Sicherheit nötig ist, in der Regel wenige Tage.
			</li>
		</ul>

		<h2 id="rechte">10. Deine Rechte</h2>
		<p>Du hast das Recht auf</p>
		<ul>
			<li>Auskunft über deine gespeicherten Daten (Art. 15 DSGVO),</li>
			<li>Berichtigung falscher Daten (Art. 16 DSGVO),</li>
			<li>
				Löschung (Art. 17 DSGVO). Dein Konto kannst du unter „Profil“ selbst löschen; deine Daten
				sind dann sofort gelöscht (siehe Abschnitt 9).
			</li>
			<li>Einschränkung der Verarbeitung (Art. 18 DSGVO),</li>
			<li>Datenübertragbarkeit (Art. 20 DSGVO),</li>
			<li>
				Widerspruch gegen Verarbeitungen, die auf einem berechtigten Interesse beruhen (Art. 21
				DSGVO).
			</li>
		</ul>
		<p>
			Schreib dafür einfach an <a href="mailto:{verantwortlich.email}">{verantwortlich.email}</a>.
			Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), zum
			Beispiel bei der Behörde des Bundeslands, in dem du wohnst.
		</p>

		<h2 id="aenderungen">11. Änderungen</h2>
		<p>
			Kommen neue Funktionen dazu, die andere Daten verarbeiten (zum Beispiel Erinnerungen per
			Push-Nachricht), wird diese Erklärung vorher angepasst. Es gilt die Fassung, die hier steht.
		</p>

		<p>
			Zum <a href={resolve('/impressum')}>Impressum</a>.
		</p>
	</article>
</main>
