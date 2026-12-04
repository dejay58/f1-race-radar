/**
 * Laesst den ECHTEN (kompilierten) Live-Klienten gegen den Mock fahren.
 *
 * Ablauf analog zur Referenz-Doku:
 *   node test/mock/f1mock.js --port 8098      (hier: im Prozess gestartet)
 *   Klient gegen http://127.0.0.1:<port>/signalrcore
 *
 * Erfolgskriterium: Snapshot ~11 Themen, danach Deltas, 22 Fahrer in
 * TimingData.Lines. Zusaetzlich wird geprueft, ob der Klient die von F1
 * abgelehnten Tokens (HTTP 404 beim Upgrade) durch Neuverhandeln heilt.
 *
 * Aufruf:  node test/mock/lauf.js [--kompiliert /tmp/tsout/liveTiming.js] [--ablehnen 2]
 */
'use strict';

const path = require('path');
const NodeWebSocket = require('ws');
const { startMock } = require('./f1mock.js');

const MODULE_PATH = '/tmp/tsout/liveTiming.js';
const F1_HOST = 'livetiming.formula1.com';

function argument(name, fallback) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const protokoll = [];
let shimZaehler = 0;
const zeitpunkt = Date.now();
const checks = [];
function check(bezeichnung, bedingung, zusatz) {
  checks.push({ bezeichnung, ok: !!bedingung, zusatz: zusatz || '' });
}

