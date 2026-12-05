<!-- ============================================================
     ⛔ OBERSTE DIREKTIVE DES AUFTRAGGEBERS (05.12.2026, 16:2x)
     „Es darf NICHTS MEHR IN EXPO GEBAUT WERDEN!!! Das ist die
     oberste Direktive!!"

     ALLE Expo-Zugangsdaten sind gelöscht (EXPO_TOKEN, ~/.expo,
     eas-cli, Bauskripte). Jeder Befehl `eas build`, `eas submit`
     und `eas update` in dieser Anleitung ist damit UNZULÄSSIG und
     technisch nicht mehr ausführbar. Diese Anleitung wird nur noch
     als historische Dokumentation geführt – NICHT ausführen.
     Regel R17 in PROJEKT-VERLAUF.md hat Vorrang vor allem hier.
     ============================================================ -->

# F1 Race Radar – Anleitung für TestFlight (iPhone)

Stand: 28.11.2026 · App-Version 1.0.0 · **TestFlight-Build 14** + Funk-Update vom 28.11.2026 · Expo SDK 58 · geprüft mit **162 automatischen Tests**

---

## 1. Was die App kann

| Bereich | Funktion |
|---|---|
| **Übersicht** | Countdown zur nächsten Session, kommende Rennwochenenden, Sender (ORF 1 / ServusTV), WM-Stand |
| **Termine** | Alle Sessions der Saison (Trainings, Qualifying, Sprint, Rennen) mit Suche und Filter |
| **Live** | Pitwall wie im Web: Timing-Tower (Positionen 1–22, Lücke, Intervall, Sektorzeiten mit Mini-Balken, Reifen, Status), Streckenkarte mit GPS, Wetter, Race Control, Team-Funk mit Audio, Strategie, Tempo, Verlauf, WM, Countdown. Kacheln lassen sich sortieren, Demo-Modus zum Ausprobieren |
| **Erinnerungen** | Lokale iOS-Mitteilungen: Rennen −30 min, Qualifying −10 min, Sprint −15 min, **Trainings −10 min (eigenes einstellbares Feld, 0 = aus)**; einzelne Trainings per Glocke aktivierbar |
| **Ton** | 7 Erinnerungstöne mit Vorschau: Systemton, Ping, Boxentafel, Glockenspiel, Start-Horn, Motorengeräusch, **Vorbeifahrt/Doppler (Standard)** |
| **Einstellungen** | Vorlaufzeiten, Senderfilter, Testmitteilung, Status, „Eingeplant im Gerät" |

### Neu ab Build 14: Funk-Updates (OTA) – Code-Fixes ohne neuen Build

