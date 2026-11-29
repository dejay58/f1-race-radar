/**
 * Prueft die Ausweichroute gegen den ECHTEN Webspace-Spiegel.
 *
 *   node test/mock/spiegel.js
 *
 * Holt ki.dronepix.at/F1Pitwall/api/state, gibt den Stand an den echten
 * Klienten und zeigt, was die Live-Tabelle daraus macht. Das ist der
 * Schnelltest fuer den Renntag: Wenn hier 22 Zeilen erscheinen, hat die App
 * Daten, selbst wenn der direkte F1-Feed nicht traegt.
 */
'use strict';

const SPIEGEL = 'https://ki.dronepix.at/F1Pitwall/api/state';
const lt = require('/tmp/tsout/liveTiming.js');

(async () => {
  const antwort = await fetch(SPIEGEL, {
    headers: { 'User-Agent': 'F1Radar/1.0', Accept: 'application/json' },
  });
  console.log('HTTP', antwort.status, 'von', SPIEGEL);
  if (!antwort.ok) process.exit(1);
  const snap = await antwort.json();

  const feed = snap.feed || {};
  const stats = snap.stats || {};
  console.log('\n--- Spiegel selbst ---');
  console.log('  Modus:            ' + snap.mode);
  console.log('  Feed verbunden:   ' + feed.connected + '  Themen: ' + feed.topicCount);
  console.log('  Abo-Token:        ' + feed.authenticated);
  console.log('  Positionen:       ' + feed.hasPosition + '   Telemetrie: ' + feed.hasTelemetry);
  console.log('  Letzte Daten:     ' + feed.lastData);
  console.log('  Datenalter:       ' + stats.dataAgeSec + ' s   Laufzeit: ' + stats.uptimeSec + ' s');
  console.log('  Session:          ' + (snap.session || {}).name + ' · ' + (snap.session || {}).statusDE);

  const c = new lt.LiveTimingClient();
  c.diagEnabled = false;
  c.applyServerSnapshot(snap, 'primary');

  const s = c.snapshot();
  console.log('\n--- Was die App daraus macht ---');
  console.log('  Status:           ' + c.status + '  (' + c.detail + ')');
  console.log('  Modus:            ' + c.mode);
  console.log('  Zeilen in Tabelle:' + s.rows.length);
  console.log('  Rennleitung:      ' + s.raceControl.length + ' Meldungen');
  console.log('  Wetter:           ' + s.weather.airTemp + '°C Luft / ' + s.weather.trackTemp + '°C Strecke');
  console.log('  Streckenstatus:   ' + s.trackStatus);

  if (s.rows.length) {
    console.log('\n  Pos Nr Code Name                 Team             Letzte     Beste      Gap      Reifen');
    for (const r of s.rows.slice(0, 22)) {
      console.log(
        '  ' + String(r.position).padStart(3) +
        ' ' + String(r.number).padStart(3) +
        ' ' + String(r.code).padEnd(4) +
        ' ' + String(r.name).padEnd(20) +
        ' ' + String(r.team).padEnd(16) +
        ' ' + String(r.lastLap || '—').padEnd(10) +
        ' ' + String(r.bestLap || '—').padEnd(10) +
        ' ' + String(r.gapToLeader || '—').padEnd(8) +
        ' ' + (r.tyre ? r.tyre.compound + ' (' + r.tyre.tyresAge + ')' : '—') +
        (r.inPit ? '  [BOX]' : ''),
      );
    }
  }

  const ok = s.rows.length >= 20;
  console.log('\n' + (ok ? 'ERGEBNIS: OK' : 'ERGEBNIS: TABELLE LEER') + ' – ' + s.rows.length + ' Zeilen');
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error('Fehler:', (e && e.message) || e);
  process.exit(2);
});
