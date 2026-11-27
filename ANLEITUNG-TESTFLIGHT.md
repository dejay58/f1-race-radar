# F1 Race Radar – Anleitung für TestFlight (iPhone)

Stand: 27.11.2026 · App-Version 1.0.0 · **TestFlight-Build 12** · Expo SDK 58 · geprüft mit **123 automatischen Tests**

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
  sie kommen separat vom Betreiber (FTP-Ordner `/signatur`, Passwort `***Passwort-entfernt***`).
  ⚠ `credentialsSource: local` einfach zu entfernen ist **keine** gute Idee: EAS würde dann ein
  neues Vertriebszertifikat anlegen, und im Team `***Team-Kennung-entfernt***` ist die Obergrenze (3) erreicht –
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

Nach Änderungen am Quellcode oder für eine neue Saison:

```
npx eas build --platform ios --profile preview --auto-submit
```

Die Einstellungen, Erinnerungen und der gespeicherte Kalender bleiben am iPhone erhalten.

---

## 7. Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| „Keine Mitteilungen" | iPhone: Einstellungen → Mitteilungen → F1 Radar → erlauben. In der App: *Mehr → Testmitteilung senden* |
| Live-Timing zeigt „blockiert" | Das Netz weist die direkte Verbindung ab (z. B. Firmennetz). Die App wechselt automatisch auf die Ausweichroute über Ihren Webspace; abschaltbar unter *Mehr* |
| Live-Timing leer außerhalb einer Session | Normal – der Feed sendet nur während Sessions. Zum Ansehen der Tabelle: *Live → Demo ansehen* |
| App dreht nicht ins Querformat | Querformat gibt es erst ab **Build 12** (Info.plist wird beim Bauen geschrieben). In TestFlight prüfen, ob „1.0.0 (12)" installiert ist |
| Build-Fehler „credentials" | Signaturdateien fehlen (siehe Weg A) – `credentials.json` + `credentials/` vom Betreiber holen. **Nicht** einfach `credentialsSource: local` entfernen (Zertifikats-Limit im Team!) |
| Build-Fehler „Signing certificate … is not valid for code signing" | Das Zertifikat wurde im Apple-Konto widerrufen. Prüfung/Neuausstellung: `python3 /home/user/asc_cert_check.py --fix` (liegt beim Betreiber, nicht im Zip); danach neu bauen |
| Uhrzeit stimmt nicht | Die App rechnet fest in Wiener Zeit (inkl. Sommer-/Winterzeit), unabhängig von der iPhone-Zeitzone |

---

## 8. Was im Hintergrund läuft

- **Kalender:** `api.jolpi.ca` (öffentlich, kein Schlüssel nötig). Zweite Quelle: `radarf1.dronepix.at/kalender.php?season=2026`.
- **WM-Stand:** `api.jolpi.ca` bzw. Spiegel `radarf1.dronepix.at/kalender.php?standings=driverStandings|constructorStandings` (30 min Zwischenspeicher). Jahreswechsel wird automatisch erkannt, Pull-to-refresh im Live-Tab.
- **Streckenwetter:** offizieller F1-Feed, sobald eine Session läuft; bis dahin Open-Meteo als Ausweichquelle (mit Quellen-Kennzeichnung, Stationsdruck).
- **Pitwall-Ausweichroute:** `ki.dronepix.at/F1Pitwall/api/state` – nur wenn die direkte Verbindung scheitert **und** der Stand höchstens 2 Stunden alt ist.
- **TV-Programm:** `radarf1.dronepix.at/epg.php` – liest tvheute.at (ORF 1, ServusTV), 8 Tage im Voraus, 12 h Zwischenspeicher.
- **Live-Timing:** `livetiming.formula1.com` (SignalR Core), direkt vom iPhone. Ausweichroute: `radarf1.dronepix.at/api/live` (Ihr Windows-Server), nur falls die direkte Verbindung scheitert.
- **Erinnerungen:** ausschließlich lokale iOS-Mitteilungen – funktionieren auch ohne Netz und im Flugmodus.
- **Daten:** Einstellungen und Kalender-Cache liegen nur auf dem iPhone. Kein Konto, keine Werbung, keine Weitergabe.

Tests: `node test/logik-test.js` im Projektordner (**123 Prüfungen**, einige davon mit echten Netzdaten und automatischem Neuversuch). Typprüfung: `npx tsc --noEmit`.
