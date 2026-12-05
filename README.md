## Stand 05.12.2026

**Dieses Repo ist die einzige Quelle der Wahrheit** — gearbeitet wird ausschließlich
hier (Zweig `main`). **Es gibt keinen Auslieferungsweg mehr:** Expo-Bauten und
Funk-Updates sind per Direktive des Auftraggebers verboten, alle Zugangsdaten sind
gelöscht. Der Quellcode wird weiter gepflegt und geprüft, aber nirgends mehr gebaut.
Was auf einem iPhone läuft, ändert sich durch dieses Repo nicht mehr.

Regeln für jede Bearbeitung: **`AGENTS.md`**. TestFlight-Ist-Zustand:
**`ANLEITUNG-TESTFLIGHT.md`**.

# F1 Race Radar — iPhone-App

Formel-1-Begleiter für das iPhone: Rennkalender in **Wiener Zeit**, Erinnerungen
mit wählbarem Signalton, Live-Timing mit Pitwall-Ansicht, Streckenkarte,
WM-Stand und TV-Zuordnung (ORF 1 / ServusTV) für Österreich.

Die App läuft **autark** — ohne eigenen Server im Haushalt. Kalender, TV-Programm
und Wetter kommen aus öffentlichen Quellen, die Live-Daten sollen direkt vom
öffentlichen Formel-1-Feed bezogen werden.

## Was drin ist

| Bereich | Inhalt |
|---|---|
| **Übersicht** | Nächstes Rennwochenende, Countdown, WM-Stand (Fahrer und Teams) |
| **Termine** | Alle Sessions eines Wochenendes in Wiener Zeit, inkl. Sommer-/Winterzeit |
| **Live** | Numerische Live-Tabelle, Pitwall 1:1, Streckenkarte mit GPS-Punkten, Rennleitung, Teamfunk, Wetter |
| **Mehr** | Vorlaufzeiten, Senderfilter, Töne, Funk-Updates, Dauerbetrieb |

Ein paar Einzelheiten, die viel Prüfarbeit gekostet haben:

- **Wiener Zeit überall** — auch der Wechsel zwischen Sommer- und Winterzeit ist
  geprüft (`28.06.2026 13:00Z → 15:00 CEST`, `22.11.2026 04:00Z → 05:00 CET`).
- **Delta-Protokoll** — der F1-Feed sendet Änderungen, nicht Vollstände. Ein
  Marker `_deleted` entfernt Einträge; das wird **rekursiv** ausgewertet, sonst
  bleiben Geistereinträge in der Tabelle stehen.
- **GPS und Telemetrie** — die Themen `Position.z` und `CarData.z` sind
  base64 über **raw deflate** (kein gzip-, kein zlib-Vorspann). Die App entpackt
  mit `inflateRaw` und fällt auf `inflate` zurück.
- **Dauerbetrieb** — iOS friert JavaScript ein, sobald der Bildschirm ausgeht.
  Ohne `expo-keep-awake` stehen Live-Daten und Diagnose still, obwohl die App
  offen wirkt.
- **TV-Zuordnung** — eine Wiederholung desselben Rennens darf nie als
  Live-Übertragung gelten; die Rollen `live`, `preshow`, `analyse`, `replay`
  werden getrennt erkannt.

## Technik

Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript. Navigation und
Zustand sind bewusst ohne Zusatzbibliothek gebaut — weniger Abhängigkeiten,
weniger Fehlerquellen beim Bauen für TestFlight.

```
src/lib/          Kalender, Fernsehprogramm, Zeitrechnung, Live-Timing, Persistenz
src/lib/pitwall/  Auswertung des F1-Feeds: Tabelle, Karte, Strategie, Wetter
src/screens/      Übersicht · Termine · Live · Einstellungen
src/state/        gemeinsamer App-Zustand
test/             drei Testläufe (siehe unten)
```

## Prüfen

Drei Läufe, alle ohne iPhone:

```bash
npm install
npm run pruefung:alles     # alle drei Läufe + Typcheck in einem Zug

# einzeln:

# 1. Logik der App – 208 Prüfungen (Zeit, Kalender, Parser, Tabelle, Töne, Flaggen …)
node_modules/.bin/tsc src/lib/*.ts src/lib/pitwall/*.ts --ignoreConfig \
  --outDir /tmp/tsout --module commonjs --target es2019 --skipLibCheck \
  --esModuleInterop --resolveJsonModule --ignoreDeprecations 6.0
NODE_PATH=$PWD/node_modules node -e "require('$PWD/test/logik-test.js');"

# 2. Ganzer SignalR-Ablauf gegen einen eigenen Nachbau des F1-Feeds – 15 Prüfungen
NODE_PATH=$PWD/node_modules node test/mock/lauf.js

# 3. App-Logik gegen ECHTE Live-Daten – 15 Prüfungen
NODE_PATH=$PWD/node_modules node test/live-echt.js
```

