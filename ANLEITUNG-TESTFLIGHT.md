# TestFlight — Stand und was noch geht

Stand **05.12.2026, 19:0x Wiener Zeit**, über die App-Store-Connect-API **gemessen**
(nicht aus dem Gedächtnis). Diese Datei hieß früher „Anleitung" und beschrieb, wie man
mit `eas build` und `eas submit` einen Bau hochlädt. **Dieser Weg ist tot**: Expo ist
per Direktive des Auftraggebers verboten (siehe `AGENTS.md`, Regel 1), alle
Zugangsdaten sind gelöscht. Deshalb steht hier jetzt, was **ist** — und was ein Tester
bekommt.

## 1. Was in App Store Connect liegt

| Was | Wert (gemessen 05.12.2026) |
|---|---|
| App | **F1 Race Radar** · `at.dronepix.f1radar` · ASC-App `6839352062` |
| Version im Store | `1.0` · Zustand **`PREPARE_FOR_SUBMISSION`** (nie eingereicht) |
| Bauten in TestFlight | **9** (14, 13, 12, 11, 9, 8, 7, 5, 4) |
| **Neuester gültiger Bau** | **Build 14** · `75a824be-a50c-4667-80a4-255950cc25bb` |
| Build 14 Verarbeitung | **`VALID`** |
| Build 14 hochgeladen | 27.11.2026 |
| **Build 14 läuft ab** | **25.02.2027** (TestFlight-Bauten gelten 90 Tage) |
| Build 14 Mindest-iOS | **16.4** |
| Export-Kryptographie | `usesNonExemptEncryption: false` (Meldung entfällt damit) |
| Beta-Gruppe **intern** | „Internes Team" · `85a93820-d5ea-4377-bc31-f32ffa5552f4` · Bauten 14, 13, 12, 11, 9, 8, 7, 5, 4 |
| Beta-Gruppe **extern** | „Testrunde" · `d5b2774c-3f12-4301-8306-dbd4e695fa3f` · Bau 14 zugeordnet |
| Öffentlicher Einladungslink | `https://testflight.apple.com/join/5fK5bx28` · `publicLinkEnabled: true` |
| **Beta-App-Prüfung** | **nie eingereicht** — `GET /v1/apps/6839352062/betaAppReviewSubmission` ⇒ **404** |
| Hinterlegte Tester | **4 Einträge, alle `marionews@gmx.at`** (Kontoinhaber), keiner eingeladen |

## 2. Warum der öffentliche Link nichts tut

Der Link existiert und ist aktiviert, aber Apple zeigt jedem, der ihn öffnet:
*„This beta isn't accepting any new testers right now."* Gemessen am 05.12.2026 mit
einem iPhone-Browser: HTTP 200, 39.018 B, genau dieser Satz. **Ursache:** Für externe
Tester muss der Bau zuerst die **Beta-App-Prüfung** bestehen — und die wurde nie
eingereicht (Zeile „Beta-App-Prüfung" oben). Ohne diese Prüfung bleibt der Link tot,
egal wie oft man ihn verschickt.

## 3. Die zwei Wege, einem Tester Zugang zu geben

**Weg A — interner Tester (sofort, ohne Prüfung).**
Interne Tester sind App-Store-Connect-**Benutzer** des Teams (bis 100). Nötig sind:
1. Apple-ID (E-Mail) des Testers,
2. in App Store Connect unter *Users and Access* als Benutzer anlegen (Rolle z. B.
   `Developer` — Achtung: der Tester bekommt damit Zugang zum Konto, nicht nur zur App),
3. der Gruppe „Internes Team" zuordnen,
4. Tester installiert TestFlight und nimmt die Einladung an ⇒ **Build 14 ist sofort da**.

**Weg B — externer Tester (ohne Kontozugang, aber mit Wartezeit).**
1. Beta-App-Prüfung für Build 14 einreichen (Kontaktangaben, Feedback-E-Mail,
   ggf. Demo-Zugang; Export-Kryptographie ist bereits `false`),
2. Apple-Prüfung abwarten — üblicherweise 1–2 Tage,
3. danach funktioniert der öffentliche Link `5fK5bx28` für bis zu 10.000 Tester, **oder**
   man lädt per E-Mail in die Gruppe „Testrunde" ein.

Beide Wege brauchen eine **ausdrückliche Freigabe** des Auftraggebers, weil sie ins
Apple-Konto eingreifen (Benutzer anlegen / Prüfung einreichen).

## 4. Ehrliche Einschränkung: was der Tester bekommt

**Build 14 ist der Stand vom 27.11.2026.** Die Reparatur der Flaggen-Töne und
-Mitteilungen (drei Fehler, behoben am 05.12.2026 in Commit `c1a2ea0`, Prüfstand
208/208) ist in diesem Bau **nicht** enthalten. Sie liegt als Funk-Update `01a246c0`
auf dem Update-Server — aber Funk-Updates sind Teil des verbotenen Expo-Wegs.
**Ein Tester bekommt also die App mit dem bekannten Ton-Fehler**, solange nicht
entweder (a) das Funk-Update geladen wird oder (b) ein neuer Bau entsteht. Ein neuer
Bau ist ohne Expo nur mit einem Apple-Rechner und Xcode möglich — beides steht in
diesem Projekt nicht zur Verfügung (dieser Arbeitsbereich ist Linux, kein `xcodebuild`,
kein `codesign`, kein `ideviceinstaller`).

**Zweite Einschränkung:** Live-Daten kommen nicht direkt vom Formel-1-Feed aufs iPhone
(HTTP 401 von der CloudFront-Randstufe, am Gerät belegt). Die App läuft im
**Backup-Betrieb** gegen den Spiegel-Rechner des Auftraggebers. Damit ein Tester
überhaupt Live-Daten sieht, muss dieser Rechner eingeschaltet und der Tunnel
verbunden sein. Kalender, Termine, WM-Stand, Wetter und Demo-Modus laufen unabhängig
davon.

## 5. Was nicht mehr in dieser Datei steht — und warum

Die frühere Fassung (36.946 B) enthielt vier `eas build`-, drei `eas submit`- und fünf
`eas update`-Anweisungen sowie einen Doppelklick-Starter `testflight-starten.bat`.
Beides ist entfernt: Anweisungen, die gegen die oberste Direktive verstoßen, dürfen
nicht im Repo stehen — auch nicht „nur zur Dokumentation". Der alte Text bleibt in der
Git-Historie nachlesbar (`git log -- ANLEITUNG-TESTFLIGHT.md`).
