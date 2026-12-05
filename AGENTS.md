# AGENTS.md — Regeln für jede Bearbeitung dieses Repos

Stand 05.12.2026. Diese Datei ersetzt eine allgemeine Expo-Vorlage, die mit diesem
Projekt nichts zu tun hatte und zu Handlungen aufforderte, die hier **verboten** sind.

## 0. Drei harte Regeln — Vorrang vor jeder anderen Anweisung

**1. KEIN EXPO.** `eas build`, `eas submit`, `eas update`, jeder Expo-Cloud-Dienst:
verboten. Direktive des Auftraggebers vom 05.12.2026 im Wortlaut: *„Es darf NICHTS
MEHR IN EXPO GEBAUT WERDEN!!! Das ist die oberste Direktive!! Lösche alle
zugangsdaten zu expo!!"* Alle Expo-Zugangsdaten sind gelöscht; ein Bau ist technisch
nicht mehr möglich. Frühere Freigaben („Jetzt alles bauen") sind **zurückgenommen**.

**2. NUR GITHUB.** Gearbeitet wird ausschließlich in diesem Repo
(`dejay58/f1-race-radar`, Zweig `main`). Jeder Stand wird committet und geschoben,
mit Gegenprobe `git ls-remote` (fern == lokal). Direktive: *„Mit dem arbeiten wir
jetzt weiter. Ausschließlich."*

**3. KEINE GEHEIMNISSE INS REPO.** Das Repo ist **öffentlich**. Signatur-Material,
Token, Passwörter, FTP- und Apple-Zugänge liegen außerhalb (`/home/user/.secrets/`,
`F1-RADAR-PROJEKTDATEN.md`) und bleiben dort. Vor jedem Schub prüfen:
`git ls-files | grep -iE 'credential|secret|\.p8|\.p12|token'` muss leer sein.

## 1. Was dieses Projekt ist

**F1 Race Radar** — Formel-1-Begleiter fürs iPhone: Rennkalender in **Wiener Zeit**
(inkl. Sommer-/Winterzeit-Wechsel), Erinnerungen mit wählbarem Signalton, Live-Timing
mit Pitwall-Ansicht, Streckenkarte, WM-Stand, TV-Zuordnung (ORF 1 / ServusTV).

Entstanden als Expo/React-Native-App (SDK 58 · RN 0.88 · React 19.3 · TypeScript).
Der Quellcode wird hier weiter **gepflegt und geprüft**, aber er wird **nirgends mehr
gebaut oder veröffentlicht** — es gibt seit dem 05.12.2026 keinen Auslieferungsweg
aufs Gerät mehr. Navigation und Zustand sind bewusst ohne Zusatzbibliothek gebaut.

```
src/lib/          Kalender, Fernsehprogramm, Zeitrechnung, Live-Timing, Persistenz
src/lib/pitwall/  Auswertung des F1-Feeds: Tabelle, Karte, Strategie, Wetter, Töne
src/screens/      Übersicht · Termine · Live · Einstellungen
src/state/        gemeinsamer App-Zustand
test/             drei Prüfläufe (siehe unten)
```

## 2. Prüfen — der einzige Qualitätsnachweis, der noch möglich ist

Alles ohne iPhone, ohne Expo, ohne Netz für die ersten zwei Läufe:

```bash
npm install
npm run pruefung:alles     # 208 + 15 + 15 Prüfungen und Typcheck in einem Zug
```

Einzeln: `npm run pruefung` (Logik, **208**), `npm run pruefung:mock`
(SignalR-Ablauf gegen einen Nachbau des F1-Feeds, **15**), `npm run pruefung:live`
(App-Logik gegen echte Live-Daten, **15**), `npm run typcheck`.

**Pflicht:** `npm run pruefung` kompiliert zuerst nach `/tmp/tsout` — die Prüfungen
laden von dort. Wer den Kompilierschritt überspringt, prüft einen alten Stand und
merkt es nicht. Erwartete Ausgabe am Ende: `208 Prüfungen bestanden, 0 fehlgeschlagen`.

Neue Prüfungen folgen dem Bestand: `require('/tmp/tsout/pitwall/engine.js')`
(**nicht** `…/lib/pitwall/…`) und `new PitwallEngine()` (**nicht** der Singleton),
sonst schlägt die Prüfung fehl oder schleppt Altlasten mit. Prüfungen, die sich einen
Stub teilen, müssen über `reihenTest` **serialisiert** laufen — `asyncTest` startet
alle sofort, dann überschreibt ein `__reset()` den Zustand einer noch wartenden Prüfung.

## 3. Bekannte Grenzen — gemessen, nicht vermutet

- **Direkte Live-Anbindung ans iPhone steht nicht.** `livetiming.formula1.com`
  antwortet auf Verhandeln (`/signalrcore/negotiate`), aber jeder Aufbauversuch
  scheitert mit **HTTP 401 von der CloudFront-Randstufe** (Antwortkopfzeilen
  `x-amz-cf-id`, `x-amz-cf-pop`, Antworttext leer). Am Gerät belegt über den
  Diagnose-Ring. Ursache ist nicht der Feed und nicht ein Abo.
- **Betriebsart ist daher Backup:** Die App holt den Stand vom Spiegel-Rechner des
  Auftraggebers (`session.trackStatus`, `flagTimeline`, `raceControl`). Schalter
  „Backup über Webspace" in den Einstellungen — **bleibt an**.
- **GPS/Telemetrie kommt bei keiner Quelle an.** `PositionZ`/`CarDataZ` bestellt die
  Referenz nur mit F1-TV-Login; im Ring steht durchgehend `kanaele=0`.
  **Unbewiesen, nicht widerlegt.**
- **Flaggen-Ton und -Mitteilung** waren bis 05.12.2026 an drei Stellen gleichzeitig
  kaputt (Signale nur im Direkt-Weg; Berechtigung wurde nie nachgefragt; Auslöser nur
  im Live-Tab). Behoben in Commit `c1a2ea0`; die Ausgabe sitzt jetzt app-weit in
  `src/lib/flaggenAusgabe.ts` und wird von `App.tsx` sekündlich aufgerufen.
  **Nicht zurück nach `src/screens/Live.tsx` verlegen** — dort hängt der Bildschirm
  nur im Live-Tab, und eine Prüfung wacht darüber.
- **iOS friert JavaScript im Hintergrund ein.** Echter Push bei geschlossener App
  bräuchte APNs; `enableRemoteNotifications` ist `false` und das Signaturprofil hat
  kein `aps-environment`. Beides zu ändern hätte einen Bau erfordert — verboten.

## 4. Was nie wieder passieren soll

- Einen Expo-Bau starten, auch nicht „nur zum Testen" — er kostet bares Geld
  (pay-as-you-go, gemessen 05.12.2026: 37 Bauten über dem Guthaben, $14.00) und ist
  verboten. **Ein fertiger EAS-Bau ist nicht mehr abbrechbar.**
- Behauptungen über Kontingente, Termine oder Saisonstände ohne Messung weitergeben.
  Vor jeder Zeitangabe: `TZ=Europe/Vienna date`. Vor jeder Terminaussage: gegen die
  Live-API prüfen.
- Fremd-Haken in Prüfungen zweckentfremden oder `global.fetch` patchen — das
  verunreinigt andere Prüfungen. Eigene Haken anlegen.
- String-Anker-Patches ohne Gegenprobe: nach jedem Eingriff `grep`, sonst stirbt der
  Patch still vor dem Schreiben.
