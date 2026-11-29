/**
 * F1-SignalR-Mock für OFFLINE-Tests des Live-Klienten.
 *
 * Nachbildung des Verhaltens von livetiming.formula1.com/signalrcore, wie es die
 * Referenz-Dokumentation beschreibt:
 *   1. OPTIONS  /signalrcore/negotiate  -> Sticky-Cookie AWSALBCORS
 *   2. POST     /signalrcore/negotiate?negotiateVersion=1 -> { connectionToken }
 *   3. GET-Upgrade /signalrcore?hub=Streaming&id=<token>
 *      F1 lehnt einen TEIL frisch ausgehandelter Tokens mit HTTP 404 ab,
 *      deshalb kann der Mock die ersten N Tokens verweigern (tokenAblehnen).
 *   4. Handshake {"protocol":"json","version":1}\x1e -> {type:0}\x1e
 *   5. Subscribe (mit invocationId) -> {type:3, invocationId, result:{...11 Themen}}
 *   6. danach Deltas als {type:1,target:"feed",arguments:[Thema,Daten]}\x1e
 *   7. Position.z / CarData.z = JSON-Text mit base64(raw deflate)
 *
 * Erfolgskriterium (aus der Referenz): Snapshot ~11 Themen, danach Deltas,
 * 22 Fahrer in TimingData.Lines.
 */
'use strict';

const http = require('http');
const zlib = require('zlib');
const WebSocketServer = require('ws').Server;

const SEP = '\u001e';

/** 22 Fahrer, Startnummern als Schluessel – genau wie beim echten Feed. */
const FAHRER_2026 = [
  ['1', 'NOR', 'McLaren'], ['81', 'PIA', 'McLaren'],
  ['63', 'RUS', 'Mercedes'], ['12', 'ANT', 'Mercedes'],
  ['33', 'VER', 'Red Bull'], ['6', 'HAD', 'Red Bull'],
  ['16', 'LEC', 'Ferrari'], ['44', 'HAM', 'Ferrari'],
  ['23', 'ALB', 'Williams'], ['55', 'SAI', 'Williams'],
  ['30', 'LAW', 'Racing Bulls'], ['41', 'LIN', 'Racing Bulls'],
  ['14', 'ALO', 'Aston Martin'], ['18', 'STR', 'Aston Martin'],
  ['31', 'OCO', 'Haas'], ['87', 'BEA', 'Haas'],
  ['10', 'GAS', 'Alpine'], ['43', 'COL', 'Alpine'],
  ['5', 'BOR', 'Audi'], ['27', 'HUL', 'Audi'],
  ['11', 'PER', 'Cadillac'], ['77', 'BOT', 'Cadillac'],
];

function zeile(pos, nr, kode, team) {
  return {
    Line: String(pos),
    Position: String(pos),
    TeamColour: 'FF0000',
    FirstName: kode,
    LastName: team,
    NumberOfLaps: 0,
    InPit: false,
    PitOut: false,
    Sectors: [
      { PreviousValue: null, CurrentValue: null, Segments: [] },
      { PreviousValue: null, CurrentValue: null, Segments: [] },
      { PreviousValue: null, CurrentValue: null, Segments: [] },
    ],
    Speeds: { I1: null, I2: null, ST: null },
    BestLapTime: { Position: pos, Value: '1:24.3' + String(pos).padStart(2, '0') },
    LastLapTime: { Position: pos, Value: '1:24.9' + String(pos).padStart(2, '0') },
  };
}

