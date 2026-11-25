# F1 Race Radar – Anleitung für TestFlight (iPhone)

Stand: 25.11.2026 · App-Version 1.0.0 · Expo SDK 58 · geprüft mit 33 automatischen Tests

---

## 1. Was die App kann

| Bereich | Funktion |
|---|---|
| **Übersicht** | Countdown zur nächsten Session, kommende Rennwochenenden, Sender (ORF 1 / ServusTV) |
| **Termine** | Alle Sessions der Saison (Trainings, Qualifying, Sprint, Rennen) mit Suche und Filter |
| **Erinnerungen** | Lokale iOS-Mitteilungen: Rennen −30 min, Qualifying −10 min, Sprint −15 min. Trainings nur in der Liste |
| **Live-Timing** | Direkte Verbindung vom iPhone zum offiziellen F1-Feed: Positionen 1–22, Abstände, Sektoren, Reifen, Rennleitung, Team-Funk |
| **Einstellungen** | Vorlaufzeiten, Senderfilter, Testmitteilung, Status |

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
- Der erste Build fragt, ob Zertifikat und Provisioning-Profil automatisch erstellt werden sollen → **Yes**.
  Es erscheint einmalig ein Fenster/eine Eingabe für Ihre **Apple-ID** (inkl. 2-Faktor-Code vom iPhone).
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
| Build-Fehler „credentials" | `npx eas credentials` ausführen und Zertifikate neu erzeugen lassen |
| Uhrzeit stimmt nicht | Die App rechnet fest in Wiener Zeit (inkl. Sommer-/Winterzeit), unabhängig von der iPhone-Zeitzone |

---

## 8. Was im Hintergrund läuft

- **Kalender:** `api.jolpi.ca` (öffentlich, kein Schlüssel nötig). Zweite Quelle: `radarf1.dronepix.at/kalender.php`.
- **TV-Programm:** `radarf1.dronepix.at/epg.php` – liest tvheute.at (ORF 1, ServusTV), 8 Tage im Voraus, 12 h Zwischenspeicher.
- **Live-Timing:** `livetiming.formula1.com` (SignalR Core), direkt vom iPhone. Ausweichroute: `radarf1.dronepix.at/api/live` (Ihr Windows-Server), nur falls die direkte Verbindung scheitert.
- **Erinnerungen:** ausschließlich lokale iOS-Mitteilungen – funktionieren auch ohne Netz und im Flugmodus.
- **Daten:** Einstellungen und Kalender-Cache liegen nur auf dem iPhone. Kein Konto, keine Werbung, keine Weitergabe.

Tests: `node test/logik-test.js` im Projektordner (33 Prüfungen, davon 4 mit echten Netzdaten).
