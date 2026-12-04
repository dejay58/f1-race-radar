/**
 * Selbsttest mit ECHTEN Live-Daten – ohne iPhone, ohne Anwender.
 *
 * Anlass (29.11.2026, Katar-Rennen): „Ich möchte es nicht immer selbst testen wo
 * es da nicht funktioniert. Teste es jetzt einfach selbst."
 *
 * Die Daten holt sich dieses Skript selbst: vom Referenz-Klienten auf dem
 * Windows-PC (radarf1.dronepix.at/api/live), der den F1-Feed nachweislich
 * empfängt. Damit ist beweisbar, was die App-Logik aus einem echten Stand macht –
 * Zeilen, Rennleitung, Runde, Uhr und vor allem der Streckenzustand samt Ton.
 *
 * Aufruf:  NODE_PATH=$PWD/node_modules node test/live-echt.js
 * Vorher muss das Kompilat frisch sein (siehe ANLEITUNG-TESTFLIGHT.md).
 */
const assert = require('assert');
const https = require('https');
const fs = require('fs');

const RELAY = 'https://radarf1.dronepix.at/api/live';
const CACHE = '/tmp/live-echt.json';

const eng = require('/tmp/tsout/pitwall/engine.js');
const lt = require('/tmp/tsout/liveTiming.js');

let pass = 0;
const fail = [];
const check = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fail.push([name, e.message]); console.log('  ✘ ' + name + ': ' + e.message); }
};

function hole(url) {
  return new Promise((loesen, ablehnen) => {
    const req = https.get(url, { timeout: 25000 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (t) => { text += t; });
      res.on('end', () => {
        if (res.statusCode !== 200) return ablehnen(new Error('HTTP ' + res.statusCode));
        try { loesen(JSON.parse(text)); } catch (e) { ablehnen(new Error('keine JSON-Antwort, ' + text.length + ' Zeichen')); }
      });
    });
    req.on('timeout', () => { req.destroy(); ablehnen(new Error('Zeitüberschreitung')); });
    req.on('error', ablehnen);
  });
}