/** Voll-Snapshot: 11 Themen, TimingData.Lines mit 22 Fahrern. */
function snapshot() {
  const Lines = {};
  FAHRER_2026.forEach(([nr, kode, team], i) => {
    Lines[nr] = zeile(i + 1, nr, kode, team);
  });
  const DriverList = {};
  FAHRER_2026.forEach(([nr, kode, team]) => {
    DriverList[nr] = {
      RacingNumber: nr,
      Tla: kode,
      TeamName: team,
      TeamColour: 'FF0000',
      FirstName: kode,
      LastName: team,
    };
  });
  return {
    TrackStatus: { Status: '1', Message: 'AllClear' },
    SessionInfo: {
      Meeting: { Country: { Name: 'Qatar' }, Name: 'Qatar Grand Prix' },
      Name: 'Race',
      Type: 'Race',
      Circuit: { CircuitName: 'Lusail International Circuit' },
      StartDate: '2026-11-29T16:00:00Z',
      EndDate: '2026-11-29T18:00:00Z',
    },
    SessionData: { StatusSeries: [{ Status: 1 }], LapSeries: [] },
    DriverList,
    TimingData: { Lines, Withheld: false },
    TimingAppData: { Lines: {} },
    TimingStats: { BestSectors: [] },
    TopThree: { Withheld: false, Lines: [] },
    RaceControlMessages: {
      Messages: {
        '1': { Utc: '2026-11-29T16:00:00Z', Category: 'SessionData', Message: 'LIGHTS OUT' },
      },
    },
    LapCount: { CurrentLap: 0, TotalLaps: 57, LapsRemaining: 57 },
    ExtrapolatedClock: { Utc: '2026-11-29T16:00:05Z', Remaining: '01:59:55', Extrapolating: false },
    WeatherData: {
      AirTemp: '24.1', TrackTemp: '31.5', Humidity: '55.2',
      Pressure: '1013.2', Rainfall: false, WindDirection: '0.8', WindSpeed: '4.1',
    },
  };
}

/** Ein Delta: nur die geaenderten Fahrer – so liefert F1 es laufend. */
function deltaRundenwechsel() {
  return {
    TimingData: {
      Lines: {
        '1': { NumberOfLaps: 1, Position: '1', LastLapTime: { Value: '1:25.001' } },
        '44': { NumberOfLaps: 1, Position: '2', LastLapTime: { Value: '1:25.114' } },
        '_deleted': ['99'],
      },
    },
    LapCount: { CurrentLap: 1, LapsRemaining: 56 },
  };
}

/**
 * Position.z im ECHTEN F1-Format: ein JSON-TEXT, dessen Feld `Payload`
 * base64 ueber RAW DEFLATE ist (kein gzip-, kein zlib-Header).
 * Inhalt: { Position: [ { RacingNumber, X, Y, Status, ... } ] } – so liest es
 * die Pitwall-Engine fuer die Streckenkarte.
 */
function positionZ(anzahl) {
  const n = anzahl || FAHRER_2026.length;
  const liste = FAHRER_2026.slice(0, n).map(([nr], i) => ({
    RacingNumber: Number(nr),
    X: 1234.5 + i * 12.5,
    Y: 4321.25 - i * 7.75,
    Z: 0,
    Status: 'OnTrack',
    Speed: 285 + i,
    Gear: 7,
    RPM: 10400 + i,
    Throttle: 98,
    Brake: 0,
    DRS: 2,
    Date: '2026-11-29T16:05:0' + (i % 10) + '.000Z',
  }));
  const json = JSON.stringify({ Position: liste });
  const deflate = zlib.deflateRawSync(Buffer.from(json, 'utf8'), { level: 6 });
  return { Payload: deflate.toString('base64') };
}

function carDataZ() {
  const liste = FAHRER_2026.slice(0, 3).map(([nr]) => ({
    RacingNumber: Number(nr),
    Channels: { '0': [10400], '2': [291], '3': [7], '4': [99], '5': [0] },
    Date: '2026-11-29T16:05:00.000Z',
  }));
  const deflate = zlib.deflateRawSync(Buffer.from(JSON.stringify({ Entries: liste }), 'utf8'), { level: 6 });
  return { Payload: deflate.toString('base64') };
}