Der dritte Lauf holt sich den Stand eines Referenz-Klienten und jagt ihn durch
die Auswertung der App: alle sieben Streckenzustände samt Signalton, Tabellen-
sortierung, Rennleitungs-Meldungen. Zwischen den Sessions ist „nicht verbunden"
dort der **richtige** Zustand — der Lauf wird dann nicht rot.

### Streckenzustand

Die Codes, wie F1 sie im Thema `TrackStatus` sendet (belegt gegen Sportradar
F1 Event Reference, Fast-F1-Doku und matteocelani/f1-telemetry):

| Code | Bedeutung | Signalton |
|---|---|---|
| 1 | Strecke frei | 2× aufsteigend |
| 2 / 3 | Gelb, neben / auf der Strecke | 2× hoch |
| 4 | Safety Car | 3× tief |
| 5 | **Rot**, Session unterbrochen | 5× Alarm |
| 6 | **Virtuelles Safety Car** | 4× Wechsel |
| 7 | VSC wird aufgehoben | 3× schnell aufsteigend |

Ein Signal kommt bei **jeder** Änderung, auch bei der Rückkehr auf Grün.

## Ehrlicher Stand der Live-Anbindung

Kalender, TV-Programm, WM-Stand, Wetter und Demo-Modus laufen. Die **direkte**
Live-Anbindung vom iPhone an `livetiming.formula1.com` steht noch nicht, und
das ist messbar eingegrenzt:

- Verhandeln klappt: der Hub antwortet, nennt
  `transports=[WebSockets|ServerSentEvents|LongPolling]`, liefert Token und
  die Lastverteiler-Kekse `AWSALB` / `AWSALBCORS`.
- Der WebSocket-Aufbau **mit** Kopfzeilen bricht sofort ab (`type=error`).
  iOS verwaltet `Cookie` und `Origin` selbst und macht die Anfrage mit einem
  manuell gesetzten Wert ungültig.
- **Ohne** Kopfzeilen kommt keine Antwort: Der Lastverteiler schickt die
  Anfrage auf einen anderen Rechner, der die ausgehandelte Verbindung nicht
  kennt.
- Long Polling antwortet durchgehend mit HTTP 404 `No Connection with that ID`
  — dieselbe Ursache.

Ein Referenz-Klient am Rechner (Python, `websockets` mit
`additional_headers`) bekommt denselben Feed zuverlässig. Der Unterschied ist
also nicht der Feed und nicht ein Abo, sondern dass React Native auf iOS keine
Kopfzeilen am WebSocket-Upgrade setzen darf. Funk-Updates dürfen den nativen
Teil der App nicht ändern — deshalb ist das erst mit einem eigenen nativen
Baustein lösbar.

## Diagnose

Die App kann ihren Verbindungszustand an eine Empfangsstation melden
(`src/lib/liveTiming.ts`, `diag()`). Sie ist **standardmäßig aus** und wird erst
im Live-Betrieb scharfgeschaltet. Verschickt werden Zustandszahlen, laufende
Nummer und Fehlerkürzel — **keine** Tokens, keine Kekswerte und seit dem
04.12.2026 **keine IP-Adresse** mehr. Ein offener Pub/Sub-Kanal als zweiter
Empfänger ist abgeschaltet: wer einen solchen Kanalnamen kennt, kann ihn
mitlesen und beliebig fluten.

Der Empfänger liegt auf einem Webspace und nimmt pro Minute nur eine begrenzte
Zahl Pakete an. Er schreibt mit einer Sperre über den ganzen Vorgang
(Lesen – Anhängen – Kürzen – Schreiben); ohne sie überschrieben sich
gleichzeitig eintreffende Pakete gegenseitig und die Auswertung war lückenhaft.

## Bewusst nicht in diesem Repo

Signatur-Material (`credentials.json`, `*.p12`, `*.mobileprovision`,
`*.p8`), Zugangsdaten zu Apple-, Expo- und Webspace-Konto sowie die privaten
Projektdaten. Die Git-Historie wurde mit `git filter-repo` bereinigt:
Zertifikate, Signaturanfragen und das Passwort des Signaturschlüssels sind aus
**allen** 58 Commits entfernt, nicht nur aus dem aktuellen Stand.

**Bauen ist verboten.** `eas.json` und `app.json` liegen unverändert im Repo, weil sie
zum eingefrorenen Stand gehören — ausgeführt wird daraus nichts mehr. Der Eintrag
`credentialsSource: local` hat einen Grund, der auch für die Zukunft gilt: EAS legte
sonst ein **neues** Vertriebszertifikat an, und Apple lässt höchstens drei zu. Ein
viertes verdrängt ein bestehendes und macht andere Bauten unsignierbar. Das vorhandene
Zertifikat `K4663UKGYZ` gilt bis 27.11.2027 und wird nicht angerührt.