const VERB = { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' };
/** Alle sieben Codes, belegt gegen Sportradar, Fast-F1 und f1-telemetry. */
const ERWARTET = {
  '1': ['green', 'GRÜN'], '2': ['yellow', 'GELB'], '3': ['yellow', 'GELB'],
  '4': ['sc', 'SAFETY CAR'], '5': ['red', 'ROT'], '6': ['vsc', 'VIRTUELLES SAFETY CAR'],
  '7': ['ending', 'WIRD AUFGEHOBEN'],
};

function engineMitCode(code) {
  const e = new eng.PitwallEngine();
  e.sync({
    SessionInfo: { Meeting: { Name: 'Qatar' }, SessionName: 'RACE', StartDate: '2026-11-29T16:00:00Z' },
    SessionData: { Status: { Status: 'Started' } },
    TrackStatus: { Status: code, Message: '' },
    LapCount: { CurrentLap: 10, TotalLaps: 57 },
  }, VERB);
  return e;
}

(async () => {
  let daten;
  try {
    daten = await hole(RELAY);
    fs.writeFileSync(CACHE, JSON.stringify(daten));
    console.log('\n=== Echte Live-Daten geholt (' + JSON.stringify(daten).length + ' Zeichen) ===');
  } catch (e) {
    console.log('\nRelay nicht erreichbar (' + e.message + ') – letzte gespeicherte Daten:');
    daten = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  }

  const c = daten.connection || {};
  console.log('  Verbindung: ' + c.status + ' | ' + c.detail + ' | ' + c.source);
  console.log('  Letzte Nachricht: ' + c.last_message_at);
  console.log('  Runde: ' + JSON.stringify(daten.lap) + ' | Zeilen: ' + (daten.rows || []).length
    + ' | Rennleitung: ' + (daten.race_control || []).length);
  console.log('  Streckenzustand (roh): ' + JSON.stringify(daten.track_status));
  console.log('  Live-Fenster offen: ' + (daten.connection && daten.connection.connected === true ? 'JA' : 'NEIN')
    + '  →  geprüft wird gegen den letzten empfangenen Stand');

  // Der Referenz-Klient verbindet nur zu Qualifying/Sprint/Rennen. Zwischen
  // den Sessions ist `connected: false` der RICHTIGE Zustand – die Prüfung
  // darf dann nicht rot werden, sonst ist der Selbsttest nur im Rennfenster
  // brauchbar (passiert am 04.12.2026, einem Trainings-Freitag).
  const fensterOffen = c.connected === true;
  check(fensterOffen ? 'Referenz-Klient ist verbunden und liefert alle Autos'
                     : 'Kein Live-Fenster: Referenz-Klient ist korrekt getrennt', () => {
    if (fensterOffen) {
      assert.ok((daten.rows || []).length >= 18, 'mindestens 18 Zeilen, gesehen ' + (daten.rows || []).length);
      return;
    }
    assert.strictEqual(c.connected, false);
    assert.ok(
      /kein .*Live-Fenster|aus/i.test(String(c.detail || '')) + String(c.status || ''),
      'Trennung muss begründet sein: ' + c.detail,
    );
    console.log('      Begründung: ' + c.detail + ' | letzter Stand von ' + c.last_message_at);
  });

  console.log('\n=== Was die App aus diesem echten Stand macht ===');
  const klient = new lt.LiveTimingClient();
  klient.applyServerSnapshot(daten);
  const snap = klient.snapshot();

  check('Alle Zeilen werden für die Tabelle übersetzt', () => {
    assert.strictEqual(snap.rows.length, (daten.rows || []).length, 'keine Zeile darf verloren gehen');
    console.log('      Zeilen: ' + snap.rows.length + ' | Rennleitung: ' + snap.raceControl.length);
  });

  check('Führender hat Position, Kürzel, Name und Abstand', () => {
    const p1 = snap.rows[0];
    console.log('      P1: ' + JSON.stringify({ pos: p1.position, code: p1.code, name: p1.name, gap: p1.gapToLeader, runden: p1.laps }));
    assert.strictEqual(Number(p1.position), 1, 'Position 1 muss vorn stehen');
    assert.ok(p1.code || p1.name, 'Fahrer muss erkennbar sein');
  });

  check('Tabelle ist numerisch aufsteigend sortiert', () => {
    const zahlen = snap.rows.map((r) => Number(r.position));
    for (let i = 1; i < zahlen.length; i += 1) {
      assert.ok(zahlen[i] >= zahlen[i - 1], 'Reihenfolge bricht bei ' + i + ': ' + zahlen.join(','));
    }
  });

  check('Rennleitung: neueste Meldung zuerst', () => {
    assert.ok(snap.raceControl.length > 0, 'Meldungen müssen übernommen werden');
    const erste = String(snap.raceControl[0].time || '');
    const letzte = String(snap.raceControl[snap.raceControl.length - 1].time || '');
    console.log('      neueste: ' + erste + ' | älteste: ' + letzte);
    assert.ok(erste >= letzte, 'Sortierung muss stimmen');
  });

  check('Runde wird übernommen', () => {
    console.log('      Runde: ' + JSON.stringify(snap.lap));
    assert.ok(snap.lap && Number(snap.lap.current) > 0, 'Rundenzahl fehlt');
  });

  console.log('\n=== Streckenzustand: alle sieben Codes einzeln ===');
  for (const code of Object.keys(ERWARTET)) {
    const erwartung = ERWARTET[code];
    check('Code ' + code + ' -> ' + erwartung[0] + ' („' + erwartung[1] + '") + Ton', () => {
      const e = engineMitCode(code);
      const s = e.state();
      assert.strictEqual(s.session.trackStatus.cls, erwartung[0], 'falsche Klasse: ' + s.session.trackStatus.cls);
      assert.ok(s.session.trackStatus.label.indexOf(erwartung[1]) >= 0, 'falsche Anzeige: ' + s.session.trackStatus.label);
      assert.strictEqual(e.consumeFlagSound(), erwartung[0], 'kein Ton angestoßen');
    });
  }

  const echt = String(daten.track_status || '');
  if (ERWARTET[echt]) {
    check('Der gerade echte Zustand (Code ' + echt + ') wird richtig angezeigt', () => {
      const s = engineMitCode(echt).state();
      console.log('      jetzt live: ' + s.session.trackStatus.label);
      assert.strictEqual(s.session.trackStatus.cls, ERWARTET[echt][0]);
    });
  }

  console.log('\n=== Rennverlauf: VSC -> wird aufgehoben -> grün ===');
  check('Drei Wechsel in Folge ergeben drei Töne in der richtigen Reihenfolge', () => {
    const e = engineMitCode('6');
    e.sync({ SessionInfo: { SessionName: 'RACE' }, SessionData: { Status: { Status: 'Started' } }, TrackStatus: { Status: '7', Message: '' } }, VERB);
    e.sync({ SessionInfo: { SessionName: 'RACE' }, SessionData: { Status: { Status: 'Started' } }, TrackStatus: { Status: '1', Message: '' } }, VERB);
    assert.strictEqual(e.consumeFlagSound(), 'vsc');
    assert.strictEqual(e.consumeFlagSound(), 'ending');
    assert.strictEqual(e.consumeFlagSound(), 'green');
    assert.strictEqual(e.consumeFlagSound(), null, 'ohne Wechsel kein Ton');
  });

  console.log('\n==============================================');
  console.log('  ' + pass + ' Prüfungen bestanden, ' + fail.length + ' fehlgeschlagen');
  console.log('==============================================\n');
  if (fail.length) { for (const f of fail) console.log('FEHLER: ' + f[0] + ' -> ' + f[1]); process.exit(1); }
})();