/**
 * Startet den Mock.
 * @param {{port?:number, tokenAblehnen?:number}} opts
 *   tokenAblehnen: so viele frisch verhandelte Tokens werden beim Upgrade mit
 *   HTTP 404 abgelehnt (Nachbildung des echten F1-Verhaltens).
 */
function startMock(opts) {
  const o = opts || {};
  const ablehnen = o.tokenAblehnen || 0;

  const statistik = {
    options: 0, negotiate: 0, upgradesAbgelehnt: 0, upgradesAkzeptiert: 0,
    handshakes: 0, subscribes: 0, subscribeThemen: 0, pings: 0,
    deltasGesendet: 0, positionZGesendet: 0, upgradeAngenommen: 0, wsOffen: 0, fehler: [], letzteAbonnements: [],
  };
  let tokenZaehler = 0;
  const glasklar = [];
  let timer = null;

  const server = http.createServer((req, res) => {
    const pfad = String(req.url || '').split('?')[0];
    if (pfad === '/signalrcore/negotiate' && req.method === 'OPTIONS') {
      statistik.options += 1;
      res.writeHead(204, {
        'Access-Control-Allow-Origin': 'https://livetiming.formula1.com',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type',
        'Set-Cookie': 'AWSALBCORS=mockwert' + (statistik.options) + '; Path=/; SameSite=None; Secure',
      });
      res.end();
      return;
    }
    if (pfad === '/signalrcore/negotiate' && req.method === 'POST') {
      statistik.negotiate += 1;
      tokenZaehler += 1;
      const body = JSON.stringify({
        connectionId: 'conn-' + tokenZaehler,
        connectionToken: 'TOK' + tokenZaehler,
        version: '1',
        negotiateVersion: 1,
        availableTransports: [
          { transport: 'WebSockets', transferFormats: ['Text', 'Binary'] },
          { transport: 'ServerSentEvents', transferFormats: ['Text'] },
          { transport: 'LongPolling', transferFormats: ['Text', 'Binary'] },
        ],
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': 'AWSALBCORS=mockwert' + tokenZaehler + '; Path=/; SameSite=None; Secure',
      });
      res.end(body);
      return;
    }
    if (pfad === '/signalrcore' && req.method === 'GET' && !glasklar.includes('upgrade')) {
      // Long-Polling-Versuch ohne Upgrade: wie F1 mit 404 beantworten,
      // damit der Klient auf dem WebSocket-Pfad bleibt.
      statistik.upgradesAbgelehnt += 1;
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('<html><body>404 Not Found (mock: kein Upgrade)</body></html>');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('mock: unbekannter Pfad ' + pfad);
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', (e) => statistik.fehler.push('Socket-Fehler: ' + String(e && e.message || e)));
    if (!socket.readable) statistik.fehler.push('Upgrade auf bereits totem Socket');
    const url = new URL(req.url, 'http://127.0.0.1');
    const token = url.searchParams.get('id') || '';
    const hub = url.searchParams.get('hub') || '';
    const cookie = String(req.headers.cookie || '');
    statistik.upgradesAkzeptiert += 1;

    if (cookie.indexOf('AWSALBCORS=') === -1) {
      statistik.fehler.push('Upgrade ohne Sticky-Cookie (hub=' + hub + ')');
    }
    // Nachbildung: die ersten N frisch verhandelten Tokens lehnt F1 mit 404 ab.
    const nummer = Number(String(token).replace('TOK', '')) || 0;
    if (nummer <= ablehnen) {
      socket.write(
        'HTTP/1.1 404 Not Found\r\n' +
        'Content-Type: text/plain\r\n' +
        'Content-Length: 34\r\n' +
        'Connection: close\r\n\r\n' +
        'mock: Token beim Upgrade abgelehnt',
      );
      socket.destroy();
      return;
    }

    statistik.upgradeAngenommen = (statistik.upgradeAngenommen || 0) + 1;
    wss.handleUpgrade(req, socket, head, (ws) => {
      statistik.wsOffen = (statistik.wsOffen || 0) + 1;
      let handshakeGesehen = false;
      let puffer = '';

      // SignalR-Handshake-Antwort
      ws.send(JSON.stringify({ type: 0 }) + SEP);

      ws.on('message', (daten) => {
        puffer += String(daten);
        const teile = puffer.split(SEP);
        puffer = teile.pop() || '';
        for (const teil of teile) {
          const text = teil.trim();
          if (!text) continue;
          let nachricht;
          try { nachricht = JSON.parse(text); } catch { continue; }

          if (!handshakeGesehen && nachricht.protocol === 'json' && nachricht.version === 1) {
            handshakeGesehen = true;
            statistik.handshakes += 1;
            continue;
          }
          if (nachricht.type === 1 && nachricht.target === 'Subscribe') {
            statistik.subscribes += 1;
            const themen = (nachricht.arguments && nachricht.arguments[0]) || [];
            statistik.subscribeThemen = Array.isArray(themen) ? themen.length : -1;
            if (!handshakeGesehen) statistik.fehler.push('Subscribe VOR dem Handshake');
            if (!nachricht.invocationId) statistik.fehler.push('Subscribe ohne invocationId (kein Snapshot)');

            // Snapshot als Completion-Nachricht (type 3)
            const snap = snapshot();
            ws.send(JSON.stringify({
              type: 3,
              invocationId: String(nachricht.invocationId),
              result: snap,
            }) + SEP);

            // Danach laufend Deltas
            statistik.letzteAbonnements = themen.slice();
            timer = setInterval(() => {
              try {
              statistik.deltasGesendet += 1;
              const n = statistik.deltasGesendet;
              if (n === 1) {
                ws.send(JSON.stringify({
                  type: 1, target: 'feed', invocationId: '2',
                  arguments: ['TimingData', deltaRundenwechsel().TimingData],
                }) + SEP);
                ws.send(JSON.stringify({
                  type: 1, target: 'feed', invocationId: '3',
                  arguments: ['LapCount', deltaRundenwechsel().LapCount],
                }) + SEP);
              } else if (n % 4 === 2 && themen.indexOf('PositionZ') !== -1) {
                ws.send(JSON.stringify({
                  type: 1, target: 'feed', invocationId: '4',
                  arguments: ['Position.z', positionZ()],
                }) + SEP);
                statistik.positionZGesendet += 1;
              } else if (n % 4 === 3 && themen.indexOf('CarDataZ') !== -1) {
                ws.send(JSON.stringify({
                  type: 1, target: 'feed', invocationId: '5',
                  arguments: ['CarData.z', carDataZ()],
                }) + SEP);
              }
              } catch (e) {
                statistik.fehler.push('Delta-Fehler: ' + String(e && e.message || e));
                if (timer) { clearInterval(timer); timer = null; }
              }
            }, 250);
            continue;
          }
          if (nachricht.type === 6) {
            statistik.pings += 1;
            ws.send(JSON.stringify({ type: 6 }) + SEP);
            continue;
          }
        }
      });
      ws.on('close', () => { if (timer) { clearInterval(timer); timer = null; } });
      ws.on('error', () => { if (timer) { clearInterval(timer); timer = null; } });
    });
  });

  return new Promise((aufloesen, ablehnen2) => {
    server.once('error', ablehnen2);
    server.listen(o.port || 0, '127.0.0.1', () => {
      const port = server.address().port;
      aufloesen({
        port,
        statistik,
        basis: 'http://127.0.0.1:' + port,
        beenden() {
          if (timer) { clearInterval(timer); timer = null; }
          try { wss.close(); } catch { /* egal */ }
          return new Promise((ok) => server.close(() => ok()));
        },
      });
    });
  });
}

module.exports = { startMock, snapshot, deltaRundenwechsel, positionZ, carDataZ, FAHRER_2026, SEP };