(async () => {
  const ablehnen = Number(argument('--ablehnen', '2'));
  const mock = await startMock({ tokenAblehnen: ablehnen });
  console.log('Mock laeuft auf http://127.0.0.1:' + mock.port + '/signalrcore');
  console.log('Absichtlich abgelehnte Tokens beim Upgrade: ' + ablehnen);

  // 1) fetch auf den Mock umbiegen (negotiate laeuft ueber requestWithTimeout)
  const originalFetch = global.fetch;
  global.fetch = async (ziel, init) => {
    const u = new URL(String(ziel));
    if (u.hostname !== F1_HOST) throw new Error('Unerwarteter Zielrechner ' + u.hostname);
    return originalFetch('http://127.0.0.1:' + mock.port + u.pathname + u.search, init);
  };

  // 2) WebSocket-Klasse: wss://livetiming.formula1.com -> ws://127.0.0.1:port
  class WsShim {
    constructor(url, protocols, optionen) {
      shimZaehler += 1;
      this._nr = shimZaehler;
      protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'NEU ', text: 'Socket #' + this._nr + ' ' + String(url).replace('wss://livetiming.formula1.com', 'wss://F1') });
      const u = new URL(String(url));
      const lokal = 'ws://127.0.0.1:' + mock.port + u.pathname + u.search;
      this._ws = new NodeWebSocket(
        lokal,
        protocols || undefined,
        Object.assign({ perMessageDeflate: false }, optionen || {}),
      );
      this.readyState = 0;
      this._ws.on('open', () => { this.readyState = 1; if (this.onopen) this.onopen({}); });
      this._ws.on('message', (daten) => {
        const text = Buffer.from(daten).toString('utf8');
        protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'rein', text: text.slice(0, 90) });
        if (this.onmessage) this.onmessage({ data: text });
      });
      this._ws.on('error', (fehler) => {
        if (this.onerror) this.onerror({ message: String(fehler && fehler.message || fehler) });
      });
      this._ws.on('close', (code, grund) => {
        this.readyState = 3;
        protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'ZU  ', text: 'Socket #' + this._nr + ' code=' + code + ' grund=' + (String(grund || '') || '(leer)') + (this._vomKlient ? ' (Klient)' : ' (SERVER/Netz)') });
        if (this.onclose) this.onclose({ code, reason: String(grund || '') });
      });
      // React Native meldet einen abgelehnten Upgrade als onerror mit dem
      // HTTP-Status im Text (das `ws`-Modul nutzt dafuer 'unexpected-response').
      // Ohne diese Nachbildung wuerde der Klient ewig auf ein Ereignis warten.
      this._ws.on('unexpected-response', (anfrage, antwort) => {
        const kode = antwort && antwort.statusCode;
        protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'ABL ', text: 'Socket #' + this._nr + ' Upgrade abgelehnt HTTP ' + kode });
        this.readyState = 3;
        if (this.onerror) this.onerror({ message: 'HTTP ' + kode });
      });
    }
    send(text) { protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'raus', text: String(text).slice(0, 90) }); this._ws.send(text); }
    close(code, grund) {
      this.readyState = 2;
      const stapel = String(new Error('close-Aufruf').stack || '').split('\n').slice(2, 6).join(' | ');
      this._vomKlient = true;
      protokoll.push({ t: Date.now() - zeitpunkt, richtung: 'CLOSE', text: 'Socket #' + this._nr + ' vom KLIENTEN geschlossen · ' + stapel });
      try { this._ws.close(code || 1000, grund); } catch { /* egal */ }
    }
  }
  WsShim.CONNECTING = 0; WsShim.OPEN = 1; WsShim.CLOSING = 2; WsShim.CLOSED = 3;
  global.WebSocket = WsShim;

  // 3) Klient laden und starten
  const mod = require(MODULE_PATH);
  const Klient = mod.LiveTimingClient;
  if (!Klient) throw new Error('LiveTimingClient nicht gefunden in ' + MODULE_PATH);
  const c = new Klient();
  c.diagEnabled = false;      // keine Beacons aus dem Test
  c.keepAlive = true;         // Fenster-Verwaltung darf nicht trennen
  // Der Nachbau spricht nur WebSocket und LongPolling – ServerSentEvents ist
  // hier nicht eingebaut (Stand 04.12.2026, offene Aufgabe B12). Ohne diesen
  // Schalter verbrauchte der SSE-Versuch ein Token und die absichtlich
  // abgelehnten Tokens der Prüfung „Update 10 heilt abgelehnte Tokens" liefen
  // ins Leere. Der SSE-Weg selbst ist in der Suite hermetisch belegt
  // (Abschnitt 26: Handshake, Subscribe, Feed-Daten, Wächter, Abriss).
  c.sseErlaubt = false;
  void c.start('Mock-Test');

  // 4) warten, bis Daten kommen
  const start = Date.now();
  let snap = null;
  while (Date.now() - start < 8000) {
    await new Promise((r) => setTimeout(r, 150));
    snap = c.snapshot();
    if (c.messages >= 3 && Object.keys(c.topics).length >= 5) break;
  }
  // danach BEWUSST weiterlaufen lassen: Deltas kommen erst ~250 ms nach dem Snapshot
  await new Promise((r) => setTimeout(r, 2500));
  snap = c.snapshot();

  const themen = Object.keys(c.topics);
  const td = c.topics.TimingData || {};
  const lines = td.Lines || {};
  const fahrer = Object.keys(lines).filter((k) => k.charAt(0) !== '_');

  console.log('\n--- Ergebnis ---');
  console.log('Status:            ' + c.status + '  (' + c.detail + ')');
  console.log('Transport:         ' + (c.transport || '(keiner)'));
  console.log('Verbindungen:      ' + c.connects + '   Rahmen: ' + c.frames + '   Meldungen: ' + c.messages);
  console.log('Themen im Snapshot:' + themen.length + '  -> ' + themen.join(', '));
  console.log('Fahrer in Lines:   ' + fahrer.length);
  console.log('Letzter Fehler:    ' + (c.lastError || '(keiner)'));
  console.log('Mock-Statistik:    ' + JSON.stringify(mock.statistik));

  // 5) Bewertung
  check('negotiate + OPTIONS-Preflight gelaufen', mock.statistik.options >= 1 && mock.statistik.negotiate >= 1,
    'OPTIONS ' + mock.statistik.options + ', negotiate ' + mock.statistik.negotiate);
  check('Handshake VOR Subscribe', mock.statistik.handshakes >= 1 && mock.statistik.fehler.indexOf('Subscribe VOR dem Handshake') === -1);
  check('Subscribe mit invocationId', mock.statistik.fehler.indexOf('Subscribe ohne invocationId (kein Snapshot)') === -1);
  check('Subscribe-Argumente doppelt genestet (Themenliste erkannt)', mock.statistik.subscribeThemen >= 10,
    'Themen beim Server angekommen: ' + mock.statistik.subscribeThemen);
  check('Snapshot hat ~11 Themen', themen.length >= 10 && themen.length <= 16, themen.length + ' Themen');
  check('22 Fahrer in TimingData.Lines', fahrer.length === 22, fahrer.length + ' Fahrer');
  check('Deltas angekommen und gemergt', Number(lines['1'] && lines['1'].NumberOfLaps) === 1
    && Number((c.topics.LapCount || {}).CurrentLap) === 1,
    'Runde ' + JSON.stringify((c.topics.LapCount || {})));
  check('Lines bleibt eine Map (kein Array-Umbau)', !Array.isArray(lines));
  check('Update 10 heilt abgelehnte Tokens (404 beim Upgrade)',
    mock.statistik.upgradesAkzeptiert > ablehnen && c.transport === 'ws',
    'Upgrades ' + mock.statistik.upgradesAkzeptiert + ', abgelehnt ' + ablehnen + ', Transport ' + c.transport);
  check('_deleted-Marke ausgewertet (Eintrag entfernt, Marke weg)',
    lines._deleted === undefined && lines['99'] === undefined && !fahrer.includes('99'),
    '_deleted=' + JSON.stringify(lines._deleted) + ", '99'=" + JSON.stringify(lines['99']));
  // --- Phase 2: GPS/Telemetrie (.z = base64 + raw deflate) ---
  // Die App bestellt die Themen abwechselnd mit (A/B-Versuch), hier wird der
  // Zweig erzwungen, damit die Entpackung sicher geprueft wird.
  c.entitled = true;
  await c.reconnectNow('Mock-Test entitled');
  const start2 = Date.now();
  while (Date.now() - start2 < 8000) {
    await new Promise((r) => setTimeout(r, 200));
    if (c.topics.PositionZ && c.topics.CarDataZ) break;
  }
  const pos = c.topics.PositionZ || null;
  const car = c.topics.CarDataZ || null;
  const posListe = pos && Array.isArray(pos.Position) ? pos.Position : [];
  const carListe = car && Array.isArray(car.Entries) ? car.Entries : [];

  console.log('\n--- Phase 2: GPS/Telemetrie ---');
  console.log('  Position.z -> PositionZ: ' + (pos ? 'entpackt, ' + posListe.length + ' Autos' : 'FEHLT'));
  if (posListe.length) {
    console.log('    erstes Auto: ' + JSON.stringify(posListe[0]).slice(0, 130));
  }
  console.log('  CarData.z  -> CarDataZ:  ' + (car ? 'entpackt, ' + carListe.length + ' Eintraege' : 'FEHLT'));

  check('GPS: Position.z wird abonniert und geliefert', !!pos,
    'Schluessel mit Z: ' + JSON.stringify(Object.keys(c.topics).filter((t) => /z$/i.test(t))));
  check('GPS: base64 + raw deflate wird entpackt (22 Autos mit X/Y)',
    posListe.length === 22 && typeof posListe[0].X === 'number' && typeof posListe[0].Y === 'number',
    posListe.length + ' Autos, X=' + (posListe[0] && posListe[0].X));
  check('GPS: Entpacktes liegt unter dem Schluessel der Pitwall-Engine (PositionZ)',
    !!pos && !c.topics['Position.z'],
    'Position.z roh noch vorhanden: ' + !!c.topics['Position.z']);
  check('Telemetrie: CarData.z wird entpackt', carListe.length > 0, carListe.length + ' Eintraege');
  check('entitled wird nach Erfolg dauerhaft gesetzt', c.entitled === true);

  console.log('\n--- Pruefungen ---');
  let bestanden = 0;
  for (const p of checks) {
    console.log((p.ok ? '  OK   ' : '  FEHLT') + '  ' + p.bezeichnung + (p.zusatz ? '   [' + p.zusatz + ']' : ''));
    if (p.ok) bestanden += 1;
  }
  console.log('\n' + bestanden + '/' + checks.length + ' Pruefungen bestanden');

  try { c.stop('Test-Ende'); } catch { /* egal */ }
  await mock.beenden();
  global.fetch = originalFetch;
  process.exit(bestanden === checks.length ? 0 : 1);
})().catch((e) => {
  console.error('Absturz im Testlauf:', e && e.stack || e);
  process.exit(2);
});