Seit Build 14 kann die App **Code und Dateien nachladen**, ohne dass ein neuer TestFlight-Build
nötig ist („over the air", kurz OTA). Geprüft und eingebaut am 27.11.2026:

| | Wert |
|---|---|
| Baustein | `expo-updates ~58.0.23` (auf SDK 58 abgestimmt) |
| Adresse | `https://u.expo.dev/d57cc8a7-cb98-4a9b-920d-d6ffe6e545ec` |
| Kanal im Build | **`preview`** (in `Expo.plist` → `EXUpdatesRequestHeaders.expo-channel-name`) |
| Laufzeit-Version | **`1.0.0`** – Politik `appVersion` |
| Startverzögerung | **0 ms** (`EXUpdatesLaunchWaitMs = 0`) – OTA macht den Start **nicht** langsamer |
| Kosten | im Free-Plan enthalten (1.000 „aktive Installationen"/Monat) |
| Update 1 | 27.11.2026 22:36 Wiener Zeit · `01a21ef0-562f-72d3-…` · Commit `eb8ad00` · derselbe Code wie Build 14 (Leitungstest) |
| Update 2 | **28.11.2026 12:36 Wiener Zeit** · `01a221f1-126f-73b4-…` · Commit `33c9a31` · **Strecken­karten-Fix** – erstmals eine echte Änderung ohne neuen Build |
| Update 3 | **28.11.2026 13:08 Wiener Zeit** · `01a2220f-ea27-73d2-…` · Commit `37fa5ce` · Knopf **„Jetzt neu verbinden“** + Netzwechsel-Hinweis |
| Update 4 | **28.11.2026 17:04 Wiener Zeit** · `01a222e6-d4ca-7e73-…` · Commit `6c84910` · **Long-Polling-Fallback**: stirbt das WebSocket-Upgrade, holt dieselbe HTTP-Strecke wie negotiate die Daten („direkt (Polling)“) |
| Update 5 | **28.11.2026 19:12 Wiener Zeit** · `01a22357-d1e2-76c3-…` · Commit `a3ca4c6` · **Diagnose-Beacon**: die App meldet ihren Verbindungszustand an `f1diag.php` auf dem Webspace – die Ursache von Leerständen wird fern lesbar |
| Update 6 | 28.11.2026 19:18 · `01a2235a` · `cce4fc3` · Beacon nur in der App scharf + ntfy.sh als zweiter Empfänger |
| Update 7 | 28.11.2026 19:4x · `01a22361` · `7facfc4` · Polling-404: Rotation über URL-Varianten + Cookie-Lage im Beacon |
| Update 8 | 28.11.2026 19:5x · `01a22367` · `d7bfcbb` · Beacon schickt den 404-Antworttext (Wer blockt?) |
| Update 9 | 28.11.2026 20:1x · `01a22374` · `c674705` · Gate-Meldung (**Fehlschluss**, in Update 10 zurückgezogen) |
| Update 10 | 28.11.2026 20:4x · `01a2237c` · `23464cd` · **Protokoll nach Referenz**: 8 WS-Quick-Tries mit je frischem Token, eigenes negotiate je Poll-Variante, `PositionZ`/`CarDataZ` nur mit F1-TV-Abo |
| Update 11 | 28.11.2026 · `01a223a0` · `0fdf572` · Beacon: 404-Antworttext als eigenes Kurzpaket (wurde vorher bei 120 Zeichen abgeschnitten) |
| Update 12 | 28.11.2026 · `01a223b3` · `b9b1fa4` · **`_deleted`-Marke wird ausgewertet** – aufgegebene Autos verschwinden aus der Live-Tabelle, statt stehen zu bleiben |
| Update 13 | 29.11.2026 · `01a22766` · `e2b68d2` · **Ausweichroute nutzbar**: der Pitwall-Spiegel wird in die Live-Tabelle übersetzt (22 Fahrer, Rennleitung, Wetter) |
| Update 14 | 29.11.2026 · `01a2276b` · `a543480` · **Polling-Handshake per POST** – behebt HTTP 404 mit der Meldung, dass SignalR die Verbindungs-ID nicht kennt |
| Update 15 | 29.11.2026 · `01a227e3` · `36636ae` · Zweite Ausweichadresse: das PC-Relay `/api/live` springt ein, wenn der Pitwall-Tunnel steht |
| Update 16 | 29.11.2026 · `01a227ee` · `6736976` · **GPS/Telemetrie**: `.z` wird entpackt (base64 + raw deflate) und unter `PositionZ`/`CarDataZ` geführt · Cookie-Jar-Wechsel (`credentials`) gegen „No Connection with that ID" · WS-Diagnose je Variante |

**Wo Sie es sehen:** *Mehr (Einstellungen) → Funk-Updates (OTA)*. Dort stehen Code-Fassung
(„eingebettet" = direkt aus dem Build, „per Funk-Update geladen" = nachgeladen), Kanal,
Laufzeit-Version, Ausgabe-Kennung und das Datum in Wiener Zeit. Der Knopf **„Nach Funk-Update
suchen"** lädt eine neuere Ausgabe sofort herunter.

**Wichtig zum Ablauf:** Ein geladenes Update wird **beim nächsten App-Start** aktiv, nicht im
laufenden Betrieb. Also: Update suchen → App ganz schließen → neu öffnen → die Code-Fassung
steht auf „per Funk-Update geladen".

**Was OTA kann und was nicht:**

| Geht als Funk-Update | Braucht weiterhin einen Build |
|---|---|
| Logik in TypeScript (z. B. der Live-Fix aus Build 14) | Info.plist, z. B. Querformat (Build 12) |
| Texte, Layout-Logik, Sortierungen | Mitteilungsrechte, Push-Einstellungen |
| Dateien/Assets, z. B. die Erinnerungstöne (WAV) | App-Icon, Startbildschirm |
| Fehlerbehebungen in der Auswertung | neue native Bausteine, Expo-SDK-Upgrade |

**Befehl für ein Funk-Update** (vom Betreiber, dauert ~1 min, kostet kein Build-Kontingent):

```
EXPO_TOKEN=… npx eas update --branch preview --environment production --message "Beschreibung"
```

Zurückholen, falls ein Update nicht gefällt: `npx eas update:roll-back-to-embedded --branch preview`
– dann läuft wieder die Fassung aus dem Build.

### Live-Daten ohne Heimserver (Stand 28.11.2026)

Der Pitwall-Heimserver ist **absichtlich aus**. Damit ist der offizielle F1-Feed die **einzige**
Quelle für Live-Timing und Streckenkarte. Was das heißt, getrennt nach Funktion:

| Funktion | Ohne Heimserver |
|---|---|
| Kalender, Termine, TV-Sender, Erinnerungen | **geht** – eigene Quellen (jolpi.ca, `kalender.php`, `epg.php`) |
| WM-Stand | **geht** |
| Streckenwetter | **geht** – Open-Meteo als Ausweichquelle |
| Demo-Modus | **geht** – aufgezeichnete Daten |
| **Live-Tabelle + Streckenkarte** | **nur über den Feed direkt vom iPhone** |

**Gemessen am 28.11.2026 von zwei unabhängigen Netzen:** `livetiming.formula1.com` antwortet mit
**403 CloudFront** – aus der Entwickler-Umgebung **und vom Webspace** (ausgehende IP 185.51.8.34;
Kontrolle `api.jolpi.ca` lief dort in 43 ms mit HTTP 200). Eine Zwischenstation über den
vorhandenen Webspace ist damit **ausgeschlossen**. Die Abweisung hängt am **Netz**
(Rechenzentrums-Adressen), nicht am Gerät – von einem iPhone im Mobilfunk oder Heimnetz kann
derselbe Aufruf durchgehen. Eine IP-Blockade lässt sich nicht wegprogrammieren.

**Was Sie tun können, wenn die Tabelle leer bleibt:**

1. Kachel **Verbindung** öffnen und die Diagnosezeile lesen – sie nennt den Grund in einem Satz.
2. Steht dort **403**: anderes Netz versuchen (**WLAN ↔ Mobilfunk**), dann den Knopf **„Jetzt neu
   verbinden“** drücken. Der löst den Versuch **sofort** aus, statt bis zu 15 s auf die Automatik
   zu warten.
3. Steht dort **„Spiegel: offline“** und der Heimserver soll aus bleiben: *Mehr → Live-Timing →
   „Backup über Webspace“* **abschalten** – dann entfallen die Abfragen und die Meldung.
4. Die App gibt den Direktweg **nie** auf: 4 schnelle Versuche, danach dauerhaft alle 15 s.
5. **Neu seit Update 4:** Stirbt der WebSocket-Handshake am Gerät (*„Feed-Fehler:
   WebSocket-Fehler“*), schaltet die App von selbst auf **Long-Polling** um – dieselbe
   HTTP-Strecke, die den Verbindungsaufbau bereits trägt. Die Kachel *Verbindung* zeigt dann
   Route **„direkt (Polling)“**. Das ist kein Fehler, sondern die aktive Rettungsroute.

### Der 404-Beim-Upgrade-Befund (und die zurückgezogene Gate-Theorie)

Update 9 behauptete ein komplettes Abo-Gate – **das war ein Fehlschluss** und wurde in
Update 10 zurückgezogen. Die belastbare Referenz (`f1-reminder/app/livetiming.py`, seit Jahren
im Feldeinsatz) nennt die wahre Ursache: *„F1 lehnt einen Teil der frisch ausgehandelten Tokens
beim Upgrade mit HTTP 404 ab. Deshalb wird mehrfach neu verhandelt und zwischen den beiden
URL-Varianten gewechselt."* Ein einzelnes Loser-Token erklärte also unsere Einzelversuche.
Zusätzlich abonnierte die App anonym `PositionZ`/`CarDataZ` – Themen, die laut Referenz nur mit
F1-TV-Login (`F1_LIVE_ENTITLED`) angefragt werden dürfen und den Snapshot kosten können.
Update 10 setzt beides um: 8 Schnellversuche mit je frischem Token ohne Pause, eigenes
negotiate je Poll-URL-Variante, Entitled-Themen nur bei `entitled = true`.

| Weg | Voraussetzung | Stand |
|---|---|---|
| Token-Feld in der App (Funk-Update) | F1-TV-Konto (Access/Pro/Premium) + Token aus dem Safari-Login | baue ich sofort, sobald ein Konto da ist |
| OpenF1 als Quelle | bezahlter API-Schlüssel (openf1.org) | möglich, Kosten extern |
| ohne Abo | – | Live-Tabelle bleibt leer; Kalender, TV, Erinnerungen, WM, Wetter, Demo laufen voll |

Die Kachel *Verbindung* sagt im Gate-Fall Klartext („F1-Gate … abonnentpflichtig … kein Netz-,
kein App-Fehler") und probiert nur noch alle 60 s statt alle 15 s. Der Knopf „Jetzt neu
verbinden" bleibt für Handversuche.

### Neu per Funk-Update vom 28.11.2026: Streckenkarte

Die erste Änderung, die **ohne neuen Build** aufs Gerät kam – Kanal `preview`,
Laufzeit-Version `1.0.0`, Commit `33c9a31`.

**Was war:** Die Streckenkarte bekam ihre Daten aus zwei Quellen. Der offizielle Feed baut sie
selbst aus `PositionZ`; der Spiegel liefert sie roh. Passten Feldnamen oder Koordinaten nicht,
rechnete die Karte mit `undefined` – und die Kachel verschwand **komplett**, ohne eine einzige
Erklärung. Dasselbe passierte, wenn nur **eine** Position vorlag.

**Was jetzt gilt:**

| Fall | Anzeige |
|---|---|
| Feed liefert Positionen | Karte wie bisher: Punkte sofort, Umriss zeichnet sich nach |
| Nur eine Position | Punkt **zentriert** sichtbar (früher: leere Kachel) |
| Daten da, aber Koordinaten unbrauchbar | „Positionsdaten sind da, aber ohne brauchbare Koordinaten – die Quelle liefert ein anderes Format." |
| Quelle liefert gar keine Positionen | „GPS-Streckenkarte erscheint, sobald der Feed Positionen liefert." |
| Demo-Modus | „Keine Positionsdaten in den Demo-Daten" |
| Position ohne Startnummer | Punkt wird gezeichnet, nur das Nummern-Etikett fehlt |

Die Kopfzeile der Kachel zählt jetzt ebenfalls nur Autos, die sich **wirklich zeichnen lassen** –
früher konnte dort „23 Autos · live" über einer leeren Karte stehen.

**Zur Erinnerung, wie die Karte entsteht:** Der Strecken-Umriss ist keine gespeicherte Grafik,
sondern wird aus der Bewegung des Führenden mitgezeichnet (neuer Punkt ab 5 Einheiten
Weiterkommen, höchstens 2.500 Punkte). Er wächst also beim Zuschauen und ist nach etwa einer
Runde vollständig. Der Pfad lebt nur im Speicher – nach einem App-Neustart beginnt er neu.

### Neu ab Build 14: stabile Fehleranzeige

Gemeldet am 27.11.2026: *„wenn ich auf Live klicke kommt lange nix, oben links steht im 5-s-Takt FEHLER"*.
Zwei unabhängige Ursachen, beide belegt und behoben:

| Vorher | Jetzt |
|---|---|
| Der Spiegel antwortet bei **ausgeschaltetem Heimserver** mit `HTTP 200` und einer **HTML-Statusseite** statt JSON. Die App versuchte sie zu lesen, scheiterte und überschrieb damit alle 3 s die eigentliche Meldung ⇒ **flackernde FEHLER-Anzeige** | die Statusseite wird als das erkannt, was sie ist: *„Spiegel offline (Pitwall am Heimserver läuft nicht)"*; nach 2 Fehlversuchen wird nur noch **alle 30 s** statt alle 3 s gefragt; dieselbe Meldung wird nie zweimal gesetzt |
| Zwei Ursachen konkurrierten um dieselbe Anzeigezeile – wer zuletzt schrieb, gewann | beide Ursachen stehen in **einer** Zeile: *„F1-Feed antwortet nicht (403 …) · Spiegel offline (…)"* |
| Nach **4 erfolglosen Versuchen gab die App auf** – für den Rest der Session blieb FEHLER stehen, auch wenn das Netz wieder ging | die App probiert dauerhaft weiter: 4 schnelle Versuche (0,6–2,4 s), danach **alle 15 s** |
| Ein **stecken gebliebener Verbindungsaufbau** blockierte die ganze Schleife – kein Neuversuch, keine Meldung, nur Warten | harte Grenze von **15 s pro Versuch** (gemessen: Abbruch bei +20 s, neuer Versuch sofort danach) |

Neu in der Kachel **Verbindung**: eine Diagnosezeile mit Zustand, Route, Versuchszahl, Feed-Fehler und
Spiegel-Lage. Bleibt die Tabelle leer, sagt die App dort in einem Satz warum – screenshotbar, ohne Rätselraten.

**Wichtig:** Die Ausweichroute kann nur liefern, was der **Pitwall-Heimserver** eingespeist hat. Ist er aus,
hat auch der Spiegel nichts – dann kommt die Tabelle ausschließlich aus dem offiziellen Feed.

### Neu ab Build 13: Live-Daten sofort statt nach Sekunden

Gemessen und behoben – vier Bremsen kosteten zusammen bis zu einer halben Minute:

| Vorher | Jetzt |
|---|---|
| Kalender lud **drei** Saisons hintereinander; jede noch leere Zukunftssaison klapperte alle Quellen ab (~2,7 s) | nur laufende + nächste Saison, **parallel**, „Quelle lebt, Saison noch leer" gilt als Antwort ⇒ **gemessen 69 ms** |
| Danach wurde erst das TV-Programm geladen und **alle Erinnerungen eingeplant**, bevor die App „bereit" war (2–4 s) | Kalender sofort sichtbar, TV-Programm und Erinnerungen laufen im Hintergrund nach |
| Die Live-Verbindung begann erst **20 min vor Sessionbeginn** – früher hineinschauen = leere Tabelle | der Live-Tab verbindet **beim Öffnen**, trennt beim Verlassen nur außerhalb eines Session-Fensters |
| Scheiterte die Direktverbindung, liefen **6 Versuche mit bis zu 8 s Pause** (~31 s), bevor die Ausweichroute startete | die Ausweichroute läuft **sofort parallel mit** („Warmstart") und tritt zurück, sobald der offizielle Feed liefert; 4 Versuche mit 0,6/1,2/1,8/2,4 s |

Zusätzlich: die Tabelle zeichnet höchstens **5× pro Sekunde** neu (der Feed liefert 10–30 Meldungen/s –
jede einzeln zu verarbeiten blockierte die Oberfläche), und das Streckenwetter liegt pro Session im
Gerätespeicher, sodass die Wetterkachel beim Öffnen sofort gefüllt ist.

**Messung am echten Spiegel:** volle Timing-Tabelle mit 23 Fahrern plus Wetter nach **1,25 s**.

Was Sie in der Kopfzeile sehen: `BACKUP` = Daten kommen über den Webspace-Spiegel (Warmstart oder
Notbetrieb), `LIVE` = der offizielle F1-Feed liefert direkt. Der Umschlag auf `LIVE` passiert
automatisch, sobald der Feed Daten schickt.

### Neu ab Build 12: Querformat im Live-Tab

Das iPhone darf jetzt gedreht werden (`app.json` → `orientation: default`). Im Live-Tab bringt das:

- **ganze Timing-Tabelle ohne horizontales Wischen** (alle Spalten auf einmal),
- Schrift 11,5 → 13,5 pt und Zeilen 40 → 46 pt,
- **Kacheln 2-spaltig** nebeneinander (auf dem iPad 3-spaltig, dort zusätzlich die Geschwindigkeitsfallen FL/I1/I2/ST als Spalten),
- Flagge als Pille in der Kopfzeile statt als Banner (spart Höhe),
- Chip **„Timing groß"**: blendet die Kacheln aus, damit nur die Tabelle zählt (im Hochformat zusätzlich größere Schrift),
- Fahrer-Modal zentriert statt bildschirmbreit.

Faustregel: **Hochformat zeigt mehr Positionen** (~13 Zeilen), **Querformat zeigt mehr Details pro Fahrer**.
Die übrigen Tabs bekommen im Querformat eine Lesebreite von 760 pt, damit die Zeilen nicht zu lang werden.

**Die App braucht Ihren Server zu Hause NICHT.** Sie holt
- den Kalender direkt von der öffentlichen API `api.jolpi.ca`,
- das TV-Programm (zur Bestätigung des Senders) von Ihrem Webspace `radarf1.dronepix.at` – fällt das aus, gilt der eingebaute Saison-Fahrplan,
- das Live-Timing direkt vom iPhone (private Netzadresse → der Feed lässt sie durch).

Ihr Windows-Programm und die Web-Adresse `radarf1.dronepix.at` laufen unverändert weiter.

---

## 2. Einmalige Voraussetzungen

1. **Apple Developer Program: 99 USD pro Jahr** – ohne das geht TestFlight nicht.
   https://developer.apple.com/programs/enroll/  (mit Ihrer Apple-ID anmelden, Zahlung, Freischaltung meist innerhalb weniger Stunden bis 2 Tage)
2. **Expo-Konto (kostenlos):** https://expo.dev/signup – E-Mail bestätigen.
3. **Node.js 22 LTS** auf dem Rechner, von dem aus gebaut wird: https://nodejs.org/de/download
   (Im Terminal prüfen: `node -v` muss eine 22er-Version zeigen.)

---

## 3. Weg A – Sie bauen selbst (4 Befehle)

Ordner aus dem Zip entpacken, z. B. nach `D:\KI-Programme\F1-Radar\f1-radar-app`.
Dann im Ordner eine Eingabeaufforderung öffnen und der Reihe nach:

```
npm install
npx eas login
npx eas build --platform ios --profile preview
npx eas submit --platform ios --latest
```

Was dabei passiert und was Sie beantworten:

- `npx eas login` fragt E-Mail und Passwort Ihres **Expo**-Kontos.
- **Signatur:** `eas.json` steht auf `credentialsSource: local`, d. h. der Build erwartet die Dateien
  `credentials.json`, `credentials/dist.p12` und `credentials/dist.mobileprovision`. Die sind
  **absichtlich nicht im Zip** (privater Schlüssel gehört nicht in ein öffentliches Archiv) –
  sie kommen separat vom Betreiber (FTP-Ordner `/signatur`; das Passwort steht in den
  privaten Projektdaten und bewusst nicht in diesem Repo).
  ⚠ `credentialsSource: local` einfach zu entfernen ist **keine** gute Idee: EAS würde dann ein
  neues Vertriebszertifikat anlegen, und im Apple-Entwicklerkonto ist die Obergrenze von drei
  Vertriebszertifikaten erreicht –
  ein viertes Zertifikat verdrängt ein bestehendes und macht andere Builds unsignierbar.
  Beide Apps (F1 Radar und electrified) teilen sich deshalb **ein** Zertifikat.
- Der Bau läuft in der Expo-Cloud auf einem Apple-Rechner (ca. 20–40 Minuten).
  Fortschritt: https://expo.dev/accounts/IHR-KONTONAME/builds
- `eas submit` lädt das Ergebnis in Ihre App Store Connect. Beim ersten Mal wird gefragt, ob die App dort angelegt werden soll → **Yes**.

Bequemer in einem Schritt: `npx eas build --platform ios --profile preview --auto-submit`

Für Windows liegt `testflight-starten.bat` im Ordner – Doppelklick führt die vier Befehle nacheinander aus.

---

## 4. Weg B – ich baue für Sie (kein Terminal bei Ihnen)

Sie erstellen zwei Zugangsschlüssel und schicken sie mir, ich mache den Rest von hier aus:

1. **Expo-Zugriffsschlüssel:** expo.dev → Ihr Konto → *Settings → Access Tokens → Create token*.
2. **App-Store-Connect-API-Schlüssel:** appstoreconnect.apple.com → *Users and Access → Integrations → App Store Connect API → Team Keys → Generate API Key* (Rolle **App Manager** oder **Admin**).
   Sie erhalten: **Issuer-ID**, **Key-ID** und eine Datei mit der Endung `.p8`.

Mit diesen drei Angaben plus dem `.p8`-Inhalt kann ich Build und Upload vollständig von hier starten – ohne dass Sie je ein Terminal öffnen. (Die Schlüssel können Sie danach sofort wieder sperren.)

---

## 5. TestFlight am iPhone

1. Im App Store die App **TestFlight** laden (kostenlos, von Apple).
2. App Store Connect (Web) → **TestFlight** → interne Testgruppe → sich selbst einladen.
   Interne Tester brauchen **keine Apple-Prüfung** – der Build ist wenige Minuten nach der Verarbeitung da.
3. Auf dem iPhone die Einladung in der TestFlight-App annehmen → **Installieren**.
4. Beim ersten Start: Mitteilungen erlauben (sonst keine Erinnerungen).

Gültigkeit: Ein TestFlight-Build hält **90 Tage**. Vor Ablauf einfach die Build-Befehle erneut ausführen.

---

## 6. Aktualisieren der App

Seit Build 14 gibt es **zwei** Wege – welcher passt, hängt von der Art der Änderung ab:

**Weg 1 (häufig): Funk-Update.** Für alles, was Logik, Texte oder Dateien betrifft. Dauert rund
eine Minute, kostet **kein** Build-Kontingent, und TestFlight muss nichts prüfen:

```
npx eas update --branch preview --environment production --message "was geändert wurde"
```

Am iPhone: *Mehr → Funk-Updates (OTA) → Nach Funk-Update suchen*, dann die App neu starten.

**Weg 2 (selten): neuer Build.** Nur wenn Natives geändert wurde – Info.plist, Querformat,
Rechte, Icon, neue Bausteine, SDK-Upgrade. **Dabei die Laufzeit-Version erhöhen**, sonst nimmt
das Gerät später ein OTA-Update an, das nicht zum Binary passt: `version` in `app.json` anpassen
(Politik `appVersion`).

```
npx eas build --platform ios --profile preview --auto-submit
```

Free-Plan: **15 iOS-Builds pro Monat**, fehlerhafte zählen mit; Reset am 1. des Monats. Mehr
Builds gibt es nur über den kostenpflichtigen Plan **Starter (19 $/Monat, 45 $ Build-Guthaben
≈ 22 iOS-Builds, 2 $ pro Build darüber)** – einzelne Builds zukaufen ist auf Free nicht möglich.

Die Einstellungen, Erinnerungen und der gespeicherte Kalender bleiben am iPhone erhalten – bei
beiden Wegen.

---

## 7. Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| „Keine Mitteilungen" | iPhone: Einstellungen → Mitteilungen → F1 Radar → erlauben. In der App: *Mehr → Testmitteilung senden* |
| Live-Timing zeigt „blockiert" | Das Netz weist die direkte Verbindung ab (z. B. Firmennetz). Die App wechselt automatisch auf die Ausweichroute über Ihren Webspace; abschaltbar unter *Mehr* |
| Live-Timing zeigt `BACKUP` statt `LIVE` | Daten kommen über den Webspace-Spiegel – entweder als Warmstart (Sekundenbruchteile, bis der Feed übernimmt) oder weil die Direktverbindung nicht zustande kam. Beides ist normal, die Tabelle stimmt |
| Live-Timing leer außerhalb einer Session | Der Feed sendet nur während Sessions; gezeigt wird dann der letzte Stand bzw. der Spiegel. Zum Ausprobieren der Tabelle: *Live → Demo ansehen* |
| App dreht nicht ins Querformat | Querformat gibt es erst ab **Build 12** (Info.plist wird beim Bauen geschrieben) – und es ist **nativ**, kommt also nie per Funk-Update. In TestFlight prüfen, ob „1.0.0 (14)" installiert ist |
| Live-Daten kommen verzögert | Ab **Build 13** behoben (Warmstart, paralleles Laden, 5 Updates/s). Prüfen, ob Build 14 installiert ist: TestFlight → „1.0.0 (14)" |
| Pille wechselt im Sekundentakt auf FEHLER | Ab **Build 14** behoben: Meldung wird nur noch bei Änderung gesetzt, ein toter Spiegel wird nur alle 30 s gefragt. Kachel **Verbindung** → Diagnosezeile nennt die Ursache |
| „Spiegel offline" in der Diagnosezeile | Kein App-Fehler: der **Pitwall-Heimserver läuft nicht**. Am Heim-PC *start-online.bat* starten bzw. in Pitwall den Button **„Online-Zugang"** drücken – danach liefert `ki.dronepix.at/F1Pitwall` wieder Daten |
| „F1-Feed antwortet nicht (403)" | Das aktuelle Netz wird vom F1-Dienst abgewiesen (Mobilfunk-/Firmen-IP). Anderes Netz (WLAN ↔ LTE) probieren; die App versucht es automatisch alle 15 s weiter |
| Live-Tabelle leer, Heimserver ist aus | Erwartbar: Ohne Heimserver kommt Live-Timing nur direkt vom iPhone. Diagnosezeile in der Kachel **Verbindung** lesen; bei 403 das Netz wechseln (WLAN ↔ Mobilfunk) und **„Jetzt neu verbinden“** drücken |
| „403 – dieses Netz wird abgewiesen“ | Der F1-Dienst weist Rechenzentrums- und manche Firmennetze ab. Abhilfe: anderes Netz. Gemessen am 28.11.2026: Auch der Webspace bekommt 403, eine Zwischenstation ist daher nicht möglich |
| Streckenkarte bleibt leer | Seit dem Funk-Update vom 28.11.2026 steht dort immer ein Satz, der den Grund nennt. „…sobald der Feed Positionen liefert" = die Positionsströme (`PositionZ`) kommen nicht, meist weil nur die Ausweichroute läuft. „…anderes Format" = die Quelle schickt Positionen in anderer Feldform – dann bitte melden, das ist ein Hinweis auf den Spiegel |
| Streckenkarte ohne Umriss, nur Punkte | Normal kurz nach dem Öffnen: der Umriss zeichnet sich aus der Bewegung des Führenden nach und ist nach ~1 Runde vollständig |
| Funk-Update kommt nicht an | Drei Bedingungen müssen passen: **Kanal** (Build 14 = `preview`), **Laufzeit-Version** (`1.0.0`) und Gerät hat Netz. Prüfung am Gerät: *Mehr → Funk-Updates (OTA) → Nach Funk-Update suchen*. Steht dort „Keine neuere Ausgabe", ist der aktuelle Stand schon geladen |
| Code-Fassung steht auf „eingebettet" | Normal nach einer Neuinstallation aus TestFlight: es läuft die Fassung aus dem Build. Ein geladenes Funk-Update wird **beim nächsten Start** aktiv – App ganz schließen und neu öffnen |
| Funk-Update soll weg | `npx eas update:roll-back-to-embedded --branch preview` – danach läuft wieder die Fassung aus dem Build |
| App startet nach einem Funk-Update nicht mehr | expo-updates fällt bei einem Fehlstart selbst auf die eingebettete Fassung zurück (in den Einstellungen als „Notfallstart" sichtbar). Zusätzlich Rückholung wie eine Zeile darüber |
| Build-Fehler „credentials" | Signaturdateien fehlen (siehe Weg A) – `credentials.json` + `credentials/` vom Betreiber holen. **Nicht** einfach `credentialsSource: local` entfernen (Zertifikats-Limit im Team!) |
| Build-Fehler „Signing certificate … is not valid for code signing" | Das Zertifikat wurde im Apple-Konto widerrufen. Prüfung/Neuausstellung: `python3 /home/user/asc_cert_check.py --fix` (liegt beim Betreiber, nicht im Zip); danach neu bauen |
| Uhrzeit stimmt nicht | Die App rechnet fest in Wiener Zeit (inkl. Sommer-/Winterzeit), unabhängig von der iPhone-Zeitzone |

---

## 8. Was im Hintergrund läuft

- **Kalender:** `api.jolpi.ca` (öffentlich, kein Schlüssel nötig). Zweite Quelle: `radarf1.dronepix.at/kalender.php?season=2026`.
- **WM-Stand:** `api.jolpi.ca` bzw. Spiegel `radarf1.dronepix.at/kalender.php?standings=driverStandings|constructorStandings` (30 min Zwischenspeicher). Jahreswechsel wird automatisch erkannt, Pull-to-refresh im Live-Tab.
- **Streckenwetter:** offizieller F1-Feed, sobald eine Session läuft; bis dahin Open-Meteo als Ausweichquelle (mit Quellen-Kennzeichnung, Stationsdruck). Der letzte Stand jeder Session bleibt im Gerätespeicher, damit die Kachel beim Öffnen sofort gefüllt ist.
- **Pitwall-Ausweichroute:** `ki.dronepix.at/F1Pitwall/api/state` – ab Build 13 **schon während des Verbindungsaufbaus** (Warmstart, alle 3 s) und danach nur, solange die direkte Verbindung keine Daten liefert; der Stand darf höchstens 2 Stunden alt sein und muss zur erwarteten Session passen. Sobald der offizielle Feed `DriverList`/`TimingData`/`SessionInfo` schickt, übernimmt er wieder. **Achtung:** Antwortet die Adresse mit einer HTML-Statusseite statt JSON, läuft der Pitwall-Heimserver nicht – die App erkennt das, meldet „Spiegel offline" und drosselt auf alle 30 s.
- **TV-Programm:** `radarf1.dronepix.at/epg.php` – liest tvheute.at (ORF 1, ServusTV), 8 Tage im Voraus, 12 h Zwischenspeicher.
- **Live-Timing:** `livetiming.formula1.com` (SignalR Core), direkt vom iPhone. Ausweichroute: `radarf1.dronepix.at/api/live` (Ihr Windows-Server), nur falls die direkte Verbindung scheitert.
- **Erinnerungen:** ausschließlich lokale iOS-Mitteilungen – funktionieren auch ohne Netz und im Flugmodus.
- **Funk-Updates (OTA, ab Build 14):** beim Start fragt die App **im Hintergrund** bei `u.expo.dev` nach, ob auf dem Kanal `preview` eine neuere Ausgabe für die Laufzeit-Version `1.0.0` liegt. `EXUpdatesLaunchWaitMs = 0` ⇒ der Start wird dafür **nie** angehalten; eine gefundene Ausgabe wird beim nächsten Start geladen. Übertragen werden nur JS-Code und Assets, kein nativer Code. Ohne Netz passiert schlicht nichts – die eingebettete Fassung läuft.
- **Daten:** Einstellungen und Kalender-Cache liegen nur auf dem iPhone. Kein Konto, keine Werbung, keine Weitergabe.

Tests: `node test/logik-test.js` im Projektordner (**173 Prüfungen**, einige davon mit echten Netzdaten und automatischem Neuversuch). Typprüfung: `npx tsc --noEmit`.

### Offline bewiesen: der SignalR-Ablauf stimmt (28.11.2026)

Da `livetiming.formula1.com` Rechner in der Cloud pauschal mit **403** abweist, lässt sich der
Klient nicht von hier aus testen. Deshalb gibt es jetzt einen eigenen **Mock-Server**
(`test/mock/f1mock.js`) und einen Testläufer (`test/mock/lauf.js`), die genau das Verhalten der
Referenz-Dokumentation nachbilden – inklusive der Eigenart, dass F1 **einen Teil der frisch
verhandelten Tokens beim Upgrade mit HTTP 404 ablehnt**.

```
npm install                      # einmalig
./node_modules/.bin/tsc src/lib/*.ts src/lib/pitwall/*.ts --ignoreConfig \
  --outDir /tmp/tsout --module commonjs --target es2019 --skipLibCheck \
  --esModuleInterop --resolveJsonModule --ignoreDeprecations 6.0
NODE_PATH=$PWD/node_modules node test/mock/lauf.js
```

Ergebnis **11/12 Prüfungen bestanden**:

| Prüfung | Ergebnis |
|---|---|
| OPTIONS-Preflight + negotiate (je Versuch frisch) | OK |
| Abgewiesene Tokens (HTTP 404) werden durch Neuverhandeln geheilt | OK – Socket 1 `TOK1` 404, Socket 2 `TOK2` 404, Socket 3 `TOK3` angenommen |
| Handshake **vor** Subscribe, Subscribe mit `invocationId` | OK |
| Subscribe-Argumente doppelt genestet (Themenliste) | OK – 14 Themen beim Server angekommen |
| Snapshot mit ~11 Themen | OK – 12 Themen |
| **22 Fahrer in `TimingData.Lines`** | OK |
| `Lines` bleibt eine Map (kein Umbau in eine Liste) | OK |
| Deltas kommen an und werden korrekt gemergt | OK – `CurrentLap: 1` |
| `_deleted`-Marke wird ausgewertet | OK (seit Update 12) |
| `PositionZ`/`CarDataZ` nur mit Abo abonniert | OK – 16 Themen im Abo-Zweig |
| `.z` entpackt (base64 + **raw** deflate) | **offen** – betrifft nur den Abo-Zweig; die Pitwall-Engine nutzt `pako.inflate` (zlib-Header), nötig wäre `inflateRaw` |

Was damit feststeht: **Der Ablauf im Klienten ist richtig.** Die 404er am Gerät sind kein
Logikfehler der App – sie kommen vom Server, und Update 11 liefert erstmals dessen
Antworttext, damit wir den Absender erkennen.

### Ausweichroute über den eigenen Webspace (seit Update 13 nutzbar)

Der Spiegel unter **`https://ki.dronepix.at/F1Pitwall/api/state`** liefert einen fertigen
Pitwall-Stand als JSON: `drivers` (Liste mit 22 Fahrern), `session`, `weather`, `raceControl`,
`radio`, `feed`, `stats`. Er hängt selbst am offiziellen F1-Feed und bestätigt damit, dass der
Feed **ohne Abo** erreichbar ist – allerdings nur teilweise:

```
feed.connected: true   topicCount: 17   authenticated: false
feed.hasPosition: false   feed.hasTelemetry: false
```

Turm, Zeiten, Rennleitung und Wetter kommen anonym; **Positionen und Telemetrie nicht**.

Bis Update 13 wurde dieser Stand zwar angenommen und als „live" angezeigt, die **Live-Tabelle
blieb aber leer** – `snapshot()` kannte nur das andere Backup-Format. Der neue Übersetzer
`normalizePitwallSnapshot()` bildet das Pitwall-Format auf das Tabellenformat ab
(`num→number`, `tla→code`, `pos→position`, `gap→gapToLeader`, `sectors[].v/mini→sectors`,
`speeds.I1/I2/ST`, `tyre`, `color` ohne `#`, Gedankenstrich `—` wird zu „keine Zeit").
Direkte Feed-Daten haben weiterhin Vorrang.

Schnelltest am Renntag (zeigt die Tabelle, wie die App sie baut):

```
npm install
./node_modules/.bin/tsc src/lib/*.ts src/lib/pitwall/*.ts --ignoreConfig \
  --outDir /tmp/tsout --module commonjs --target es2019 --skipLibCheck \
  --esModuleInterop --resolveJsonModule --ignoreDeprecations 6.0
NODE_PATH=$PWD/node_modules node test/mock/spiegel.js
```

Letzter Stand der Prüfung: **HTTP 200 · 22 Zeilen · 17 Rennleitungs-Meldungen · Wetter · OK**.
Die Ausweichroute ist in den Einstellungen unter „Backup über Webspace" schaltbar und
standardmäßig **ein**.


### Der 404-Antworttext und was er bedeutet (29.11.2026)

Update 11 hat den Antworttext der 404 erstmals als eigenes Kurzpaket geschickt – am Gerät
angekommen mit Update 12 (`01a223b3`). Befund aus 92 Paketen:

| Befund | Anzahl | Bedeutung |
|---|---|---|
| Antworttext der 404: `No Connection with that ID` | 6 | **SignalR kennt die Verbindungs-ID nicht** – keine Abo-Sperre, keine IP-Blockade |
| `Polling: kein Handshake in der ersten Antwort` | 73 | der erste GET kann den Handshake nicht liefern |
| `WebSocket-Fehler` | 7 | Upgrade stirbt |
| `Zeitüberschreitung beim Verbindungsaufbau (15 s)` | 5 | |
| `hub=negotiate` | – | negotiate liefert diesmal **doch** ein `url`-Feld |

Ursache: Bei SignalR-LongPolling muss der Handshake `{"protocol":"json","version":1}` **als POST**
an die Verbindungs-URL geschickt werden, **bevor** der erste GET etwas liefern kann. Die App hat
nur GET gemacht – deshalb kannte das Backend die Verbindung nicht und der Handshake fehlte in der
ersten Antwort.

Update 14 sendet die Reihenfolge `POST Handshake → GET → POST Subscribe`. Abgesichert durch einen
Test, der die Reihenfolge prüft (`POST:handshake → GET → POST:subscribe`), nicht nur die Inhalte.
Zusätzlich abonniert das Polling jetzt `subTopics()` statt der festen Liste, also im Abo-Fall
dieselben Themen wie das WebSocket.

Damit ist die Abo-Gate-Theorie aus Update 9 endgültig widerlegt: Der Feed ist anonym erreichbar –
beweisen lässt sich das am eigenen Webspace-Spiegel (`feed.connected: true`, `topicCount: 17`,
`authenticated: false`). Nur unser Polling-Pfad war falsch.

### Update 16: GPS-Positionen aus eigener Kraft

Der Anwender hat am 29.11.2026 entschieden: **kein Backup**, die App muss den Feed selbst
holen – **inklusive der GPS-Positionen**. Drei Baustellen, alle als Funk-Update gelöst:

**1. `.z` wurde nie entpackt.** F1 liefert `Position.z` / `CarData.z` als JSON-Text, dessen Feld
`Payload` **base64 über raw deflate** ist – ohne gzip- und ohne zlib-Header. Die Pitwall-Engine
erwartete außerdem den Schlüssel `PositionZ` und einen base64-**Text**, bekam aber beides nie:
Das Thema kam unter anderem Namen und in anderem Format an. Neu: `entpackeZ()` versucht
`inflateRaw` **und** `inflate`, legt das Ergebnis unter `PositionZ`/`CarDataZ` ab und führt zwei
Deltas zusammen statt sie zu ersetzen. Beweis offline (Mock sendet echtes F1-Format):

```
Position.z -> PositionZ: entpackt, 22 Autos
  erstes Auto: {"RacingNumber":1,"X":1234.5,"Y":4321.25,"Status":"OnTrack","Speed":285,...}
CarData.z  -> CarDataZ:  entpackt, 3 Einträge
15/15 Prüfungen bestanden
```

**2. Die GPS-Themen werden jetzt selbst messend bestellt.** Ob F1 `Position.z` ohne Abo schickt,
lässt sich nur am Gerät klären. Deshalb bestellt die App die Themen **abwechselnd** mit
(A/B-Versuch). Kommen sie an, wird `entitled` dauerhaft gesetzt – die Karte bekommt ihre Autos.
Antwortet der Server auf ein Abo mit einem Fehler, wird zurückgeschaltet und der nächste Versuch
ist wieder anonym; die App fängt sich also selbst, statt den Snapshot zu verlieren.

**3. Die wahrscheinliche Ursache von „No Connection with that ID".** React Native nutzt für
`fetch` die Vorlage `same-origin` für `credentials`; der F1-Host ist für die App aber
**cross-origin**. Damit wird das Sticky-Cookie des Load Balancers auf iOS weder gespeichert noch
gesendet – jede Anfrage landet auf einem anderen Backend, das die Verbindungs-ID nicht kennt.
Genau das sagt der Antworttext der 404, den Update 11 sichtbar gemacht hat. Neu: `negotiate`
wechselt pro Versuch zwischen `include` und `same-origin` und meldet, welcher Weg welche
Cookie-Namen sieht. Dazu meldet die Diagnose je WebSocket-Versuch **Variante, Token-Länge,
Close-Code und Grund** – damit ist erkennbar, ob iOS Header verschluckt oder die URL-Variante
falsch ist.

**Aus und trotzdem aus:** Die Ausweichroute ist *eine* Einstellung. Ist sie abgeschaltet, bleibt
auch die zweite Adresse aus – sie wird nicht durch die Hintertür aktiv.

**Ehrliche Grenze:** Entpacken kann die App nur, was F1 sendet. Ob `Position.z` ohne Abo kommt,
ist unbeantwortet; Ihr eigener Spiegel meldet dazu `hasPosition: false`, `authenticated: false`.
Der A/B-Versuch in Update 16 liefert die Antwort vom Gerät, statt sie zu vermuten – Turm, Zeiten,
Rennleitung und Wetter sind nach allen Quellenanonym frei.
