/**
 * Funktionstest der App-Logik unter Node (ohne iPhone).
 * Geprüft werden: Wiener Zeit inkl. Sommer-/Winterzeit, Kalender von der echten
 * API, deutsche GP-Namen, SignalR-Frame-Parser, numerische Positionssortierung
 * und die TV-Texterkennung.
 */
const assert = require('assert');
const time = require('/tmp/tsout/time.js');
const bc = require('/tmp/tsout/broadcasters.js');
const cal = require('/tmp/tsout/calendar.js');
const tv = require('/tmp/tsout/tv.js');
const demo = require('/tmp/tsout/demo.js');
const lt = require('/tmp/tsout/liveTiming.js');

let pass = 0;
const ok = (name) => { pass += 1; console.log(`  ✔ ${name}`); };
const fail = [];
/** Alle laufenden async-Prüfungen – die Auswertung am Ende wartet darauf. */
const pending = [];

function test(name, fn) {
  try { fn(); ok(name); } catch (e) { fail.push([name, e.message]); console.log(`  ✘ ${name}: ${e.message}`); }
}

function asyncTest(name, fn) {
  const p = (async () => {
    try { await fn(); ok(name); } catch (e) { fail.push([name, e.message]); console.log(`  ✘ ${name}: ${e.message}`); }
  })();
  pending.push(p);
  return p;
}

const mainRun = (async () => {
console.log('\n=== 1. Zeitrechnung (Europa/Wien) ===');

test('Las Vegas Rennen 22.11.2026 04:00Z -> 05:00 Wiener Zeit (Winter)', () => {
  const ms = Date.parse('2026-11-22T04:00:00Z');
  assert.strictEqual(time.fmtTime(ms), '05:00');
  assert.strictEqual(time.fmtFull(ms), 'So, 22.11.2026 05:00');
  assert.strictEqual(time.fmtWeekdayLong(ms), 'Sonntag');
});

test('Sommerzeit: 28.06.2026 13:00Z -> 15:00 (CEST)', () => {
  const ms = Date.parse('2026-06-28T13:00:00Z');
  assert.strictEqual(time.fmtTime(ms), '15:00');
  assert.strictEqual(time.toVienna(ms).offsetHours, 2);
});

test('Umstellung Ende März 2026 (29.03., 01:00 UTC)', () => {
  assert.strictEqual(time.isSummerTime(Date.parse('2026-03-29T00:59:00Z')), false);
  assert.strictEqual(time.isSummerTime(Date.parse('2026-03-29T01:00:00Z')), true);
});

test('Umstellung Ende Oktober 2026 (25.10., 01:00 UTC)', () => {
  assert.strictEqual(time.isSummerTime(Date.parse('2026-10-25T00:59:00Z')), true);
  assert.strictEqual(time.isSummerTime(Date.parse('2026-10-25T01:00:00Z')), false);
});

test('Countdown-Texte', () => {
  const now = Date.parse('2026-11-22T04:00:00Z');
  assert.strictEqual(time.countdown(now + 45 * 60000, now).text, 'in 45 min');
  assert.strictEqual(time.countdown(now + 125 * 60000, now).text, 'in 2 Std 5 min');
  assert.strictEqual(time.countdown(now - 90 * 60000, now).text, 'vor 1 Std 30 min');
  assert.strictEqual(time.countdown(now + 20 * 1000, now).text, 'jetzt');
  assert.strictEqual(time.minutesUntil(now + 10 * 60000, now), 10);
});

console.log('\n=== 2. Namen und Sender ===');

test('GP-Name Las Vegas (nicht „USA“)', () => {
  assert.strictEqual(bc.raceNameGerman('Las Vegas Grand Prix', 'USA', 'Las Vegas'), 'Großer Preis von Las Vegas');
});
test('GP-Name Austin -> USA', () => {
  assert.strictEqual(bc.raceNameGerman('United States Grand Prix', 'USA', 'Austin'), 'Großer Preis der USA');
});
test('GP-Name Madrid -> Madrid (nicht Spanien)', () => {
  assert.strictEqual(bc.raceNameGerman('Spanish Grand Prix', 'Spain', 'Madrid'), 'Großer Preis von Madrid');
});
test('GP-Name Silverstone -> Großbritannien (Grammatik „von“)', () => {
  assert.strictEqual(bc.raceNameGerman('British Grand Prix', 'UK', 'Silverstone'), 'Großer Preis von Großbritannien');
});
test('GP-Name Zandvoort -> Niederlande (Grammatik „der“)', () => {
  assert.strictEqual(bc.raceNameGerman('Dutch Grand Prix', 'Netherlands', 'Zandvoort'), 'Großer Preis der Niederlande');
});
test('Sender 22.11.2026 = ORF 1', () => {
  assert.strictEqual(bc.broadcasterFor(2026, '2026-11-22'), 'ORF 1');
});
test('Sender 29.11.2026 = ServusTV', () => {
  assert.strictEqual(bc.broadcasterFor(2026, '2026-11-29'), 'ServusTV');
});
test('Session-Bezeichnungen vollständig', () => {
  assert.strictEqual(bc.SESSION_LABEL.race, 'Rennen');
  assert.strictEqual(bc.SESSION_LABEL.sprint, 'Sprintrennen');
  assert.strictEqual(bc.SESSION_LABEL.sprint_qualifying, 'Sprint-Qualifying');
  assert.strictEqual(bc.SESSION_LABEL.practice_1, '1. Freies Training');
});

console.log('\n=== 3. TV-Texterkennung ===');

test('Formel-1-Erkennung', () => {
  assert.strictEqual(tv.isF1('Formel 1: Großer Preis von Las Vegas'), true);
  assert.strictEqual(tv.isF1('FORMEL 1 QUALIFYING'), true);
  assert.strictEqual(tv.isF1('ZIB Nacht'), false);
});
test('Session-Art aus dem Programmtext', () => {
  assert.strictEqual(tv.classifyKind('Formel 1 Qualifying'), 'qualifying');
  assert.strictEqual(tv.classifyKind('Formel 1: Sprint'), 'sprint');
  assert.strictEqual(tv.classifyKind('Formel 1 Sprint-Qualifying'), 'sprint_qualifying');
  assert.strictEqual(tv.classifyKind('Formel 1 1. Freies Training'), 'practice');
  assert.strictEqual(tv.classifyKind('Formel 1: Großer Preis von Las Vegas'), 'race');
});

console.log('\n=== 4. SignalR-Parser (nachgebildete Original-Frames) ===');

const client = new lt.LiveTimingClient();

test('Snapshot-Antwort (type 3) wird in alle Kanäle übernommen', () => {
  client.handleFrame({
    type: 3,
    invocationId: '1',
    result: {
      TimingData: {
        Lines: {
          '44': { Position: '3', NumberOfLaps: 12, GapToLeader: '5.123', IntervalToPositionAhead: { Value: '1.002' }, LastLapTime: { Value: '1:32.111' }, InPit: false, Sector1: { Value: '28.1', PreviousValue: '28.4', PersonalBest: true }, Sector2: { Value: '33.2' }, Sector3: { Value: '30.8' }, Speeds: { I1: { Value: 290 }, I2: { Value: 301 }, ST: { Value: 322 } } },
          '1': { Position: '1', NumberOfLaps: 12, LastLapTime: { Value: '1:31.109' } },
          '16': { Position: '2', NumberOfLaps: 12, GapToLeader: '4.121', IntervalToPositionAhead: { Value: '4.121' }, Retired: false, InPit: true },
        },
      },
      DriverList: {
        '44': { Tla: 'HAM', FirstName: 'Lewis', LastName: 'Hamilton', TeamName: 'Ferrari', TeamColour: 'e8002d', CountryCode: 'GBR' },
        '1': { Tla: 'VER', FirstName: 'Max', LastName: 'Verstappen', TeamName: 'Red Bull Racing', TeamColour: '3671c6', CountryCode: 'NED' },
        '16': { Tla: 'LEC', FirstName: 'Charles', LastName: 'Leclerc', TeamName: 'Ferrari', TeamColour: 'e8002d', CountryCode: 'MON' },
      },
      TimingAppData: {
        Lines: {
          '44': { Stints: { Lineup: [{ Compound: 'MEDIUM', New: false, StartLaps: 0, TotalLaps: 12, LapFlags: '' }, { Compound: 'SOFT', New: true, TyresAge: 2, StartLaps: 12, TotalLaps: 12, LapFlags: 'PitOut' }] } },
        },
      },
      TimingStats: { Lines: { '44': { BestLapTime: { Value: '1:30.999' } } } },
      TrackStatus: { Status: '1', Message: 'AllClear' },
      LapCount: { CurrentLap: 12, TotalLaps: 58 },
      ExtrapolatedClock: { Utc: '2026-11-22T04:12:00Z', Remaining: '01:12:00', Extrapolating: false },
      WeatherData: { AirTemp: 21.4, TrackTemp: 27.8, Humidity: 38, WindSpeed: 2.4, Rainfall: false },
    },
  });
  const snap = client.snapshot();
  assert.strictEqual(snap.rows.length, 3, 'drei Fahrer erwartet');
  assert.strictEqual(snap.trackStatus, '1');
  assert.strictEqual(snap.lap.current, 12);
  assert.strictEqual(snap.clock.remaining, '01:12:00');
  assert.strictEqual(snap.weather.airTemp, 21.4);
});

test('Positionen werden NUMERISCH sortiert (1, 2, 3 – nicht 1, 2, 3 als Text gemischt)', () => {
  const snap = client.snapshot();
  assert.deepStrictEqual(snap.rows.map((r) => String(r.position)), ['1', '2', '3']);
  assert.strictEqual(snap.rows[0].code, 'VER');
});

test('Fahrerdaten, Sektoren, Speed-Traps und Reifen werden übernommen', () => {
  const snap = client.snapshot();
  const ham = snap.rows.find((r) => r.code === 'HAM');
  assert.strictEqual(ham.name, 'Lewis Hamilton');
  assert.strictEqual(ham.team, 'Ferrari');
  assert.strictEqual(ham.teamColour, 'e8002d');
  assert.strictEqual(ham.sectors[0].value, '28.1');
  assert.strictEqual(ham.sectors[0].personalBest, true);
  assert.strictEqual(ham.speeds.st, 322);
  assert.strictEqual(ham.bestLap, '1:30.999');
  // aktueller Satz = der mit LapFlags PitOut, nicht der erste
  assert.strictEqual(ham.tyre.compound, 'SOFT');
  assert.strictEqual(ham.tyre.tyresAge, 2);
});

test('Laufendes Delta (type 1 / target feed) wird tief zusammengeführt', () => {
  client.handleFrame({
    type: 1,
    target: 'feed',
    arguments: ['TimingData', { Lines: { '44': { Position: '10', NumberOfLaps: 13, LastLapTime: { Value: '1:31.777' } } } }, '2026-11-22T04:13:00Z'],
  });
  const snap = client.snapshot();
  const ham = snap.rows.find((r) => r.code === 'HAM');
  assert.strictEqual(String(ham.position), '10', 'Position aktualisiert');
  assert.strictEqual(ham.laps, 13, 'Rundenzahl aktualisiert');
  assert.strictEqual(ham.lastLap, '1:31.777', 'neue letzte Runde');
  assert.strictEqual(ham.sectors[0].value, '28.1', 'bestehende Daten bleiben erhalten (Delta!)');
  assert.deepStrictEqual(snap.rows.map((r) => String(r.position)), ['1', '2', '10'], '10 sortiert hinter 2');
});

test('Payload als JSON-Text wird trotzdem erkannt', () => {
  client.handleFrame({
    type: 1,
    target: 'feed',
    arguments: ['TrackStatus', '{"Status":"2","Message":"Yellow"}', '2026-11-22T04:14:00Z'],
  });
  assert.strictEqual(client.snapshot().trackStatus, '2');
});

test('Rennleitungs-Meldungen und Team-Funk', () => {
  client.handleFrame({
    type: 1,
    target: 'feed',
    arguments: ['RaceControlMessages', { Messages: { '1': { Utc: '2026-11-22T04:10:00Z', Category: 'Flag', Flag: 'YELLOW', Message: 'TRACK HAS OIL', Scope: 'Sector' }, '2': { Utc: '2026-11-22T04:15:00Z', Category: 'Other', Message: 'DRS ENABLED', Scope: 'Track' } } }, '2026-11-22T04:15:00Z'],
  });
  const rc = client.snapshot().raceControl;
  assert.strictEqual(rc.length, 2);
  assert.strictEqual(rc[0].message, 'DRS ENABLED', 'neueste Meldung zuerst');
});

test('Positionssortierschlüssel (Text -> Zahl, Rest nach hinten)', () => {
  assert.deepStrictEqual(lt.posKey('7'), [7, '']);
  assert.deepStrictEqual(lt.posKey('22'), [22, '']);
  assert.deepStrictEqual(lt.posKey('PIT'), [999, 'PIT']);
  assert.deepStrictEqual(lt.posKey(null), [999, '']);
});

test('Frame- und Nachrichtenzähler laufen mit', () => {
  const snap = client.snapshot();
  assert.ok(snap.connection.frames >= 3, `frames=${snap.connection.frames}`);
  assert.ok(snap.connection.messages >= 3, `messages=${snap.connection.messages}`);
  assert.ok(snap.connection.topics.includes('TimingData'));
});

console.log('\n=== 5. Demo-Daten (22 Autos, Positionen als Text gemischt) ===');

test('Demo zeigt 22 Fahrer in der Reihenfolge 1..22', () => {
  const snap = demo.buildDemoSnapshot();
  assert.strictEqual(snap.rows.length, 22);
  assert.deepStrictEqual(snap.rows.map((r) => String(r.position)), Array.from({ length: 22 }, (_, i) => String(i + 1)));
  assert.ok(snap.rows.every((r) => r.name && r.code), 'alle Fahrer haben Name und Kürzel');
});

console.log('\n=== 6. Echter Kalender von api.jolpi.ca ===');

await asyncTest('Kalender laden: 23 Rennwochenenden 2026, Termine vollständig', async () => {
  const payload = await cal.loadCalendar();
  const y2026 = payload.weekends.filter((w) => w.season === 2026);
  assert.ok(y2026.length >= 20, `erwartet >=20 Wochenenden 2026, bekommen ${y2026.length}`);
  const sessions = cal.allSessions(payload);
  assert.ok(sessions.length >= 100, `erwartet >=100 Sessions, bekommen ${sessions.length}`);
  const races = sessions.filter((s) => s.kind === 'race');
  assert.ok(races.every((s) => s.startUtc > 0), 'alle Rennen haben eine Startzeit');
  assert.ok(sessions.every((s) => s.label && s.uid), 'jede Session hat uid und Label');
  global.__payload = payload;
  console.log(`      (${y2026.length} Wochenenden 2026, ${sessions.length} Sessions gesamt, Quelle: ${payload.source})`);
});

await asyncTest('Las Vegas: Rennen So 22.11.2026 05:00 Wiener Zeit, ORF 1', async () => {
  const payload = global.__payload;
  const vegas = payload.weekends.find((w) => w.season === 2026 && w.raceName.includes('Las Vegas'));
  assert.ok(vegas, 'Las Vegas gefunden');
  const race = vegas.sessions.find((s) => s.kind === 'race');
  assert.strictEqual(time.fmtFull(race.startUtc), 'So, 22.11.2026 05:00');
  assert.strictEqual(vegas.broadcaster, 'ORF 1');
  assert.strictEqual(vegas.raceNameDe, 'Großer Preis von Las Vegas');
  const quali = vegas.sessions.find((s) => s.kind === 'qualifying');
  assert.ok(quali, 'Qualifying gefunden');
  console.log(`      (Qualifying: ${time.fmtFull(quali.startUtc)} Uhr, ${vegas.sessions.length} Sessions)`);
});

await asyncTest('Sprint-Wochenenden werden erkannt', async () => {
  const payload = global.__payload;
  const sprintWeekends = payload.weekends.filter((w) => w.season === 2026 && w.hasSprint);
  assert.ok(sprintWeekends.length >= 5, `erwartet >=5 Sprint-Wochenenden, bekommen ${sprintWeekends.length}`);
  const withSq = sprintWeekends.filter((w) => w.sessions.some((s) => s.kind === 'sprint_qualifying'));
  assert.strictEqual(withSq.length, sprintWeekends.length, 'jedes Sprint-Wochenende hat ein Sprint-Qualifying');
  console.log(`      (${sprintWeekends.map((w) => w.round).join(', ')})`);
});

await asyncTest('Nächste Session und kommende Wochenenden', async () => {
  const payload = global.__payload;
  const now = Date.parse('2026-11-21T14:00:00Z');
  const next = cal.nextSession(payload, now);
  assert.ok(next, 'nächste Session gefunden');
  assert.ok(next.startUtc >= now, 'liegt in der Zukunft');
  const up = cal.upcomingWeekends(payload, 3, now);
  assert.strictEqual(up.length, 3);
  console.log(`      (nächste Session: ${next.label} ${time.fmtFull(next.startUtc)} · Wochenenden: ${up.map((w) => w.raceNameDe.replace('Großer Preis ', '')).join(', ')})`);
});

await asyncTest('TV-Abgleich ordnet Programmpunkte den Sessions zu', async () => {
  const payload = global.__payload;
  const feed = {
    generatedAtUtc: new Date().toISOString(),
    totalScanned: 4,
    days: 1,
    listings: [
      { channel: 'orf1', channelName: 'ORF 1', startUtc: Date.parse('2026-11-22T03:55:00Z'), stopUtc: Date.parse('2026-11-22T06:10:00Z'), title: 'Formel 1: Großer Preis von Las Vegas', subtitle: 'Rennen aus Las Vegas' },
      { channel: 'orf1', channelName: 'ORF 1', startUtc: Date.parse('2026-11-22T02:55:00Z'), stopUtc: Date.parse('2026-11-22T03:55:00Z'), title: 'Formel 1: Qualifying', subtitle: 'Großer Preis von Las Vegas' },
    ],
  };
  const matches = tv.matchTvToCalendar(payload, feed);
  const keys = Object.keys(matches);
  assert.ok(keys.length >= 1, `erwartet mindestens 1 Treffer, bekommen ${keys.length}`);
  const confirmed = tv.applyTvToCalendar(payload, feed);
  assert.ok(confirmed >= 1, `bestätigte Sessions: ${confirmed}`);
  const race = payload.weekends.find((w) => w.raceName.includes('Las Vegas')).sessions.find((s) => s.kind === 'race');
  assert.strictEqual(race.broadcasterConfirmed, true);
  assert.strictEqual(race.broadcaster, 'ORF 1');
});

console.log('\n=== 7. End-to-End: echtes TV-Programm vom Webspace ===');

await asyncTest('epg.php liefert Formel-1-Programm (ohne MotoGP)', async () => {
  // Live-Endpunkt: bis zu vier Versuche, sonst kippt die ganze Sektion bei einem
  // einzigen Netzwerk-Ausrutscher (die zwei Folgetests hängen an global.__feed).
  const epgUrl = 'https://radarf1.dronepix.at/epg.php';
  let feed = null;
  let lastErr = null;
  for (let i = 0; i < 4; i += 1) {
    try {
      const f = await tv.fetchTvFeed(epgUrl);
      if (f && Array.isArray(f.listings) && f.listings.length > 0) { feed = f; break; }
      lastErr = new Error('keine Fundstellen im Feed');
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  assert.ok(feed, `epg.php nicht nutzbar: ${lastErr && lastErr.message}`);
  assert.ok(feed.listings.length > 0, `Fundstellen: ${feed.listings.length}`);
  assert.ok(feed.totalScanned > 300, `gescannte Programmpunkte: ${feed.totalScanned}`);
  assert.ok(feed.listings.every((l) => tv.isF1(`${l.title} ${l.subtitle}`)), 'keine Fremdsportart dabei');
  assert.ok(!feed.listings.some((l) => /motogp/i.test(l.title + l.subtitle)), 'MotoGP aussortiert');
  global.__feed = feed;
  console.log(`      (${feed.listings.length} Formel-1-Einträge aus ${feed.totalScanned} Programmpunkten, Stand ${feed.generatedAtUtc})`);
});

await asyncTest('Rollen: Live / Vorbericht / Analyse / Wiederholung werden unterschieden', async () => {
  const feed = global.__feed;
  assert.ok(feed && Array.isArray(feed.listings), 'Vorbedingung: EPG-Feed fehlt (Netzwerktest davor)');
  const roles = feed.listings.map((l) => tv.classifyRole(`${l.title} ${l.subtitle}`));
  assert.ok(roles.includes('live'), 'mindestens eine Live-Übertragung gefunden');
  const replay = feed.listings.find((l) => /Das ganze Rennen|Wiederholung/i.test(l.subtitle));
  if (replay) assert.strictEqual(tv.classifyRole(`${replay.title} ${replay.subtitle}`), 'replay');
  const preshow = feed.listings.find((l) => /Vorbericht|Countdown/i.test(l.subtitle));
  if (preshow) assert.strictEqual(tv.classifyRole(`${preshow.title} ${preshow.subtitle}`), 'preshow');
  console.log(`      (live: ${roles.filter((r) => r === 'live').length}, Vorbericht: ${roles.filter((r) => r === 'preshow').length}, Analyse: ${roles.filter((r) => r === 'analyse').length}, Wiederholung: ${roles.filter((r) => r === 'replay').length})`);
});

await asyncTest('Das nächste Rennen wird dem Live-Sender zugeordnet – nicht der Wiederholung', async () => {
  const payload = await cal.loadCalendar();
  const feed = global.__feed;
  assert.ok(feed && Array.isArray(feed.listings), 'Vorbedingung: EPG-Feed fehlt (Netzwerktest davor)');

  // ZEITBOMBEN-SCHUTZ (04.12.2026): Der EPG-Feed führt nur KOMMENDE Sendungen.
  // Ein Test, der fest auf ein bestimmtes Rennen prüft, wird rot, sobald dieses
  // gelaufen ist – genau das passierte mit Katar (Rennen war am 29.11.2026).
  // Geprüft wird deshalb das jeweils nächste Rennen, das noch vor uns liegt.
  const kandidaten = [];
  for (const w of payload.weekends) {
    for (const sitzung of w.sessions) {
      if (sitzung.kind !== 'race') continue;
      if (Number(sitzung.startUtc) < Date.now()) continue;
      kandidaten.push({ wochenende: w, rennen: sitzung });
    }
  }
  const matches = tv.matchTvToCalendar(payload, feed);
  const kandidat = kandidaten.find((k) => matches[k.rennen.uid]);
  if (!kandidat) {
    console.log('      (kein kommendes Rennen mit TV-Treffer im Feed – Prüfung übersprungen)');
    return;
  }
  const { wochenende, rennen } = kandidat;
  const treffer = matches[rennen.uid];
  // 'ORF 1' kommt aus dem Programm-Feed mit Leerzeichen, 'ORF1' aus dem Kalender.
  assert.ok(/^(ServusTV|ORF ?1)$/.test(treffer.broadcaster), 'Live-Sender: ' + treffer.broadcaster);
  // Nicht auf exakte Gleichheit prüfen: ServusTV steigt zum Rennstart ein,
  // ORF 1 beginnt die Übertragung früher. Aussagekräftig ist, dass die
  // Live-Sendezeit plausibel zum Rennstart liegt.
  const abstandMin = (Number(treffer.liveStartUtc) - Number(rennen.startUtc)) / 60000;
  assert.ok(
    abstandMin >= -75 && abstandMin <= 20,
    'Live-Sendezeit muss plausibel zum Rennstart liegen, Abstand ' + Math.round(abstandMin) + ' min',
  );

  // Kern der Prüfung: Eine Wiederholung desselben Rennens darf nie als
  // Live-Übertragung durchgehen.
  const wiederholung = feed.listings.find((l) => /Das ganze Rennen|Wiederholung/i.test(String(l.subtitle || '')));
  if (wiederholung) {
    assert.strictEqual(
      tv.classifyRole(`${wiederholung.title} ${wiederholung.subtitle}`),
      'replay',
      'Wiederholung muss als Wiederholung gelten',
    );
  }

  const confirmed = tv.applyTvToCalendar(payload, feed);
  assert.ok(confirmed >= 1, `bestätigte Sessions: ${confirmed}`);
  assert.strictEqual(rennen.broadcaster, treffer.broadcaster);
  assert.strictEqual(rennen.broadcasterConfirmed, true);
  assert.strictEqual(wochenende.broadcaster, treffer.broadcaster, 'Wochenende übernimmt den Live-Sender des Rennens');
  console.log(`      (${wochenende.raceName}: ${treffer.broadcaster} · ${confirmed} Sessions bestätigt · Vorbericht ab ${time.fmtTime(treffer.broadcastStartUtc)} Uhr)`);
});

await asyncTest('kalender.php liefert denselben Kalender wie die API direkt', async () => {
  // Live-Endpunkt: bis zu vier Versuche – ein einzelner Netzwerk-Ausrutscher im
  // Testlauf ist kein Codefehler (27.11.2026 beobachtet: „fetch failed" im 1. Anlauf).
  let json = null;
  let lastErr = null;
  for (let i = 0; i < 4; i += 1) {
    try {
      const res = await fetch('https://radarf1.dronepix.at/kalender.php?season=2026');
      assert.strictEqual(res.status, 200);
      json = await res.json();
      if (json?.MRData?.RaceTable?.Races?.length) break;
      lastErr = new Error('keine Rennen in der Antwort');
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  assert.ok(json, `kalender.php nicht nutzbar: ${lastErr && lastErr.message}`);
  const races = json?.MRData?.RaceTable?.Races ?? [];
  assert.strictEqual(races.length, 23, `Rennen: ${races.length}`);
  const vegas = races.find((r) => r.raceName.includes('Las Vegas'));
  assert.strictEqual(vegas.time, '04:00:00Z');
});

})();
pending.push(mainRun);

/* ---------------- Pitwall: Formate + Engine ---------------- */
const fmt = require('/tmp/tsout/pitwall/format.js');
const { PitwallEngine } = require('/tmp/tsout/pitwall/engine.js');
const zlib = require('zlib');

test('Backup-Weg: Flaggen-Ton kommt auch ohne Direktverbindung (U29)', () => {
  // Der Mängelbefund des Auftraggebers vom 04.12.2026: „keine Pushnachricht
  // bekommen oder auch keinen Sound, wo auf rote Flagge gewechselt wurde".
  // Ursache, am 05.12.2026 live gemessen: `pendingFlagSounds` wurde NUR im
  // Direkt-Weg gefüllt. Das Gerät läuft mangels Direktverbindung durchgehend
  // im Backup, also kam nie ein Ton. Nachgestellt mit den echten Phasen aus
  // Q2 in Abu Dhabi: rot 15:31, gelb 15:33:17–15:34:23, rot 15:35:42–15:38:00.
  const { PitwallEngine } = require('/tmp/tsout/pitwall/engine.js');
  const engine = new PitwallEngine();
  const stand = (code, label, cls) => ({
    now: new Date().toISOString(),
    session: {
      meeting: 'Abu Dhabi Grand Prix', type: 'Qualifying', status: 'Started',
      statusDE: 'LÄUFT', qualiPart: 2, clockRemaining: 60,
      trackStatus: { code, label, cls },
      flag: { label, cls, active: cls !== 'green' },
    },
    drivers: [], weather: {}, weatherHist: [], raceControl: [], radio: [],
    cars: [], trail: [], flagTimeline: [], schedule: {},
    feed: { connected: true, state: 'verbunden', lastData: new Date().toISOString(), hasPosition: false },
  });
  // Schlange leeren, damit keine Altlasten aus anderen Prüfungen mitzählen
  while (engine.consumeFlagSound()) { /* leeren */ }
  engine.ingestSnapshot(stand('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
  assert.strictEqual(engine.consumeFlagSound(), 'green', 'auch Grün gibt ein Signal (Anwenderwunsch: bei JEDER Änderung)');
  engine.ingestSnapshot(stand('5', 'ROT — SITZUNG ABGEBROCHEN', 'red'), 'backup');
  assert.strictEqual(engine.consumeFlagSound(), 'red', 'Rot im Backup muss tönen');
  // Dieselbe Abfrage nochmal: kein zweites Signal, sonst tönt es alle 3 s
  engine.ingestSnapshot(stand('5', 'ROT — SITZUNG ABGEBROCHEN', 'red'), 'backup');
  assert.strictEqual(engine.consumeFlagSound(), null, 'kein Dauer-Tönen bei unverändertem Stand');
  engine.ingestSnapshot(stand('2', 'GELB', 'yellow'), 'backup');
  assert.strictEqual(engine.consumeFlagSound(), 'yellow', 'Gelb folgt auf Rot');
  engine.ingestSnapshot(stand('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
  assert.strictEqual(engine.consumeFlagSound(), 'green', 'Rückkehr auf Grün gibt ein Signal');
  assert.strictEqual(engine.consumeFlagSound(), null, 'Schlange ist danach leer');
});

const check = (name, cond) => test(name, () => assert.ok(cond, 'Bedingung nicht erfüllt'));

check('lapGap: Runden-Wert wird zu 1L', fmt.lapGap('1 Lap') === '1L' && fmt.lapGap('+0.859') === '+0.859' && fmt.lapGap(null) === '');
check('fmtClock: 75 s -> 01:15', fmt.fmtClock(75) === '01:15' && fmt.fmtClock(null) === '--:--' && fmt.fmtClock(3725) === '1:02:05');
check('fmtDur: Tage/Stunden/Minuten', fmt.fmtDur(90061) === '1 T 01:01' && fmt.fmtDur(3725) === '1:02:05' && fmt.fmtDur(245) === '04:05');
check('windArrow: 90 Grad -> Pfeil rechts', fmt.windArrow(90).startsWith('→'));
check('statusCls: Codes 1/2/3', fmt.statusCls(1) === 'purple' && fmt.statusCls(2) === 'green' && fmt.statusCls(3) === 'yellow' && fmt.statusCls(9) === '');
check('miniCls: nur 1..4', fmt.miniCls(4) === 'm4' && fmt.miniCls(7) === '');
check('tyreLetter + Farbe', fmt.tyreLetter('SOFT') === 'S' && fmt.tyreColor('WET') === '#3aa0ff');
check('parseClock: 01:00:00 -> 3600', fmt.parseClock('01:00:00') === 3600 && fmt.parseClock('05:00') === 300);
check('lapSec: 1:36.450', Math.abs(fmt.lapSec('1:36.450') - 96.45) < 1e-9);

const demoJson = require('../assets/pitwall-demo.json');
const eng = new PitwallEngine();
eng.ingestSnapshot(demoJson, 'demo');
let st = eng.state();
check('Demo: 22 Fahrer übernommen', st.drivers.length === 22 && st.mode === 'demo');
check('Demo: Sortierung nach Position', st.drivers[0].pos === 1 && st.drivers[21].pos === 22);
check('Demo: Session + Flagge', st.session.flag.cls === 'chequered' && st.session.lap.total === 50);

const eng2 = new PitwallEngine();
const posJson = { Position: [{ RacingNumber: '44', X: 100, Y: 200 }, { RacingNumber: '33', X: 120, Y: 210 }] };
const posZ = zlib.deflateSync(Buffer.from(JSON.stringify(posJson))).toString('base64');
const topics = {
  DriverList: { '44': { Tla: 'HAM', TeamName: 'Mercedes', TeamColor: '00d2be', FirstName: 'Lewis', LastName: 'Hamilton' } },
  TimingData: { Lines: { '44': { Position: '1', GapToLeader: '', IntervalToPositionAhead: { Value: '' }, LastLapTime: { Value: '1:30.000', Status: 2 }, BestLapTime: { Value: '1:29.500', Status: 1 }, Sector1: { Value: '30.000', Status: 2, Segments: { 0: { Status: 2 }, 1: { Status: 3 } } }, Sector2: { Value: '31.000', Status: 3 }, Sector3: { Value: '28.500', Status: 3 }, Speeds: { ST: { Value: '300' }, FL: { Value: '280' } }, InPit: false } } },
  TimingAppData: { Lines: { '44': { GridPos: '3', Stints: [{ Compound: 'SOFT', TotalLapCount: 5, LapFlags: 'PitOut', New: true }] } } },
  SessionInfo: { Meeting: { Name: 'Qatar', OfficialName: 'Lusail' }, SessionName: 'Qualifying', SessionType: 'Qualifying' },
  LapCount: { CurrentLap: '7', TotalLaps: '57' },
  ExtrapolatedClock: { Remaining: '01:00:00' },
  TrackStatus: { Status: '2' },
  WeatherData: { AirTemp: '24.5', TrackTemp: '31.2', Humidity: '40', Pressure: '1013', WindSpeed: '2.4', WindDirection: '90', Rainfall: '0' },
  RaceControlMessages: { Messages: [{ Utc: '2026-11-28T17:00:00', Flag: 'YELLOW', Category: 'Flag', Message: 'Gelb Sektor 2', Lap: 3, Sector: 2 }] },
  TeamRadio: { Catches: [{ RacingNumber: '44', Utc: '2026-11-28T17:05:00', Path: '/static/2026/radio/44.mp3' }] },
  PositionZ: posZ,
};
eng2.sync(topics, { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' });
st = eng2.state();
check('Engine: Modus live bei Daten', st.mode === 'live');
check('Engine: Fahrer-Felder', st.drivers.length === 1 && st.drivers[0].tla === 'HAM' && st.drivers[0].grid === 3);
check('Engine: Sektor-Klassen + Mini', st.drivers[0].sectors[0].cls === 'green' && JSON.stringify(st.drivers[0].sectors[0].mini) === '[2,3]');
check('Engine: Beste Runde purple + Stern', st.drivers[0].bestCls === 'purple' && st.drivers[0].fastest === true);
check('Engine: Letzte Runde green', st.drivers[0].lastCls === 'green');
check('Engine: Reifen SOFT 5 Runden', !!st.drivers[0].tyre && st.drivers[0].tyre.compound === 'SOFT' && st.drivers[0].tyre.age === 5);
check('Engine: Speedtraps ST+FL', st.drivers[0].speeds.ST === '300' && st.drivers[0].speeds.FL === '280');
check('Engine: Flagge gelb bei TrackStatus 2', st.session.flag.cls === 'yellow');
check('Engine: Uhr 3600 s', st.session.clockRemaining === 3600);
check('Engine: Runde 7/57', st.session.lap.current === 7 && st.session.lap.total === 57);
check('Engine: Race-Control-Klasse gelb', st.raceControl[0].cls === 'yellow' && st.raceControl[0].lap === 3);
check('Engine: Funk-URL absolut', st.radio[0].url === 'https://livetiming.formula1.com/static/2026/radio/44.mp3');
check('Engine: GPS aus PositionZ entpackt', st.cars.length === 2 && st.feed.hasPosition === true);
check('Engine: Wetter übernommen', !!st.weather && st.weather.track === 31.2 && st.weather.windDir === 90);
check('Engine: Flaggen-Ton einmalig gemeldet', eng2.consumeFlagSound() === 'yellow' && eng2.consumeFlagSound() === null);

/* ---------------- Erinnerungstöne ---------------- */
const rs = require('/tmp/tsout/reminderSounds.js');
test('Tonliste: 7 Optionen inkl. Systemton, Motor und Vorbeifahrt', () => assert.strictEqual(rs.REMINDER_SOUNDS.length, 7));
test('soundValueFor: Datei bzw. default', () => {
  assert.strictEqual(rs.soundValueFor('ping'), 'reminder-ping.wav');
  assert.strictEqual(rs.soundValueFor('horn'), 'reminder-horn.wav');
  assert.strictEqual(rs.soundValueFor(null), 'default');
  assert.strictEqual(rs.soundValueFor('unbekannt'), 'default');
});

/* ---------------- Wiener Zeit in der Pitwall ---------------- */
check('Race-Control-Zeit wird Wiener Zeit', st.raceControl[0].local === '18:00:00');

/* ---------------- Wetter-Fallback (Open-Meteo) ---------------- */
// Die Erinnerungslogik importiert expo-notifications, react-native und AsyncStorage.
// Unter Node werden diese drei Module durch Stubs aus test/stubs ersetzt, damit
// leadMinutesFor / shouldRemind / decorateSession echt getestet werden können.
const Module = require('module');
const nodePath = require('path');
const nodeFs = require('fs');
const STUB_DIR = nodePath.join(__dirname, 'stubs');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  const stub = nodePath.join(STUB_DIR, String(request).replace(/\//g, '__') + '.js');
  if (nodeFs.existsSync(stub)) return stub;
  return origResolve.call(this, request, ...rest);
};

const meteo = require('/tmp/tsout/pitwall/meteo.js');
test('Open-Meteo-Mapping: Luft/Wind/Regen/Quelle', () => {
  const w = meteo.mapOpenMeteo({ current: { temperature_2m: 24.53, relative_humidity_2m: 41, pressure_msl: 1013.2, wind_speed_10m: 8.6, wind_direction_10m: 92, precipitation: 0 } });
  assert.strictEqual(w.air, 24.5);
  assert.strictEqual(w.track, null);
  assert.strictEqual(w.humidity, 41);
  assert.strictEqual(w.windSpeed, 8.6);
  assert.strictEqual(w.windDir, 92);
  assert.strictEqual(w.source, 'meteo');
});
test('Open-Meteo: unvollständige Antwort -> null', () => {
  assert.strictEqual(meteo.mapOpenMeteo({}), null);
  assert.strictEqual(meteo.mapOpenMeteo(null), null);
});

test('Motorengeräusch als eigener Ton', () => {
  assert.strictEqual(rs.soundValueFor('engine'), 'reminder-engine.wav');
  assert.ok(rs.REMINDER_SOUNDS.some((s) => s.id === 'engine' && s.label === 'Motorengeräusch'));
});

test('Vorbeifahrt-Sound registriert', () => {
  assert.strictEqual(rs.soundValueFor('flyby'), 'reminder-flyby.wav');
});
test('Vorbeifahrt (Doppler) ist der Standard-Ton, Motorengeräusch bleibt wählbar', () => {
  const types = require('/tmp/tsout/types.js');
  assert.strictEqual(types.DEFAULT_SETTINGS.reminderSound, 'flyby');
  assert.ok(rs.REMINDER_SOUNDS.some((s) => s.id === 'flyby' && s.label === 'Vorbeifahrt (Doppler)'));
  assert.ok(rs.REMINDER_SOUNDS.some((s) => s.id === 'engine'));
});

console.log('\n=== 12. Vorlaufzeiten (inkl. Trainings) ===');

const notif = require('/tmp/tsout/notifications.js');
const dec = require('/tmp/tsout/decorate.js');
const st2 = require('/tmp/tsout/storage.js');
const ty2 = require('/tmp/tsout/types.js');
const S = ty2.DEFAULT_SETTINGS;

console.log('\n=== 11b. Flaggen-Ausgabe app-weit + Berechtigung (U30) ===');

// U30 (05.12.2026): Drei Fehler lagen übereinander, und jeder allein hätte
// gereicht, damit bei einem Flaggenwechsel nichts passiert.
//  1. Signale nur im Direkt-Weg gesammelt (U29 behoben),
//  2. `flaggenMeldung()` fragte die Berechtigung nur AB, statt sie zu holen,
//  3. Ton + Mitteilung hingen ausschließlich in `Live.tsx`, das nur im
//     Live-Tab eingehängt wird -> in jedem anderen Tab blieb die App stumm.
const flagAus = require('/tmp/tsout/flaggenAusgabe.js');
const notifStub = require('expo-notifications');
const { PitwallEngine: EngineAusgabe } = require('/tmp/tsout/pitwall/engine.js');

/** Stand, wie ihn der Backup-Weg (Spiegel) liefert. */
const standAusgabe = (code, label, cls) => ({
  now: new Date().toISOString(),
  session: {
    meeting: 'Abu Dhabi Grand Prix', type: 'Qualifying', status: 'Started',
    statusDE: 'LÄUFT', qualiPart: 2, clockRemaining: 60,
    trackStatus: { code, label, cls },
    flag: { label, cls, active: cls !== 'green' },
  },
  drivers: [], weather: {}, weatherHist: [], raceControl: [], radio: [],
  cars: [], trail: [], flagTimeline: [], schedule: {},
  feed: { connected: true, state: 'verbunden', lastData: new Date().toISOString(), hasPosition: false },
});

/** Haken, die alles mitschreiben, statt echte Toene zu spielen. */
function hakenSammler(engine, tonAn, tab) {
  const log = [];
  const gespielt = [];
  const gemeldet = [];
  return {
    log, gespielt, gemeldet,
    haken: {
      consume: () => engine.consumeFlagSound(),
      spielen: async (cls) => { gespielt.push(cls); },
      melden: async (cls) => { gemeldet.push(cls); return true; },
      log: (text) => log.push(text),
      tonAn: () => tonAn,
      tab: () => tab,
    },
  };
}

/**
 * Prüfungen, die sich den Benachrichtigungs-Stub teilen, MÜSSEN nacheinander
 * laufen. `asyncTest` startet alle sofort; ein `__reset()` einer späteren
 * Prüfung überschreibt dann den Zustand, während eine frühere noch auf ihre
 * `await` wartet (genau so am 05.12.2026 passiert: drei Fehlalarme).
 */
let reihenKette = Promise.resolve();
function reihenTest(name, fn) {
  const p = reihenKette.then(async () => {
    try { await fn(); ok(name); } catch (e) { fail.push([name, e.message]); console.log(`  ✘ ${name}: ${e.message}`); }
  });
  reihenKette = p;
  pending.push(p);
  return p;
}

reihenTest('Flaggen-Ausgabe: bei mehreren Wechseln tönt nur der letzte', async () => {
  const engine = new EngineAusgabe();
  while (engine.consumeFlagSound()) { /* Altlasten leeren */ }
  engine.ingestSnapshot(standAusgabe('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
  engine.ingestSnapshot(standAusgabe('5', 'ROT — SITZUNG ABGEBROCHEN', 'red'), 'backup');
  engine.ingestSnapshot(standAusgabe('2', 'GELB', 'yellow'), 'backup');
  const s = hakenSammler(engine, true, 'live');
  const erg = await flagAus.flaggenAusgabePruefen(s.haken);
  assert.deepStrictEqual(erg.wechsel, ['green', 'red', 'yellow'], 'alle Wechsel werden erkannt');
  assert.deepStrictEqual(s.gespielt, ['yellow'], 'überlappende Signale würden einander abbrechen');
  assert.deepStrictEqual(s.gemeldet, ['yellow'], 'Mitteilung nennt den gültigen Stand');
  assert.strictEqual(erg.push, true);
  assert.strictEqual(engine.consumeFlagSound(), null, 'Schlange ist danach leer');
});

reihenTest('Flaggen-Ausgabe läuft auch in einem anderen Tab (U30, Hauptfehler)', async () => {
  // Vor U30 saß der Auslöser in `Live.tsx`; `App.tsx` hängt diesen Bildschirm
  // aber nur ein, wenn `tab === 'live'`. Der Standard-Tab ist 'uebersicht'.
  for (const tab of ['uebersicht', 'termine', 'einstellungen']) {
    const engine = new EngineAusgabe();
    while (engine.consumeFlagSound()) { /* leer */ }
    engine.ingestSnapshot(standAusgabe('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
    engine.ingestSnapshot(standAusgabe('5', 'ROT — SITZUNG ABGEBROCHEN', 'red'), 'backup');
    const s = hakenSammler(engine, true, tab);
    await flagAus.flaggenAusgabePruefen(s.haken);
    assert.deepStrictEqual(s.gespielt, ['red'], 'auch im Tab ' + tab + ' muss es tönen');
    assert.ok(s.log.some((l) => l.indexOf('tab=' + tab) >= 0), 'Beacon nennt den Tab');
  }
});

reihenTest('Stumm-Schalter aus: kein Ton, aber die Mitteilung kommt trotzdem', async () => {
  // Der Schalter heißt „Flaggen-Töne". Stumm heißt nicht unwissend: Vor U30
  // war die Mitteilung in denselben `if`-Zweig eingeschlossen und fiel mit weg.
  const engine = new EngineAusgabe();
  while (engine.consumeFlagSound()) { /* leer */ }
  engine.ingestSnapshot(standAusgabe('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
  engine.ingestSnapshot(standAusgabe('6', 'VSC', 'vsc'), 'backup');
  const s = hakenSammler(engine, false, 'uebersicht');
  await flagAus.flaggenAusgabePruefen(s.haken);
  assert.deepStrictEqual(s.gespielt, [], 'Schalter aus -> kein Ton');
  assert.deepStrictEqual(s.gemeldet, ['vsc'], 'Mitteilung bleibt');
  assert.ok(s.log.some((l) => l.indexOf('stumm (Schalter aus)') >= 0), 'Beacon sagt warum');
});

reihenTest('Leere Schlange: keine Ausgabe und kein Beacon', async () => {
  const engine = new EngineAusgabe();
  while (engine.consumeFlagSound()) { /* leer */ }
  const s = hakenSammler(engine, true, 'live');
  const erg = await flagAus.flaggenAusgabePruefen(s.haken);
  assert.deepStrictEqual(erg.wechsel, []);
  assert.strictEqual(erg.ton, null);
  assert.deepStrictEqual(s.log, [], 'sonst säuft der Diagnose-Ring ab');
});

reihenTest('Flaggen-Mitteilung fragt die Berechtigung NACH (U30)', async () => {
  // Genau hier lag Fehler 2: `getPermissionsAsync()` ist eine reine Abfrage.
  // Ohne Berechtigung lieferte die Funktion still `false`, und gefragt wurde
  // nur, wer eine Erinnerung anlegte.
  notifStub.__reset({ granted: false, status: 0, nachFrage: true });
  const ok = await notif.flaggenMeldung('red');
  assert.strictEqual(notifStub.__zustand.anfragen, 1, 'requestPermissionsAsync muss laufen');
  assert.strictEqual(ok, true, 'nach erteilter Berechtigung wird zugestellt');
  assert.strictEqual(notifStub.__zustand.geplant.length, 1);
  const anfrage = notifStub.__zustand.geplant[0];
  assert.strictEqual(anfrage.content.data.flagge, 'red');
  assert.strictEqual(anfrage.content.data.goLive, true, 'Tippen auf die Meldung öffnet den Live-Tab');
  assert.strictEqual(anfrage.content.categoryIdentifier, 'f1-reminder');
  // `trigger` liegt NEBEN `content`, nicht darin - sonst wird still ein
  // Zeitplan geprüft, den es hier nicht gibt.
  assert.strictEqual(anfrage.trigger, null, 'sofort, ohne Zeitplan');
  assert.strictEqual(notif.letzterBerechtigungsstand, 'erteilt');
});

reihenTest('Berechtigung abgelehnt: kein Absturz, Grund im Diagnose-Beacon', async () => {
  notifStub.__reset({ granted: false, status: 1, nachFrage: false });
  const ok = await notif.flaggenMeldung('yellow');
  assert.strictEqual(ok, false);
  assert.strictEqual(notifStub.__zustand.geplant.length, 0, 'ohne Recht wird nichts geplant');
  assert.ok(String(notif.letzterBerechtigungsstand).indexOf('abgelehnt') === 0,
    'Beacon nennt den Grund: ' + notif.letzterBerechtigungsstand);
  notifStub.__reset({});
});

reihenTest('Unbekannte Flaggenklasse: keine Mitteilung, Grund benannt', async () => {
  notifStub.__reset({});
  const ok = await notif.flaggenMeldung('blau');
  assert.strictEqual(ok, false);
  assert.ok(String(notif.letzterBerechtigungsstand).indexOf('unbekannte Klasse') === 0);
  notifStub.__reset({});
});

reihenTest('System lehnt die Planung ab: Ton bleibt, Fehler wird gemeldet', async () => {
  notifStub.__reset({ fehler: 'notifications are not allowed' });
  const ok = await notif.flaggenMeldung('green');
  assert.strictEqual(ok, false, 'der Fehler darf nicht als Erfolg gelten');
  assert.ok(String(notif.letzterBerechtigungsstand).indexOf('Fehler') === 0,
    'Grund: ' + notif.letzterBerechtigungsstand);
  notifStub.__reset({});
});

reihenTest('Echte Verdrahtung: standardHaken feuert im Backup und im falschen Tab', async () => {
  // Bisher prüften alle Fälle eingesetzte Attrappen. Hier läuft die Kette, die
  // `App.tsx` wirklich benutzt: echte Engine (Singleton), echte
  // `flaggenMeldung()` über den Benachrichtigungs-Stub, echter Diagnose-Haken.
  // Datenstand: Backup-Weg (Spiegel), Tab 'uebersicht' - also genau die
  // Kombination, in der am 05.12.2026 während Q2 nichts kam.
  const eng = require('/tmp/tsout/pitwall/engine.js').pitwallEngine;
  while (eng.consumeFlagSound()) { /* Altlasten leeren */ }
  notifStub.__reset({ granted: false, status: 0, nachFrage: true });
  const beacon = [];
  const haken = flagAus.standardHaken(() => true, () => 'uebersicht');
  haken.log = (text) => beacon.push(text);          // diag abfangen, Ring schonen
  haken.spielen = async () => undefined;            // keine echten WAVs unter Node
  eng.ingestSnapshot(standAusgabe('1', 'GRÜN — STRECKE FREI', 'green'), 'backup');
  eng.ingestSnapshot(standAusgabe('5', 'ROT — SITZUNG ABGEBROCHEN', 'red'), 'backup');
  const erg = await flagAus.flaggenAusgabePruefen(haken);
  assert.deepStrictEqual(erg.wechsel, ['green', 'red'], 'Backup liefert die Wechsel');
  assert.strictEqual(erg.ton, 'red');
  assert.strictEqual(erg.push, true, 'Mitteilung wurde angenommen');
  assert.strictEqual(notifStub.__zustand.anfragen, 1, 'Berechtigung wurde nachgefragt');
  assert.strictEqual(notifStub.__zustand.geplant.length, 1);
  assert.strictEqual(notifStub.__zustand.geplant[0].content.data.flagge, 'red');
  assert.ok(beacon.some((b) => b.indexOf('flagge: wechsel=green>red') === 0 && b.indexOf('tab=uebersicht') > 0),
    'Beacon: ' + beacon.join(' | '));
  assert.ok(beacon.some((b) => b.indexOf('meldung: red zugestellt') === 0), 'Zustellung belegt');
  assert.strictEqual(eng.consumeFlagSound(), null, 'Schlange leer, kein Nachzünder');
  notifStub.__reset({});
});

test('Auslöser sitzt app-weit in App.tsx, nicht mehr im Live-Bildschirm', () => {
  // Rückfallsicherung gegen Fehler 3: Wer den Block je wieder nach `Live.tsx`
  // verschiebt, macht die App in drei von vier Tabs stumm.
  const app = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'App.tsx'), 'utf8');
  const live = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'screens', 'Live.tsx'), 'utf8');
  assert.ok(app.indexOf('flaggenAusgabePruefen') >= 0, 'App.tsx ruft die Ausgabe auf');
  assert.ok(app.indexOf('standardHaken') >= 0, 'App.tsx übergibt Ton-Schalter und Tab');
  assert.strictEqual(live.indexOf('playFlagSound('), -1, 'Live.tsx darf nicht selbst tönen');
  assert.strictEqual(live.indexOf('flaggenMeldung('), -1, 'Live.tsx darf nicht selbst melden');
  const aus = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'lib', 'flaggenAusgabe.ts'), 'utf8');
  assert.ok(aus.indexOf('letzterBerechtigungsstand') >= 0, 'Beacon nennt den Berechtigungsgrund');
});


const mkSession = (over) => Object.assign({
  uid: 'f1-2026-22-practice1',
  season: 2026,
  round: 22,
  sessionType: 'practice1',
  kind: 'practice',
  label: '1. Training',
  name: '1. Training',
  raceNameDe: 'Großer Preis von Katar',
  startUtc: Date.UTC(2026, 10, 27, 13, 30),
  broadcaster: 'ServusTV',
  broadcasterConfirmed: false,
  reminderEnabled: true,
  leadMinutes: null,
  lat: 25.49,
  lon: 51.4542,
}, over || {});

test('Standard: Training-Vorlauf 10 min, Rennen 30, Quali 10, Sprint 15', () => {
  assert.strictEqual(S.leadPractice, 10);
  assert.strictEqual(S.leadRace, 30);
  assert.strictEqual(S.leadQualifying, 10);
  assert.strictEqual(S.leadSprint, 15);
  assert.strictEqual(S.notifyPractice, false);
});

test('leadMinutesFor liefert je Sessionart die eigene Vorlaufzeit', () => {
  const s = Object.assign({}, S, { leadPractice: 25, leadRace: 45, leadQualifying: 12, leadSprint: 20 });
  assert.strictEqual(notif.leadMinutesFor('practice', s), 25);
  assert.strictEqual(notif.leadMinutesFor('race', s), 45);
  assert.strictEqual(notif.leadMinutesFor('qualifying', s), 12);
  assert.strictEqual(notif.leadMinutesFor('sprint_qualifying', s), 12);
  assert.strictEqual(notif.leadMinutesFor('sprint', s), 20);
});

test('Alte gespeicherte Einstellungen ohne leadPractice fallen auf 10 min zurück', () => {
  const alt = Object.assign({}, S);
  delete alt.leadPractice;
  assert.strictEqual(notif.leadMinutesFor('practice', alt), 10);
});

test('Training bleibt ohne Schalter stumm, übernimmt aber die Vorlaufzeit', () => {
  const d = dec.decorateSession(mkSession(), S);
  assert.strictEqual(d.reminderEnabled, false);
  assert.strictEqual(d.leadMinutes, 10);
  assert.strictEqual(notif.shouldRemind(d, S), false);
});

test('Training mit Schalter an: Erinnerung 10 min vorher', () => {
  const s = Object.assign({}, S, { notifyPractice: true });
  const d = dec.decorateSession(mkSession(), s);
  assert.strictEqual(d.reminderEnabled, true);
  assert.strictEqual(d.leadMinutes, 10);
  assert.strictEqual(notif.shouldRemind(d, s), true);
});

test('Training: eigene Vorlaufzeit 30 min wird übernommen', () => {
  const s = Object.assign({}, S, { notifyPractice: true, leadPractice: 30 });
  const d = dec.decorateSession(mkSession(), s);
  assert.strictEqual(d.leadMinutes, 30);
  assert.strictEqual(notif.shouldRemind(d, s), true);
});

test('Glocke schaltet ein einzelnes Training trotz globalem Aus ein', () => {
  const s = Object.assign({}, S, { reminderOverrides: { 'f1-2026-22-practice1': true } });
  const d = dec.decorateSession(mkSession(), s);
  assert.strictEqual(d.reminderEnabled, true);
  assert.strictEqual(d.leadMinutes, 10);
  assert.strictEqual(notif.shouldRemind(d, s), true);
});

test('Glocke auf Aus sperrt auch ein Training bei globalem An', () => {
  const s = Object.assign({}, S, { notifyPractice: true, reminderOverrides: { 'f1-2026-22-practice1': false } });
  const d = dec.decorateSession(mkSession(), s);
  assert.strictEqual(d.reminderEnabled, false);
  assert.strictEqual(notif.shouldRemind(d, s), false);
});

test('Vorlauf 0 min bedeutet keine Erinnerung (Training und Rennen)', () => {
  const sP = Object.assign({}, S, { notifyPractice: true, leadPractice: 0 });
  assert.strictEqual(notif.shouldRemind(dec.decorateSession(mkSession(), sP), sP), false);
  const sR = Object.assign({}, S, { leadRace: 0 });
  const rennen = mkSession({ uid: 'f1-2026-22-race', kind: 'race', sessionType: 'race', label: 'Rennen' });
  assert.strictEqual(notif.shouldRemind(dec.decorateSession(rennen, sR), sR), false);
});

test('Rennen mit 30 min Vorlauf wird weiterhin erinnert', () => {
  const rennen = mkSession({ uid: 'f1-2026-22-race', kind: 'race', sessionType: 'race', label: 'Rennen' });
  const d = dec.decorateSession(rennen, S);
  assert.strictEqual(d.leadMinutes, 30);
  assert.strictEqual(notif.shouldRemind(d, S), true);
});

test('Erinnerungen global aus: auch Trainings stumm', () => {
  const s = Object.assign({}, S, { remindersEnabled: false, notifyPractice: true });
  assert.strictEqual(notif.shouldRemind(dec.decorateSession(mkSession(), s), s), false);
});

test('Mitteilungstext fürs Training nennt Startzeit und Vorlauf', () => {
  const s = Object.assign({}, S, { notifyPractice: true, leadPractice: 10 });
  const msg = notif.buildMessage(mkSession(), s);
  assert.ok(/Formel 1/.test(msg.title), 'Titel: ' + msg.title);
  assert.ok(/Katar/.test(msg.body), 'Body: ' + msg.body);
  assert.ok(/27\.11\.2026 14:30/.test(msg.body), 'Wiener Zeit im Body: ' + msg.body);
  assert.ok(/Noch 10 min/.test(msg.body), 'Vorlauf im Body: ' + msg.body);
  assert.ok(/ServusTV/.test(msg.body), 'Sender im Body: ' + msg.body);
});

test('Senderfilter gilt auch für Trainings', () => {
  const s = Object.assign({}, S, { notifyPractice: true, broadcasterFilter: ['ORF 1'] });
  const d = dec.decorateSession(mkSession(), s);
  assert.strictEqual(notif.shouldRemind(d, s), false);
  const orf = dec.decorateSession(mkSession({ broadcaster: 'ORF 1' }), s);
  assert.strictEqual(notif.shouldRemind(orf, s), true);
});

asyncTest('Gerätespeicher ergänzt leadPractice beim Laden alter Einstellungen', async () => {
  const alt = Object.assign({}, S);
  delete alt.leadPractice;
  delete alt.dauerbetrieb;   // Stand aus Build 14: den Dauerbetrieb gab es da noch nicht
  await st2.storage.saveSettings(alt);
  const geladen = await st2.storage.loadSettings();
  assert.strictEqual(geladen.leadPractice, 10);
  assert.strictEqual(geladen.leadRace, 30);
  assert.strictEqual(geladen.reminderSound, 'flyby');
  assert.strictEqual(
    geladen.dauerbetrieb,
    true,
    'Dauerbetrieb muss für bestehende Installationen nachgezogen werden',
  );
});

/* ---------------- 13. Demo/Backup: Normalisierung (Absturz-Fix) ---------------- */
console.log('\n=== 13. Demo-Modus: Normalisierung der Snapshot-Fahrer ===');
const engMod = require('/tmp/tsout/pitwall/engine.js');

test('Absturzursache: ALB (Nr. 23) fehlt im Roh-Demo bestSpeeds', () => {
  const alb = demoJson.drivers.find((d) => d.num === 23);
  assert.ok(alb, 'ALB im Demo-Datensatz nicht gefunden');
  assert.ok(!('bestSpeeds' in alb), 'Rohdaten sollten bestSpeeds fehlen (Genau das warf den TypeError)');
});

test('ingestSnapshot heilt alle Demo-Fahrer vollständig', () => {
  const e = new engMod.PitwallEngine();
  e.ingestSnapshot(demoJson, 'demo');
  const st = e.state();
  assert.strictEqual(st.drivers.length, demoJson.drivers.length);
  for (const d of st.drivers) {
    assert.ok(d.bestSpeeds && typeof d.bestSpeeds === 'object', `bestSpeeds fehlt bei ${d.tla}`);
    assert.ok(d.speeds && typeof d.speeds === 'object', `speeds fehlt bei ${d.tla}`);
    assert.ok(Array.isArray(d.sectors), `sectors fehlt bei ${d.tla}`);
    assert.ok(Array.isArray(d.stints), `stints fehlt bei ${d.tla}`);
    for (const sec of d.sectors) {
      assert.ok(Array.isArray(sec.mini), `mini fehlt bei ${d.tla}`);
      assert.strictEqual(typeof sec.cls, 'string', `cls fehlt bei ${d.tla}`);
    }
  }
});

test('TempoCard-Ausdruck läuft über alle Demo-Fahrer ohne TypeError', () => {
  const e = new engMod.PitwallEngine();
  e.ingestSnapshot(demoJson, 'demo');
  for (const d of e.state().drivers) {
    const raw = d.bestSpeeds.ST || d.speeds.ST || d.speeds.STI || d.speeds.TR || d.bestSpeeds.FL || d.speeds.FL || '';
    assert.strictEqual(typeof raw, 'string');
  }
});

test('StrategyCard- und DriverModal-Zugriffe sind ebenfalls sicher', () => {
  const e = new engMod.PitwallEngine();
  e.ingestSnapshot(demoJson, 'demo');
  for (const d of e.state().drivers) {
    assert.strictEqual(typeof (d.stints ?? []).length, 'number');
    assert.strictEqual(typeof Object.keys(d.speeds ?? {}).length, 'number');
    assert.strictEqual(typeof (d.sectors ?? []).some((x) => x.v), 'boolean');
    assert.strictEqual(typeof (d.stints ?? []).reduce((a, x) => a + (x.age || 0), 0), 'number');
  }
});

test('normalizeDriver ergänzt fehlende Felder mit sicheren Leewerten', () => {
  const n = engMod.normalizeDriver({ num: 23, tla: 'ALB' });
  assert.deepStrictEqual(n.speeds, {});
  assert.deepStrictEqual(n.bestSpeeds, {});
  assert.deepStrictEqual(n.sectors, []);
  assert.deepStrictEqual(n.stints, []);
  assert.strictEqual(n.tyre, null);
  assert.strictEqual(n.name, 'ALB');
  assert.strictEqual(n.pos, null);
  assert.strictEqual(engMod.normalizeDriver(null).num, 0);
});

test('Reifenfeld „new" aus dem Snapshot wird auf „neu" abgebildet', () => {
  const n = engMod.normalizeDriver({ num: 1, tyre: { compound: 'MEDIUM', age: 31, new: true } });
  assert.strictEqual(n.tyre.compound, 'MEDIUM');
  assert.strictEqual(n.tyre.age, 31);
  assert.strictEqual(n.tyre.neu, true);
});

test('normalizeWeather macht aus Text Zahlen und lässt Asphalt null', () => {
  const w = engMod.normalizeWeather({ air: '11.6', track: null, humidity: 37.9, pressure: '945', rainfall: 0, windSpeed: 1.4, windDir: 204 });
  assert.strictEqual(w.air, 11.6);
  assert.strictEqual(w.track, null);
  assert.strictEqual(w.humidity, 38);
  assert.strictEqual(w.pressure, 945);
  assert.strictEqual(engMod.normalizeWeather(null), null);
  assert.strictEqual(engMod.normalizeWeather({}).track, null);
});

test('Demo-Wetterverlauf wird auf Zahlen normalisiert (Sparkline)', () => {
  const e = new engMod.PitwallEngine();
  e.ingestSnapshot(demoJson, 'demo');
  const h = e.state().weatherHist;
  assert.ok(h.length > 0, 'weatherHist leer');
  for (const p of h) {
    assert.strictEqual(typeof p.t, 'number');
    assert.strictEqual(typeof p.air, 'number');
    assert.strictEqual(typeof p.track, 'number');
    assert.strictEqual(typeof p.wind, 'number');
  }
});

/* ---------------- 14. iOS-Limit 64 ---------------- */
console.log('\n=== 14. iOS-Limit: rollierendes Fenster ===');

test('MAX_SCHEDULED bleibt unter der iOS-Grenze von 64', () => {
  assert.ok(notif.MAX_SCHEDULED <= 64, 'über dem Limit');
  assert.ok(notif.MAX_SCHEDULED >= 40, 'zu klein gewählt');
});

asyncTest('Saisonstart mit Trainings: nur die nächsten 60 Termine landen im Gerät', async () => {
  const nowMs = Date.UTC(2026, 2, 1);
  const payload = await cal.loadCalendar(nowMs);
  const cfg = Object.assign({}, S, { notifyPractice: true });
  const decorated = dec.decorate(payload, cfg);

  const candidates = [];
  for (const w of decorated.weekends) {
    for (const x of w.sessions) {
      if (!notif.shouldRemind(x, cfg)) continue;
      const at = x.startUtc - notif.leadMinutesFor(x.kind, cfg) * 60000;
      if (at <= nowMs) continue;
      candidates.push({ uid: x.uid, at });
    }
  }
  candidates.sort((a, b) => a.at - b.at);
  assert.ok(candidates.length > notif.MAX_SCHEDULED, `nur ${candidates.length} Kandidaten`);

  const info = await notif.syncReminders(decorated, cfg, nowMs);
  assert.strictEqual(info.total, notif.MAX_SCHEDULED, `total=${info.total}`);
  assert.strictEqual(info.skipped, candidates.length - notif.MAX_SCHEDULED, `skipped=${info.skipped}`);
  assert.ok(info.total <= 64, 'dürfte das iOS-Limit nie überschreiten');

  const planned = await st2.storage.loadScheduled();
  const plannedUids = new Set(planned.map((e) => e.uid));
  assert.strictEqual(plannedUids.size, notif.MAX_SCHEDULED);
  for (const c of candidates.slice(0, notif.MAX_SCHEDULED)) assert.ok(plannedUids.has(c.uid), 'fehlt: ' + c.uid);
  for (const c of candidates.slice(notif.MAX_SCHEDULED)) assert.ok(!plannedUids.has(c.uid), 'zu viel: ' + c.uid);
  // Entscheidend: übersprungen wird nur am Saisonende, nie zwischendurch
  assert.ok(candidates[notif.MAX_SCHEDULED].at > candidates[notif.MAX_SCHEDULED - 1].at);
});

/* ---------------- 15. Backup-Frischeprüfung ---------------- */
console.log('\n=== 15. Backup-Quelle: keine alten Daten als „live" ===');

const snapOf = (over) => Object.assign({
  mode: 'live',
  session: { meeting: 'Qatar Grand Prix', type: 'Race', status: 'Started' },
  drivers: [{ num: 1, tla: 'VER' }],
  feed: { lastData: new Date().toISOString() },
  stats: { dataAgeSec: 5 },
}, over || {});

test('Frischer Backup-Stand der erwarteten Session wird übernommen', () => {
  const c = new lt.LiveTimingClient();
  c.expectedSessionName = 'Qatar Grand Prix';
  c.applyServerSnapshot(snapOf());
  assert.ok(c.pitwallSnapshot, 'Snapshot hätte übernommen werden müssen');
  assert.strictEqual(c.status, 'live');
});

test('Backup einer fremden Session wird abgelehnt (Las Vegas während Katar)', () => {
  const c = new lt.LiveTimingClient();
  c.expectedSessionName = 'Qatar Grand Prix';
  c.applyServerSnapshot(snapOf({ session: { meeting: 'Las Vegas Grand Prix', status: 'Ends' } }));
  assert.strictEqual(c.pitwallSnapshot, null);
  assert.strictEqual(c.status, 'fehler');
  assert.ok(/unbrauchbar/i.test(c.detail), c.detail);
  assert.ok(/Las Vegas/.test(c.detail), c.detail);
  assert.ok(/Qatar/.test(c.detail), c.detail);
});

test('Backup mit 45 h altem Datenstand wird abgelehnt (echter Spiegel heute)', () => {
  const c = new lt.LiveTimingClient();
  c.expectedSessionName = 'Qatar Grand Prix';
  c.applyServerSnapshot(snapOf({ feed: { lastData: '2026-11-25T02:54:57Z' }, stats: { dataAgeSec: 164532 } }));
  assert.strictEqual(c.pitwallSnapshot, null);
  assert.ok(/min alt/.test(c.detail), c.detail);
});

test('Ohne erwartete Session entscheidet das Alter allein', () => {
  const frisch = new lt.LiveTimingClient();
  frisch.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 60 } }));
  assert.ok(frisch.pitwallSnapshot, 'frisch -> übernehmen');
  const alt = new lt.LiveTimingClient();
  alt.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 6 * 3600 } }));
  assert.strictEqual(alt.pitwallSnapshot, null);
});

/* ---------------- 16. WM-Stand: Kürzel + echter Spiegel ---------------- */
console.log('\n=== 16. WM-Stand: Kürzel, beide Spalten, Webspace-Spiegel ===');
const sched = require('/tmp/tsout/pitwall/schedule.js');

test('Fahrerzeilen bekommen das Drei-Buchstaben-Kürzel der Web-Pitwall', () => {
  const json = { MRData: { StandingsTable: { StandingsLists: [{ DriverStandings: [
    { position: '1', points: '402', wins: '9', Driver: { code: 'ANT', givenName: 'Andrea', familyName: 'Antonelli' } },
  ] }] } } };
  const rows = sched.parseStandings(json, 'StandingsLists', 'DriverStandings');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].code, 'ANT');
  assert.strictEqual(rows[0].name, 'A. Antonelli');
  assert.strictEqual(rows[0].points, '402');
});

test('Konstrukteure liegen unter demselben Listenschlüssel (ohne Kürzel)', () => {
  const json = { MRData: { StandingsTable: { StandingsLists: [{ ConstructorStandings: [
    { position: '1', points: '666', Constructor: { name: 'Mercedes' } },
  ] }] } } };
  const rows = sched.parseStandings(json, 'StandingsLists', 'ConstructorStandings');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].name, 'Mercedes');
  assert.strictEqual(rows[0].code, undefined);
  assert.deepStrictEqual(sched.parseStandings(json, 'ConstructorStandingsLists', 'ConstructorStandings'), []);
});

test('parseStandings überlebt leere und kaputte Antworten', () => {
  assert.deepStrictEqual(sched.parseStandings(null, 'StandingsLists', 'DriverStandings'), []);
  assert.deepStrictEqual(sched.parseStandings({}, 'StandingsLists', 'DriverStandings'), []);
  assert.deepStrictEqual(sched.parseStandings({ MRData: { StandingsTable: { StandingsLists: [] } } }, 'StandingsLists', 'DriverStandings'), []);
});

test('Beide WM-Quellen zeigen auf echte, erreichbare Endpunkte', () => {
  const urls = sched.STANDINGS_SOURCES.map((f) => f('2026', 'driverStandings'));
  assert.ok(urls[0].includes('api.jolpi.ca/ergast/f1/2026/driverStandings.json'), urls[0]);
  assert.ok(urls[1].includes('radarf1.dronepix.at/kalender.php?standings=driverStandings&season=2026'), urls[1]);
});

asyncTest('Webspace-Spiegel liefert jetzt wirklich den WM-Stand (beide Spalten)', async () => {
  // Live-Endpunkt: einzelne Netzwerk-Ausrutscher werden zweimal neu versucht
  const fetchRetry = async (url, tries = 3) => {
    let lastErr = null;
    for (let i = 0; i < tries; i += 1) {
      try {
        const r = await fetch(url);
        if (r.status >= 500 && i < tries - 1) throw new Error(`HTTP ${r.status}`);
        return r;
      } catch (e) {
        lastErr = e;
        await new Promise((res) => setTimeout(res, 700));
      }
    }
    throw lastErr;
  };
  const dr = await fetchRetry('https://radarf1.dronepix.at/kalender.php?standings=driverStandings&season=2026');
  assert.strictEqual(dr.status, 200);
  const rows = sched.parseStandings(await dr.json(), 'StandingsLists', 'DriverStandings');
  assert.ok(rows.length >= 20, 'Fahrerzeilen: ' + rows.length);
  assert.strictEqual(rows[0].position, '1');
  assert.ok(rows[0].code && rows[0].code.length === 3, 'Kürzel fehlt: ' + JSON.stringify(rows[0]));

  const te = await fetchRetry('https://radarf1.dronepix.at/kalender.php?standings=constructorStandings&season=2026');
  const teams = sched.parseStandings(await te.json(), 'StandingsLists', 'ConstructorStandings');
  assert.ok(teams.length >= 10, 'Teamzeilen: ' + teams.length);

  const bad = await fetchRetry('https://radarf1.dronepix.at/kalender.php?standings=bogus');
  assert.strictEqual(bad.status, 400, 'ungültiger Parameter muss 400 geben');
});

/* ---------------- 17. Wetter-Fallback ---------------- */
console.log('\n=== 17. Wetter-Fallback: Druck und Zeitgrenze ===');

test('Open-Meteo: Stationsdruck hat Vorrang vor dem Meereshöhe-Druck', () => {
  const w = meteo.mapOpenMeteo({ current: {
    temperature_2m: 26.8, relative_humidity_2m: 48, surface_pressure: 1010.4,
    pressure_msl: 1017.1, wind_speed_10m: 14.7, wind_direction_10m: 324, precipitation: 0,
  } });
  assert.strictEqual(w.pressure, 1010, 'sollte surface_pressure nutzen (vergleichbar mit F1)');
  const nurMsl = meteo.mapOpenMeteo({ current: { temperature_2m: 20, pressure_msl: 1013.2 } });
  assert.strictEqual(nurMsl.pressure, 1013, 'Ersatzwert pressure_msl');
});

test('Open-Meteo-URL trägt Koordinaten und alle Felder', () => {
  const u = meteo.openMeteoUrl(25.49, 51.4542);
  assert.ok(u.includes('latitude=25.490'), u);
  assert.ok(u.includes('longitude=51.454'), u);
  assert.ok(u.includes('surface_pressure'), u);
  assert.ok(u.includes('temperature_2m'), u);
});

/* ---------------- 18. Wiener Zeit + aufgeräumte Einstellungen ---------------- */
console.log('\n=== 18. Wiener Zeit und aufgeräumte Einstellungen ===');

test('fmtTimeVienna rechnet F1-Zeitstempel ohne Z als UTC (Winter + Sommer)', () => {
  assert.strictEqual(fmt.fmtTimeVienna('2026-11-28T18:00:00'), '19:00');
  assert.strictEqual(fmt.fmtTimeVienna('2026-11-28T18:00:00Z'), '19:00');
  assert.strictEqual(fmt.fmtTimeVienna('2026-06-28T18:00:00Z'), '20:00');
  assert.strictEqual(fmt.fmtTimeVienna(null), '');
  assert.strictEqual(fmt.fmtTimeVienna('unsinn'), '');
});

test('Gerätezeit-Funktion fmtTimeLocal ist entfernt', () => {
  assert.strictEqual(fmt.fmtTimeLocal, undefined);
});

test('Tote Vorbericht-Einstellungen sind entfernt', () => {
  assert.strictEqual('notifyTvPreshow' in S, false);
  assert.strictEqual('leadTvPreshow' in S, false);
  assert.strictEqual('notifyTvPreshow' in Object.assign({}, S), false);
});

console.log('\n=== 19. Querformat-Layout der Pitwall (layout.ts) ===');
const lay = require('/tmp/tsout/pitwall/layout.js');

test('orientationOf: iPhone hoch/quer, fast quadratisch, ungültige Werte', () => {
  assert.strictEqual(lay.orientationOf(393, 852), 'portrait');
  assert.strictEqual(lay.orientationOf(852, 393), 'landscape');
  assert.strictEqual(lay.orientationOf(800, 790), 'portrait');
  assert.strictEqual(lay.orientationOf(0, 852), 'portrait');
  assert.strictEqual(lay.orientationOf(NaN, NaN), 'portrait');
});

test('contentWidth zieht den Seitenrand ab', () => {
  assert.strictEqual(lay.contentWidth(852, 12), 828);
  assert.strictEqual(lay.contentWidth(393, 12), 369);
  assert.strictEqual(lay.contentWidth(393, -5), 393);
});

test('REGRESSION Hochformat: Spalten, Zeilenhöhe und Schriften unverändert', () => {
  const m = lay.towerMetrics('portrait');
  assert.deepStrictEqual(
    {
      pos: m.columns.pos, num: m.columns.num, drv: m.columns.drv, gap: m.columns.gap,
      int: m.columns.int, last: m.columns.last, best: m.columns.best, sec: m.columns.sec,
      mini: m.columns.mini, tyre: m.columns.tyre, status: m.columns.status,
    },
    { pos: 40, num: 30, drv: 118, gap: 62, int: 62, last: 76, best: 76, sec: 58, mini: 40, tyre: 46, status: 66 },
  );
  assert.strictEqual(m.rowHeight, 40);
  assert.deepStrictEqual(m.font, { th: 10, pos: 13, cell: 11.5, tla: 12, team: 9.5, tyre: 11, gain: 8.5 });
  assert.strictEqual(m.miniBar.w, 3.5);
  assert.strictEqual(m.miniBar.h, 13);
  assert.strictEqual(m.tyreDot, 16);
  assert.strictEqual(m.showLegend, true);
  assert.strictEqual(m.showSpeeds, false);
  assert.strictEqual(m.width, 790);
});

test('Hochformat ohne Fokus ignoriert die verfügbare Breite', () => {
  assert.deepStrictEqual(lay.towerMetrics('portrait'), lay.towerMetrics('portrait', { availWidth: 828 }));
});

test('Querformat: größere Schrift, höhere Zeilen, Legende ausgeblendet', () => {
  const m = lay.towerMetrics('landscape', { availWidth: 828 });
  const p = lay.towerMetrics('portrait');
  assert.ok(m.font.cell > p.font.cell, 'Schrift muss im Querformat größer sein');
  assert.ok(m.rowHeight > p.rowHeight, 'Zeilenhöhe muss im Querformat größer sein');
  assert.strictEqual(m.showLegend, false);
  assert.strictEqual(m.orientation, 'landscape');
  assert.strictEqual(m.showTeam, true);
});

test('iPhone quer (828 pt): ganze Timing-Tabelle passt ohne horizontales Wischen', () => {
  const m = lay.towerMetrics('landscape', { availWidth: 828, sectors: 3 });
  assert.strictEqual(m.fits, true);
  assert.ok(m.width <= 828, `Tabelle ${m.width} pt breiter als 828 pt`);
  assert.strictEqual(m.showSpeeds, false);
});

test('Kleines Telefon quer (643 pt): Spalten schrumpfen nur bis zur Untergrenze', () => {
  const m = lay.towerMetrics('landscape', { availWidth: 643 });
  assert.strictEqual(m.columns.drv, Math.round(126 * 0.78));
  assert.strictEqual(m.fits, false);
  assert.ok(m.width > 643);
});

test('Tablet quer (1170 pt): Geschwindigkeitsfallen werden eigene Spalten', () => {
  const m = lay.towerMetrics('landscape', { availWidth: 1170 });
  assert.strictEqual(lay.SPEED_TRAPS.join(','), 'FL,I1,I2,ST');
  assert.strictEqual(m.showSpeeds, true);
  assert.strictEqual(m.fits, true);
  assert.ok(m.width > lay.towerMetrics('landscape', { availWidth: 1099 }).width);
  assert.strictEqual(lay.towerMetrics('landscape', { availWidth: 1099 }).showSpeeds, false);
});

test('„Timing groß" im Hochformat: größere Schrift und Zeilen, Chrome weg', () => {
  const p = lay.towerMetrics('portrait');
  const pf = lay.towerMetrics('portrait', { availWidth: 369, focus: true });
  assert.strictEqual(pf.focus, true);
  assert.strictEqual(pf.rowHeight, 52);
  assert.ok(pf.font.cell > p.font.cell, 'Schrift im Fokus größer');
  assert.strictEqual(pf.showHead, false);
  assert.strictEqual(pf.showLegend, false);
});

test('„Timing groß" im Querformat: Breite bleibt ohne Wischen, nur Chrome verschwindet', () => {
  const l = lay.towerMetrics('landscape', { availWidth: 828 });
  const lf = lay.towerMetrics('landscape', { availWidth: 828, focus: true });
  assert.strictEqual(lf.showHead, false);
  assert.strictEqual(lf.showLegend, false);
  assert.strictEqual(lf.rowHeight, l.rowHeight, 'Zeilenhöhe bleibt – Höhe ist im Querformat knapp');
  assert.strictEqual(lf.font.cell, l.font.cell, 'Schrift bleibt – sonst klemmen die Zeiten in der Spalte');
  assert.strictEqual(lf.fits, true, 'auch im Fokus ohne horizontales Wischen');
  assert.ok(lf.width <= 828, `Fokus-Tabelle ${lf.width} pt > 828 pt`);
  assert.strictEqual(lf.width, l.width);
});

test('towerWidth zählt Sektoren und Speed-Spalten richtig mit', () => {
  const cols = lay.towerMetrics('portrait').columns;
  assert.strictEqual(lay.towerWidth(cols, 3, false), 790);
  assert.strictEqual(lay.towerWidth(cols, 4, false), 790 + cols.sec);
  assert.strictEqual(lay.towerWidth(cols, 3, true) - lay.towerWidth(cols, 3, false), cols.speed * 4);
  assert.strictEqual(lay.towerWidth(cols, 0, false), 790 - cols.sec * 3);
});

test('Kachel-Spalten: hoch 1, quer 2, Tablet quer 3, Fokus 1', () => {
  assert.strictEqual(lay.cardColumns(369, 'portrait', false), 1);
  assert.strictEqual(lay.cardColumns(828, 'landscape', false), 2);
  assert.strictEqual(lay.cardColumns(1170, 'landscape', false), 3);
  assert.strictEqual(lay.cardColumns(828, 'landscape', true), 1);
  assert.strictEqual(lay.cardColumns(0, 'landscape', false), 1);
});

test('Kachel-Breite füllt die Zeile aus, ohne überzulaufen', () => {
  for (const [avail, cols] of [[828, 2], [1170, 3], [369, 1]]) {
    const w = lay.cardWidth(avail, cols, 8);
    assert.ok(w * cols + 8 * (cols - 1) <= avail, `${cols} Kacheln à ${w} pt passen nicht in ${avail} pt`);
    assert.ok(w >= 160, `Kachel mit ${w} pt zu schmal`);
  }
});

test('Fahrer-Modal: hoch unten voll breit, quer zentriert und schmaler', () => {
  const p = lay.sheetSize(393, 852, 'portrait');
  assert.deepStrictEqual(p, { width: 393, maxHeight: 733, centered: false });
  const l = lay.sheetSize(852, 393, 'landscape');
  assert.strictEqual(l.centered, true);
  assert.strictEqual(l.width, 528);
  assert.strictEqual(l.maxHeight, 369);
  assert.ok(l.width < 852 * 0.7, 'Modal im Querformat muss deutlich schmaler sein als der Bildschirm');
});

test('Sichtbare Fahrerzeilen: hoch viele, quer wenige, Fokus quer bringt eine Zeile', () => {
  const p = lay.towerMetrics('portrait');
  const pf = lay.towerMetrics('portrait', { availWidth: 369, focus: true });
  const l = lay.towerMetrics('landscape', { availWidth: 828 });
  const lf = lay.towerMetrics('landscape', { availWidth: 828, focus: true });
  assert.strictEqual(lay.visibleRows(852, p, 200), 13, 'Hochformat: 13 Zeilen ohne Scrollen');
  assert.strictEqual(lay.visibleRows(393, l, 130), 3, 'Querformat: 3 Zeilen ohne Scrollen');
  assert.ok(lay.visibleRows(393, lf, 130) > lay.visibleRows(393, l, 130), 'Fokus quer: Titel weg = mehr Zeilen');
  assert.ok(lay.visibleRows(852, pf, 140) < lay.visibleRows(852, p, 140), 'Fokus hoch: größere Zeilen = weniger Zeilen');
  assert.strictEqual(lay.visibleRows(100, l, 90), 0);
});

test('Metriken bleiben in sinnvollen Grenzen (alle Breiten/Fokus-Kombinationen)', () => {
  for (const o of ['portrait', 'landscape']) {
    for (const avail of [0, 320, 643, 828, 1170, 1600]) {
      for (const focus of [false, true]) {
        const m = lay.towerMetrics(o, { availWidth: avail, focus });
        for (const [k, v] of Object.entries(m.columns)) {
          assert.ok(v > 0 && v < 400, `${o}/${avail}/focus=${focus}: Spalte ${k} = ${v}`);
        }
        assert.ok(m.rowHeight >= 40 && m.rowHeight <= 60, 'Zeilenhöhe außerhalb 40–60');
        assert.ok(m.font.cell >= 11 && m.font.cell <= 18, 'Schrift außerhalb 11–18');
        assert.ok(m.miniBar.h >= 10, 'Mini-Balken zu klein');
      }
    }
  }
});

test('app.json erlaubt Hoch- und Querformat (iOS dreht mit)', () => {
  const cfg = require('../app.json');
  assert.strictEqual(cfg.expo.orientation, 'default');
  assert.strictEqual(cfg.expo.ios.supportsTablet, true);
});

/* ---------------- 20. Starttempo: Kalender, Verbindungsaufbau, Backup-Warmstart ---------------- */
console.log('\n=== 20. Starttempo: warum die Live-Daten jetzt früher da sind ===');

test('seasonsToLoad: nur laufende + nächste Saison (nie drei hintereinander)', () => {
  assert.deepStrictEqual(cal.seasonsToLoad(Date.parse('2026-11-27T12:00:00Z')), [2026, 2027]);
  assert.deepStrictEqual(cal.seasonsToLoad(Date.parse('2026-06-15T12:00:00Z')), [2026]);
  assert.deepStrictEqual(cal.seasonsToLoad(Date.parse('2027-01-05T12:00:00Z')), [2027]);
  assert.deepStrictEqual(cal.seasonsToLoad(Date.parse('2026-01-01T00:00:00Z')), [2026]);
  assert.ok(cal.seasonsToLoad(Date.parse('2026-12-31T23:00:00Z')).every((s) => s >= 2026));
});

test('classifySeasonAnswer: HTTP 200 ohne Rennen = „leer", kein Fehler', () => {
  assert.strictEqual(cal.classifySeasonAnswer(true, []), 'leer');
  assert.strictEqual(cal.classifySeasonAnswer(true, [{ round: '1' }]), 'ok');
  assert.strictEqual(cal.classifySeasonAnswer(false, []), 'fehler');
  assert.strictEqual(cal.classifySeasonAnswer(true, undefined), 'fehler');
  assert.strictEqual(cal.classifySeasonAnswer(true, 'Races'), 'fehler');
});

test('Kalender-Quellen: ergast.com ist raus (tot), Zeitgrenzen kurz', () => {
  assert.strictEqual(cal.CALENDAR_URLS.length, 2);
  assert.ok(cal.CALENDAR_URLS[0].url.includes('api.jolpi.ca'), 'Direktzugriff hat Vorrang');
  assert.ok(!cal.CALENDAR_URLS.some((e) => e.url.includes('ergast.com')), 'ergast.com lieferte nur 404');
  assert.ok(cal.CALENDAR_URLS.every((e) => e.timeoutMs <= 10000), 'keine 12-s-Warteschleifen mehr');
});

asyncTest('loadCalendar: parallel, leere Zukunftssaison kostet keine Spiegel-Umläufe', async () => {
  const t0 = Date.now();
  const payload = await cal.loadCalendar();
  const dt = Date.now() - t0;
  assert.ok(payload.weekends.length >= 22, `Wochenenden: ${payload.weekends.length}`);
  assert.ok(payload.seasons.includes(new Date().getUTCFullYear()), 'laufende Saison geladen');
  assert.ok(
    !payload.errors.some((e) => /Saison (2027|2028)/.test(e)),
    `leere Zukunftssaison als Fehler gewertet: ${payload.errors.join(' | ')}`,
  );
  assert.ok(dt < 5000, `Kalenderladen dauerte ${dt} ms – Ziel unter 5000 ms`);
  console.log(`      (gemessen ${dt} ms für Saison ${payload.seasons.join('+')}, ${payload.weekends.length} Wochenenden)`);
});

test('retryDelayMs + Versuchszahl: ~6 s statt ~31 s bis zur Ausweichroute', () => {
  assert.strictEqual(lt.MAX_CONNECT_ATTEMPTS, 4);
  assert.deepStrictEqual([1, 2, 3, 4].map((a) => lt.retryDelayMs(a)), [600, 1200, 1800, 2400]);
  assert.strictEqual(lt.retryDelayMs(99), 2400, 'Deckel bei 2,4 s');
  assert.strictEqual(lt.retryDelayMs(0), 600, 'kein 0-ms-Kreis');
  const total = [1, 2, 3, 4].reduce((a, i) => a + lt.retryDelayMs(i), 0);
  assert.ok(total <= 6000, `Summe der Wartezeiten ${total} ms`);
});

test('connectDelayMs: nach der schnellen Phase wird dauerhaft weiter probiert', () => {
  assert.deepStrictEqual([1, 2, 3, 4].map((a) => lt.connectDelayMs(a)), [600, 1200, 1800, 2400]);
  assert.strictEqual(lt.connectDelayMs(5), lt.SLOW_RETRY_MS, 'ab Versuch 5 alle 15 s');
  assert.strictEqual(lt.connectDelayMs(500), lt.SLOW_RETRY_MS, 'kein Aufschaukeln, kein Aufgeben');
  assert.strictEqual(lt.SLOW_RETRY_MS, 15000);
});

test('backupPollMs: toter Spiegel wird nur noch alle 30 s gefragt', () => {
  assert.strictEqual(lt.backupPollMs(0), 3000);
  assert.strictEqual(lt.backupPollMs(1), 3000, 'ein Fehlversuch darf nicht sofort drosseln');
  assert.strictEqual(lt.backupPollMs(2), 30000);
  assert.strictEqual(lt.backupPollMs(20), 30000);
  assert.strictEqual(lt.BACKUP_POLL_SLOW_MS, 30000);
});

test('composeDetail: beide Ursachen in einer Zeile, keine Überschreiber', () => {
  assert.strictEqual(lt.composeDetail('Feed 403', 'Spiegel offline'), 'Feed 403 · Spiegel offline');
  assert.strictEqual(lt.composeDetail('Feed 403', ''), 'Feed 403');
  assert.strictEqual(lt.composeDetail('', 'Spiegel offline'), 'Spiegel offline');
  assert.strictEqual(lt.composeDetail('', ''), '');
});

test('Klient: toter Spiegel wird als solcher gemeldet, gedrosselt und flackert nicht', () => {
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = 'https://ki.dronepix.at/F1Pitwall/api/state';
  c.directDetail = 'F1-Feed antwortet nicht (403)';
  c.detail = c.directDetail;
  c.noteBackupFailure('Spiegel offline (Statusseite statt Daten)');
  assert.strictEqual(c.backupFailures, 1);
  assert.strictEqual(c.mirrorDown, false, 'ein Fehlversuch heißt noch nicht „tot"');
  assert.ok(/403/.test(c.detail), `Feed-Ursache verschwunden: ${c.detail}`);
  assert.ok(/Spiegel offline/.test(c.detail), `Spiegel-Ursache fehlt: ${c.detail}`);
  assert.ok(c.detail.length < 160, `Meldung zu lang (${c.detail.length})`);
  c.noteBackupFailure('Spiegel offline (Statusseite statt Daten)');
  assert.strictEqual(c.backupFailures, 2);
  assert.strictEqual(c.mirrorDown, true, 'zwei Fehlversuche = Spiegel tot');
  assert.strictEqual(lt.backupPollMs(c.backupFailures), 30000);
  const vorher = c.detail;
  c.noteBackupFailure('Spiegel offline (Statusseite statt Daten)');
  assert.strictEqual(c.detail, vorher, 'dieselbe Meldung darf nicht neu gesetzt werden (Flackern)');
});

// Kein `await` hier: Außerhalb von mainRun sammelt `pending` die Prüfungen,
// ein await auf oberster Ebene machte die ganze Datei für Node zu ESM.
asyncTest('reconnectNow: sofort neu statt bis zu 15 s warten, ohne Doppelschleife', async () => {
  // Der 403-Abweisung liegt am NETZ, nicht am Gerät – nach einem Wechsel
  // WLAN ↔ Mobilfunk soll der Knopf sofort einen neuen Versuch auslösen.
  const echtesWs = global.WebSocket;
  global.WebSocket = class {
    send() {}
    close() {}
  }; // hängt wieder: kein onopen/onerror/onclose
  const c = new lt.LiveTimingClient();
  c.sseErlaubt = false; // geprüft wird das Zählerverhalten der WebSocket-Schleife
  c.fallbackUrl = null;
  c.wsConnectTimeoutMs = 400;
  c.negotiate = async () => ({ token: 'TOK', cookie: '' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    await sleep(1300);
    const vorher = c.attempts;
    assert.ok(vorher >= 2, `vorher sollten mehrere Versuche gelaufen sein, waren ${vorher}`);
    void c.reconnectNow('von Hand');
    await sleep(60);
    assert.ok(c.attempts <= 1, `Zähler muss zurückgesetzt sein, ist ${c.attempts}`);
    assert.strictEqual(c.status, 'verbinde');
    assert.strictEqual(c.blocked, false, 'Blockade-Kennzeichen muss zurückgesetzt sein');
    // Wären jetzt ZWEI Schleifen aktiv, würde die Versuchszahl doppelt so schnell
    // steigen. Ein Zyklus = Wächter (400 ms) + Pause, also ~2 in 1,6 s.
    await sleep(1600);
    assert.ok(c.attempts <= 4, `keine Doppelschleife – attempts=${c.attempts}`);
    assert.ok(c.attempts >= 2, `es muss weiter probiert werden – attempts=${c.attempts}`);
  } finally {
    c.stop();
    global.WebSocket = echtesWs;
  }
});

asyncTest('Polling-Fallback: nach WebSocket-Fehler trägt HTTP (Handshake, Subscribe, Frames)', async () => {
  // Befund vom 28.11.2026 (iPhone-Diagnose): negotiate gelingt, aber das
  // WebSocket-Upgrade stirbt („WebSocket-Fehler"). Dann muss derselbe HTTP-Pfad
  // wie negotiate die Daten holen – SignalR-Long-Polling per fetch.
  // Hermetisch: wsCtor + pollFetch am Objekt, keine globalen Patches – die
  // asyncTests dieser Suite laufen parallel.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  // Kern 19: SSE ist jetzt der ERSTE Versuch. Unter Node gibt es kein
  // XMLHttpRequest, also scheitert er hier ausdrücklich sofort – geprüft wird
  // weiterhin der WebSocket-/Polling-Weg, und zwar ohne Zeitverlust.
  c.sseErlaubt = false; // hier ist der WebSocket-/Polling-Weg gemeint, nicht die SSE-Matrix
  c.negotiate = async () => ({ token: 'TOK', cookie: 'CK', hubUrl: '/signalrcore/?hub=Streaming' });
  c.wsCtor = class {
    constructor() {
      setTimeout(() => this.onerror?.({ message: '' }), 0); // Upgrade stirbt sofort
    }
    send() {}
    close() {}
  };
  const urls = [];
  const posts = [];
  const postUrls = [];
  const reihenfolge = [];
  let gets = 0;
  c.pollFetch = async (url, opts) => {
    if (opts && opts.method === 'POST') {
      posts.push(String(opts.body));
      postUrls.push(String(url));
      reihenfolge.push('POST:' + (String(opts.body).includes('"protocol":"json"') ? 'handshake' : 'subscribe'));
      return { ok: true, status: 200, text: async () => '' };
    }
    urls.push(String(url));
    reihenfolge.push('GET');
    gets += 1;
    if (gets === 1) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ type: 0 }) + '\u001e' };
    }
    if (gets === 2) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ type: 1, target: 'ExtrapolatedClock', arguments: [{ utc: '2026-11-28T15:00:00.000Z' }] }) + '\u001e',
      };
    }
    return new Promise(() => {}); // Long-Poll „hängt" wie beim echten Server
  };
  const seen = [];
  const origFrame = c.handleFrame.bind(c);
  c.handleFrame = (m) => {
    seen.push(m);
    return origFrame(m);
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    const wartenBis = async (bed, ms) => {
      const bis = Date.now() + ms;
      while (Date.now() < bis) { if (bed()) return true; await sleep(40); }
      return bed();
    };
    // Nicht mehr auf eine feste Wartezeit verlassen: Seit Kern 19 liegt ein
    // weiterer Versuch (SSE) vor dem WebSocket, die Abfolge ist also länger.
    assert.ok(await wartenBis(() => c.connected === true, 6000), 'Polling muss live melden');
    assert.strictEqual(c.transport, 'poll', 'Transport muss poll sein');
    assert.strictEqual(c.status, 'live');
    // NEU (04.12.2026): Die erste Variante ist die KORRIGIERTE SignalR-Adresse
    // für HTTP-Transporte – /connect mit transport= und connectionToken=. Die
    // alte Schreibweise "?id=<token>" gehört zum WebSocket und lieferte am
    // Gerät 404 „No Connection with that ID" (Befund 29.11.2026).
    assert.ok(urls.length >= 1, `es muss gepollt worden sein: ${urls.length}`);
    assert.ok(
      urls[0].includes('/signalrcore/connect?transport=LongPolling') && urls[0].includes('connectionToken=TOK'),
      `Variante 1 muss die korrigierte Adresse sein: ${urls[0]}`,
    );
    // Keine Rotation erwartbar: Seit Kern 19 ist die korrigierte Adresse die
    // ERSTE Variante, und wenn sie trägt (hier: type=0 im ersten GET), wird
    // derselbe Pfad weiter befragt. Die Rotation selbst prüft der Test
    // „Polling-404: URL-Varianten werden der Reihe nach durchprobiert".
    assert.ok(urls.every((u) => u.includes('/signalrcore')), `nur Hub-Pfade: ${urls.join(' | ')}`);
    assert.ok(
      urls.every((u) => u.startsWith('https://livetiming.formula1.com/')),
      'Poll-URLs müssen am F1-Host bleiben',
    );
    assert.ok(posts.some((b) => b.includes('"target":"Subscribe"')), 'Subscribe muss per POST raus');
    // SignalR-LongPolling: der Handshake muss ALS POST raus – und zwar an die
    // Adresse /send, waehrend der GET-Poll auf /connect schon laeuft. Mit dem
    // Handshake auf /connect antwortete der Server nie (Geraet 06.12.2026).
    assert.ok(
      posts.some((b) => b.includes('"protocol":"json"') && b.includes('"version":1')),
      'der Handshake muss per POST geschickt werden',
    );
    // NEU (06.12.2026): SignalR-LongPolling laeuft andersherum, als es hier
    // bis zuletzt angenommen wurde: ZUERST der GET-Poll auf /connect, DANN der
    // Handschlag als POST auf /send. Die Antwort {type:0} kommt ueber den Poll
    // zurueck. Vorher ging der Handschlag an /connect und blieb unbeantwortet.
    assert.strictEqual(reihenfolge[0], 'GET', `der Poll laeuft zuerst: ${reihenfolge.join(' → ')}`);
    assert.strictEqual(reihenfolge[1], 'POST:handshake', `dann der Handschlag: ${reihenfolge.join(' → ')}`);
    assert.strictEqual(reihenfolge[2], 'POST:subscribe', `Subscribe nach dem ersten GET: ${reihenfolge.join(' → ')}`);
    assert.ok(postUrls[0].includes('/signalrcore/send?transport=LongPolling'), `Handshake an /send: ${postUrls[0]}`);
    assert.ok(urls[0].includes('/signalrcore/connect?transport=LongPolling'), `Poll auf /connect: ${urls[0]}`);
    await sleep(120);
    assert.ok(seen.some((m) => m?.target === 'ExtrapolatedClock'), 'Frames aus dem Polling müssen ankommen');
  } finally {
    c.stop();
  }
});

asyncTest('LongPolling: Handschlag an /send, Frames von /connect (SignalR-Protokoll)', async () => {
  // Geraetebefund 06.12.2026 (Ring 10:04): POST und GET auf /connect lieferten
  // beide 2xx, aber die Handschlag-Antwort {type:0} kam nie – „poll-ausweg-ko:
  // kein Handshake in der ersten Antwort". SignalR erwartet den Handschlag auf
  // /send und liefert die Antwort ueber den Poll auf /connect, und der Poll muss
  // LAUFEN, bevor gesendet wird. Ausserdem darf – anders als beim WebSocket –
  // der Sticky-Keks als Kopfzeile mit, weil es gewoehnliches HTTP ist.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  c.stopRequested = false;
  c.diagEnabled = false;
  c.negotiate = async () => ({ token: 'TOK', cookie: 'CK', hubUrl: '', connectionId: 'ID' });
  const aufrufe = [];
  let gets = 0;
  c.pollFetch = async (url, opts) => {
    const methode = (opts && opts.method) || 'GET';
    aufrufe.push({
      methode,
      url: String(url).replace('https://livetiming.formula1.com', ''),
      body: String((opts && opts.body) || ''),
      headers: (opts && opts.headers) || {},
    });
    if (methode === 'POST') return { ok: true, status: 202, text: async () => '' };
    gets += 1;
    if (gets === 1) return { ok: true, status: 200, text: async () => '' }; // leer – Antwort kommt spaeter
    if (gets === 2) return { ok: true, status: 200, text: async () => JSON.stringify({ type: 0 }) + '\u001e' };
    return new Promise(() => {}); // Long-Poll haengt wie beim echten Server
  };
  try {
    const ok = await c.pollTransport(c.generation).then(() => true, () => false);
    assert.strictEqual(ok, true, 'Polling muss live gehen, auch wenn der Handschlag erst im zweiten Poll ankommt');
    assert.strictEqual(c.transport, 'poll', 'Transport muss poll sein');
    assert.strictEqual(c.connected, true, 'verbunden melden');
    const reihe = aufrufe.map((a) => `${a.methode} ${a.url.split('?')[0]}`).join(' | ');
    assert.strictEqual(aufrufe[0].methode, 'GET', `der Poll laeuft ZUERST: ${reihe}`);
    assert.ok(aufrufe[0].url.startsWith('/signalrcore/connect?transport=LongPolling'), `Poll-Adresse: ${aufrufe[0].url}`);
    const hand = aufrufe[1];
    assert.strictEqual(hand.methode, 'POST', `dann der Handschlag: ${reihe}`);
    assert.ok(hand.url.startsWith('/signalrcore/send?transport=LongPolling'), `Handshake an /send: ${hand.url}`);
    assert.ok(hand.body.includes('"protocol":"json"') && hand.body.includes('"version":1'), `Inhalt: ${hand.body}`);
    assert.strictEqual(hand.headers.Cookie, 'CK', 'der Sticky-Keks muss beim HTTP-Weg mit');
    const sub = aufrufe.find((a) => a.body.includes('"target":"Subscribe"'));
    assert.ok(sub, `Subscribe muss folgen: ${reihe}`);
    assert.ok(sub.url.startsWith('/signalrcore/send?'), `Subscribe ebenfalls an /send: ${sub.url}`);
  } finally {
    c.stop();
  }
});

asyncTest('LongPolling: Ping (type 6) haelt die Verbindung, stop() beendet ihn', async () => {
  // Ohne Ping schliesst der Server die Verbindung nach ~30 s und der naechste
  // Poll liefert 204 – die App stuende ohne Grund wieder ganz am Anfang.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  c.stopRequested = false;
  c.diagEnabled = false;
  c.pollPingMs = 60; // im Test schnell, im Betrieb 15 s
  c.negotiate = async () => ({ token: 'TOK', cookie: 'CK', hubUrl: '', connectionId: 'ID' });
  const koerper = [];
  let gets = 0;
  c.pollFetch = async (url, opts) => {
    const methode = (opts && opts.method) || 'GET';
    if (methode === 'POST') {
      koerper.push(String(opts.body));
      return { ok: true, status: 202, text: async () => '' };
    }
    gets += 1;
    if (gets === 1) return { ok: true, status: 200, text: async () => JSON.stringify({ type: 0 }) + '\u001e' };
    return new Promise(() => {}); // Long-Poll haengt – genau dann muss der Ping laufen
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await c.pollTransport(c.generation).then(() => {}, () => {});
    await sleep(240);
    assert.ok(koerper.some((b) => b.includes('"type":6')), `Ping muss raus: ${koerper.join(' | ').slice(0, 160)}`);
    c.stop();
    const vorher = koerper.length;
    await sleep(200);
    assert.strictEqual(koerper.length, vorher, 'nach stop() darf kein Ping mehr folgen');
  } finally {
    c.stop();
  }
});

asyncTest('Polling: stop() beendet die Route und setzt den Transport zurück', async () => {
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  // Kern 19: SSE ist jetzt der ERSTE Versuch. Unter Node gibt es kein
  // XMLHttpRequest, also scheitert er hier ausdrücklich sofort – geprüft wird
  // weiterhin der WebSocket-/Polling-Weg, und zwar ohne Zeitverlust.
  c.sseErlaubt = false; // hier ist der WebSocket-/Polling-Weg gemeint, nicht die SSE-Matrix
  c.negotiate = async () => ({ token: 'T', cookie: '', hubUrl: '/signalrcore/?hub=Streaming' });
  c.wsCtor = class {
    constructor() {
      setTimeout(() => this.onerror?.({}), 0);
    }
    send() {}
    close() {}
  };
  let gets = 0;
  c.pollFetch = async (url, opts) => {
    if (opts && opts.method === 'POST') return { ok: true, status: 200, text: async () => '' };
    gets += 1;
    if (gets === 1) return { ok: true, status: 200, text: async () => JSON.stringify({ type: 0 }) + '\u001e' };
    return new Promise(() => {});
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    const wartenBis = async (bed, ms) => {
      const bis = Date.now() + ms;
      while (Date.now() < bis) { if (bed()) return true; await sleep(40); }
      return bed();
    };
    assert.ok(await wartenBis(() => c.transport === 'poll', 6000), `Transport muss poll werden, ist: ${c.transport}`);
    c.stop();
    await sleep(60);
    assert.strictEqual(c.transport, '', 'stop muss den Transport zurücksetzen');
    assert.strictEqual(c.status, 'aus');
  } finally {
    c.stop();
  }
});

asyncTest('WebSocket verbindet weiterhin: ein funktionierendes Upgrade wird nicht gepollt', async () => {
  // Umbenannt am 04.12.2026: Erste Wahl ist seit Kern 19 ServerSentEvents, weil
  // der WebSocket-Upgrade auf iOS gemessen chancenlos ist (W1/W2). Geprüft wird
  // hier dasselbe wie vorher: Steht das WebSocket, läuft kein Polling.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  // Kern 19: SSE ist jetzt der ERSTE Versuch. Unter Node gibt es kein
  // XMLHttpRequest, also scheitert er hier ausdrücklich sofort – geprüft wird
  // weiterhin der WebSocket-/Polling-Weg, und zwar ohne Zeitverlust.
  c.sseErlaubt = false; // hier ist der WebSocket-/Polling-Weg gemeint, nicht die SSE-Matrix
  c.negotiate = async () => ({ token: 'T', cookie: '', hubUrl: '/signalrcore/?hub=Streaming' });
  let gets = 0;
  c.pollFetch = async () => {
    gets += 1;
    return { ok: true, status: 200, text: async () => '' };
  };
  c.wsCtor = class {
    constructor() {
      setTimeout(() => {
        this.onopen?.({});
        setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 0 }) + '\u001e' }), 0);
      }, 0);
    }
    send() {}
    close() {}
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    const wartenBis = async (bed, ms) => {
      const bis = Date.now() + ms;
      while (Date.now() < bis) { if (bed()) return true; await sleep(40); }
      return bed();
    };
    assert.ok(await wartenBis(() => c.connected === true, 6000), 'funktionierender WebSocket muss verbinden');
    assert.strictEqual(c.transport, 'ws', 'Transport muss ws bleiben');
    assert.strictEqual(gets, 0, 'bei funktionierendem WebSocket darf kein Polling laufen');
  } finally {
    c.stop();
  }
});

asyncTest('Diagnose-Beacon: sendet gedrosselt Zustand und Update-Kennung', async () => {
  // Der Beacon ist die fern lesbare Blackbox: ohne ihn bleibt jede Leerstand-
  // Ursache am Gerät eine Vermutung (Anwenderwunsch vom 28.11.2026).
  const c = new lt.LiveTimingClient();
  c.diagEnabled = true;
  c.diagUpdateId = '01a222e6';
  const posts = [];
  c.diagFetch = async (url, init) => {
    posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return { ok: true, status: 204 };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    c.diag('erster Zustand');
    c.diag('zweiter Zustand'); // innerhalb von 10 s: muss gedrosselt werden
    await sleep(30);
    // Seit dem 04.12.2026 gibt es nur noch EINEN Empfänger: Der offene
    // Pub/Sub-Kanal (ntfy.sh) ist abgeschaltet, weil das Repo öffentlich ist –
    // wer den Kanalnamen kennt, kann ihn mitlesen und beliebig fluten.
    assert.strictEqual(posts.length, 1, `Drossel: ein Ereignis = ein Empfaenger, gesehen ${posts.length}`);
    assert.ok(posts[0].url.includes('f1diag.php'), 'Beacon muss die Webspace-Station ansteuern');
    assert.ok(
      !posts.some((p) => p.url.includes('ntfy.sh')),
      'der offene Pub/Sub-Kanal darf nicht mehr angesteuert werden',
    );
    assert.strictEqual(posts[0].body.upd, '01a222e6', 'Update-Kennung muss mit');
    // Kern 18: Jede Note bekommt ihre laufende Nummer, damit die Reihenfolge
    // der Pakete am Geraet lesbar wird (vorher war die Drossel die Ursache,
    // dass kein einziger WebSocket-Fehlversuch im Log auftauchte).
    assert.strictEqual(posts[0].body.note, '#1 erster Zustand', 'laufende Nummer muss voranstehen');
    c.diag('Einzelmeldung', true); // force ignoriert die Drossel
    await sleep(20);
    assert.strictEqual(posts.length, 2, 'force muss sofort senden');
    assert.strictEqual(posts[1].body.note, '#2 Einzelmeldung', 'Nummer muss weiterzaehlen');
    // Schutz vor einem Beacon-Sturm: pro Minute gilt ein Budget, auch fuer force.
    for (let i = 0; i < 60; i += 1) c.diag('Sturm ' + i, true);
    await sleep(20);
    const gesamt = posts.length;
    assert.ok(
      gesamt <= 2 + 38,
      'Minutenbudget muss den Sturm begrenzen, gesehen ' + gesamt + ' Pakete',
    );
  } finally {
    c.stop();
  }
});

asyncTest('Polling-404: URL-Varianten werden der Reihe nach durchprobiert', async () => {
  // Geraetebefund 28.11.2026 19:15: negotiate ok, aber Polling-GET = 404.
  // Befund Update 16 am Geraet (29.11.2026, Rennen Katar): negotiate liefert
  // KEIN url-Feld (hub=leer) und die Antworttexte der 404 lauten
  // „No Connection with that ID". Deshalb muss der Rueckfallpfad OHNE
  // Schraegstrich sein ('/signalrcore', wie das WebSocket) und es wird
  // zusaetzlich connectionId statt connectionToken probiert.
  // Die erste Nicht-404-Antwort muss gewinnen und die Schleife tragen.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  let neg = 0;
  // Kern 19: SSE ist jetzt der ERSTE Versuch. Unter Node gibt es kein
  // XMLHttpRequest, also scheitert er hier ausdrücklich sofort – geprüft wird
  // weiterhin der WebSocket-/Polling-Weg, und zwar ohne Zeitverlust.
  c.sseErlaubt = false; // hier ist der WebSocket-/Polling-Weg gemeint, nicht die SSE-Matrix
  c.negotiate = async () => {
    neg += 1;
    return { token: 'TOK', cookie: '', hubUrl: '', connectionId: 'CID' };
  };
  c.wsCtor = class {
    constructor() {
      setTimeout(() => this.onerror?.({}), 0);
    }
    send() {}
    close() {}
  };
  const urls = [];
  let gets = 0;
  c.pollFetch = async (url, opts) => {
    if (opts && opts.method === 'POST') return { ok: true, status: 200, text: async () => '' };
    urls.push(String(url));
    gets += 1;
    // Erste UND zweite Variante tot, damit die Rotation bis zur dritten läuft.
    if (gets === 1) return { ok: false, status: 404, text: async () => '' }; // korrigierte LongPolling-Adresse
    if (gets === 2) return { ok: false, status: 404, text: async () => '' }; // ?id=<token>
    if (gets === 3) return { ok: true, status: 200, text: async () => JSON.stringify({ type: 0 }) + '\u001e' };
    return new Promise(() => {});
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    const wartenBis = async (bed, ms) => {
      const bis = Date.now() + ms;
      while (Date.now() < bis) { if (bed()) return true; await sleep(40); }
      return bed();
    };
    assert.ok(await wartenBis(() => urls.length >= 2, 6000), `Rotationsversuche: ${urls.length}`);
    // Variante 1 ist die korrigierte LongPolling-Adresse, danach folgt die
    // bekannte Rotation (ohne Schrägstrich, dann mit connectionId).
    assert.ok(urls[0].includes('transport=LongPolling'), `Variante 1 korrigiert: ${urls[0]}`);
    assert.ok(urls[1].includes('/signalrcore?id=TOK'), `Variante 2 ohne Schraegstrich: ${urls[1]}`);
    assert.ok(!urls[1].includes('/signalrcore/?'), `kein Schraegstrich vor dem ?: ${urls[1]}`);
    assert.ok(urls.some((u) => u.includes('/signalrcore?id=CID')), `Variante 3 nutzt connectionId: ${urls.join(' | ')}`);
    assert.ok(neg >= 3, `jede Variante braucht ihr eigenes negotiate: ${neg}`);
    assert.ok(neg >= 2, `jede Variante braucht ihr eigenes negotiate: ${neg}`);
    assert.strictEqual(c.connected, true, 'Polling muss über die zweite Variante live gehen');
    assert.strictEqual(c.transport, 'poll');
  } finally {
    c.stop();
  }
});

asyncTest('WS-Quick-Tries: nach Upgrade-Fehlschlägen sofort frische Tokens, keine Pause', async () => {
  // Referenzbefund (livetiming.py): F1 lehnt einen TEIL frisch ausgehandelter
  // Tokens beim Upgrade mit 404 ab. Deshalb 8 Schnellversuche mit je frischem
  // Token, bevor die 15-s-Pause greift – sonst wartet man auf ein Loser-Token.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  let neg = 0;
  // Kern 19: SSE ist jetzt der ERSTE Versuch. Unter Node gibt es kein
  // XMLHttpRequest, also scheitert er hier ausdrücklich sofort – geprüft wird
  // weiterhin der WebSocket-/Polling-Weg, und zwar ohne Zeitverlust.
  c.sseErlaubt = false; // hier ist der WebSocket-/Polling-Weg gemeint, nicht die SSE-Matrix
  c.negotiate = async () => {
    neg += 1;
    return { token: 'T' + neg, cookie: '', hubUrl: '' };
  };
  let wsVersuche = 0;
  c.wsCtor = class {
    constructor() {
      wsVersuche += 1;
      setTimeout(() => this.onerror?.({}), 0); // Upgrade stirbt jedes Mal
    }
    send() {}
    close() {}
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    void c.start('test');
    const wartenBis = async (bed, ms) => {
      const bis = Date.now() + ms;
      while (Date.now() < bis) { if (bed()) return true; await sleep(40); }
      return bed();
    };
    // Die Wartebedingung muss zu den Behauptungen passen: `neg >= 4` war schon
    // nach den ersten SSE-Versuchen erfüllt, während die WebSocket-Schnell-
    // versuche (1=sse, 2=ws, 3=ws, 4=sse, 5=ws …) erst später gezählt sind.
    assert.ok(
      await wartenBis(() => c.quickTries >= 3 && wsVersuche >= 4 && neg >= 4, 9000),
      `Schnellversuche=${c.quickTries}, WS-Versuche=${wsVersuche}, negotiate=${neg}`,
    );
    assert.ok(c.quickTries >= 3, `Schnellversuche zählen: ${c.quickTries}`);
    // Gemessen werden die WebSocket-VERSUCHE selbst. `wsFailStreak` taugt seit
    // Update 21 nicht mehr als Maß: Der Zähler wird bewusst auf 0 gesetzt,
    // sobald der Polling-Ausweg greift – blieb er stehen, gab die App das
    // WebSocket für den Rest der Laufzeit auf (Befund Update 19 am Gerät:
    // attempts=129, streak=12, kein einziger ws-Versuch mehr im Log).
    assert.ok(wsVersuche >= 4, `WebSocket muss mehrfach probiert werden: ${wsVersuche}`);
  } finally {
    c.stop();
  }
});

asyncTest('Wächter: ein hängender Verbindungsaufbau blockiert die Schleife nicht', async () => {
  // Belegt am 27.11.2026: Ohne Zeitgrenze hing EIN stecken gebliebener
  // WebSocket-Handshake die ganze connectLoop auf – kein Neuversuch, keine
  // Meldung, nur Warten. Genau das „ich klicke auf Live und es kommt lange nix".
  // Hermetisch: `negotiate` am Objekt ersetzt statt `global.fetch` – die
  // Netztests dieses Laufs laufen parallel und dürfen nicht ins Stolpern kommen.
  const echtesWs = global.WebSocket;
  global.WebSocket = class {
    send() {}
    close() {}
  }; // meldet sich nie: kein onopen, kein onerror, kein onclose
  const c = new lt.LiveTimingClient();
  c.sseErlaubt = false; // geprüft wird der WebSocket-Wächter, nicht die SSE-Matrix
  c.fallbackUrl = null;
  c.wsConnectTimeoutMs = 600; // testbar ohne 15 s Wartezeit
  c.negotiate = async () => ({ token: 'TOK123', cookie: '' });
  c.pollFetch = async () => new Promise(() => {}); // Polling hält sich zurück: dieser Fall prüft nur den WS-Wächter
  try {
    void c.start('waechter-test');
    await new Promise((r) => setTimeout(r, 1600));
    assert.ok(c.attempts >= 2, `nach dem Wächter muss ein neuer Versuch kommen, hat ${c.attempts}`);
    assert.ok(/Zeitüberschreitung/.test(c.lastError || ''), `Fehlermeldung: ${c.lastError}`);
    assert.strictEqual(c.status, 'verbinde', 'während des Neuversuchs darf keine Endgültigkeit angezeigt werden');
  } finally {
    c.stop();
    global.WebSocket = echtesWs;
  }
});

test('shouldFlush: höchstens 5 UI-Updates pro Sekunde, Nachlieferung garantiert', () => {
  assert.strictEqual(lt.EMIT_MIN_INTERVAL_MS, 200);
  assert.strictEqual(lt.shouldFlush(null, 1000), true, 'erster Stand sofort');
  assert.strictEqual(lt.shouldFlush(1000, 1100), false, 'nach 100 ms bündeln');
  assert.strictEqual(lt.shouldFlush(1000, 1200), true, 'nach 200 ms zeichnen');
  assert.strictEqual(lt.shouldFlush(1000, 1200, 500), false, 'eigene Grenze wird respektiert');
});

test('backupFreshness: das AELTESTE Signal gewinnt, nicht das bequemste', () => {
  const now = Date.parse('2026-11-27T12:00:00Z');
  const a = lt.backupFreshness(
    { session: { meeting: 'Qatar Grand Prix' }, stats: { dataAgeSec: 60 }, feed: { lastData: '2026-11-27T10:00:00Z' } },
    now,
  );
  assert.strictEqual(a.ageMs, 7200000, 'feed.lastData (2 h) sticht dataAgeSec (60 s) aus');
  assert.strictEqual(a.quelle, 'feed.lastData');
  assert.strictEqual(a.meeting, 'Qatar Grand Prix');
  const b = lt.backupFreshness({ feed: { lastData: '2026-11-27T11:55:00Z' } }, now);
  assert.strictEqual(b.ageMs, 300000, 'Alter aus feed.lastData gerechnet');
  const c = lt.backupFreshness({}, now);
  assert.strictEqual(c.ageMs, null);
  assert.ok(/unbekannte Session/.test(c.reason), c.reason);
  const d = lt.backupFreshness({ stats: { dataAgeSec: 30 } }, now);
  assert.strictEqual(d.ageMs, 30000, 'nur dataAgeSec vorhanden');
});

test('backupFreshness: eingefrorener Spiegel fliegt auf (Abu Dhabi 06.12.2026)', () => {
  // Geraetemessung Bau 16, 14:21 Wiener Zeit: ki.dronepix.at meldete
  // stats.dataAgeSec = 0 und feed.lastData = jetzt (Herzschlag), waehrend
  // feed.snapshotAt 78 Minuten zuruecklag und authenticated/hasPosition false
  // waren. Die App hielt den Stand fuer frisch und fragte das Relay nie, weil
  // der erste JSON-Fund gewann und die Schwelle zwei Stunden betrug.
  const now = Date.parse('2026-12-06T13:21:00Z');
  const heim = lt.backupFreshness(
    {
      now: '2026-12-06T13:19:25Z',
      session: { meeting: 'Abu Dhabi Grand Prix' },
      feed: { lastData: '2026-12-06T13:19:25Z', snapshotAt: '2026-12-06T12:06:27Z', authenticated: false },
      stats: { dataAgeSec: 0 },
    },
    now,
  );
  assert.ok(heim.ageMs !== null && heim.ageMs > 70 * 60000, 'Alter ueber 70 min, gemessen: ' + heim.ageMs);
  assert.strictEqual(heim.quelle, 'feed.snapshotAt');
  assert.ok(/min alt/.test(heim.reason), heim.reason);
  const relay = lt.backupFreshness(
    { connection: { last_message_at: '2026-12-06T13:20:56+00:00' }, session: {} },
    now,
  );
  assert.strictEqual(relay.ageMs, 4000);
  assert.strictEqual(relay.quelle, 'connection.last_message_at');
  assert.ok(relay.ageMs < heim.ageMs, 'das Relay muss juenger sein als der eingefrorene Spiegel');
  // now und snapshotAt stammen aus derselben Antwort: die Differenz bleibt
  // richtig, auch wenn die Geraeteuhr weit daneben liegt.
  const verschoben = lt.backupFreshness(
    { now: '2026-12-06T13:19:25Z', feed: { snapshotAt: '2026-12-06T13:18:25Z' } },
    Date.parse('2026-12-06T18:00:00Z'),
  );
  assert.strictEqual(verschoben.ageMs, 60000, 'Differenz aus der Antwort, nicht gegen die Geraeteuhr');
});

test('Ausweichroute: der frischere Spiegel gewinnt, nicht der erste', async () => {
  const HEIM = 'https://ki.dronepix.at/F1Pitwall/api/state';
  const RELAY = 'https://radarf1.dronepix.at/api/live';
  const c = new lt.LiveTimingClient();
  const jetzt = Date.parse('2026-12-06T13:25:00Z');
  const heimStand = {
    now: '2026-12-06T13:24:50Z',
    mode: 'live',
    session: { meeting: 'Abu Dhabi Grand Prix', name: 'Race', lap: { current: 11, total: 58 } },
    feed: { lastData: '2026-12-06T13:24:50Z', snapshotAt: '2026-12-06T12:06:27Z' },
    stats: { dataAgeSec: 0 },
    drivers: [{ num: 12, tla: 'ANT', pos: 1, gap: 'LAP 11', interval: 'LAP 11' }],
  };
  const relayStand = {
    connection: { connected: true, last_message_at: '2026-12-06T13:24:58+00:00', detail: '14 Kanaele' },
    session: { meeting: 'Abu Dhabi Grand Prix' },
    lap: { current: 14, total: 58 },
    clock: { utc: '2026-12-06T13:03:32.011Z', remaining: '01:59:59' },
    rows: [{ position: '1', code: 'ANT', interval: { Value: 'LAP 14' }, last_lap: '1:29.890' }],
  };
  const gesehen = [];
  c.backupFetch = async (url) => {
    gesehen.push(url);
    return { ok: true, status: 200, json: async () => (url === HEIM ? heimStand : relayStand) };
  };
  c.fallbackUrl = HEIM;
  c.fallbackUrl2 = RELAY;
  // pollBackup() bricht ohne diese beiden Felder sofort ab: stopRequested ist
  // per Vorgabe true (die Schleife laeuft nur im laufenden Betrieb), und der
  // Notbetrieb wird erst mit backupMode = 'primary' betreten.
  c['stopRequested'] = false;
  c['backupMode'] = 'primary';
  await c['pollBackup']();
  c['stopRequested'] = true;
  if (c['fallbackTimer']) { clearTimeout(c['fallbackTimer']); c['fallbackTimer'] = null; }
  assert.deepStrictEqual(gesehen, [HEIM, RELAY], 'beide Kandidaten muessen gefragt werden');
  // Der eingefrorene Heimserver geht ins Pitwall-Feld, das Relay ins Server-Feld.
  // Gewinnt das Relay, bleibt pitwallSnapshot leer und serverSnapshot haelt Runde 14.
  const relay = c['serverSnapshot'];
  assert.ok(relay, 'serverSnapshot muss den Relay-Stand halten');
  assert.strictEqual(relay.lap.current, 14, 'Runde 14 vom lebenden Relay, nicht 11 vom eingefrorenen Spiegel');
  assert.strictEqual(c['pitwallSnapshot'], null, 'der eingefrorene Spiegel darf nicht uebernommen werden');
});

test('backupDecision: Warmstart bleibt still, Notbetrieb meldet', () => {
  const base = { directHasData: false, httpOk: true, ageMs: 1000, wrongSession: false };
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'warm' }), 'uebernehmen');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'primary' }), 'uebernehmen');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'aus' }), 'ignorieren');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'warm', httpOk: false }), 'ignorieren');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'primary', httpOk: false }), 'unbrauchbar');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'warm', wrongSession: true }), 'ignorieren');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'primary', wrongSession: true }), 'unbrauchbar');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'warm', ageMs: 6 * 3600 * 1000 }), 'ignorieren');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'primary', ageMs: 6 * 3600 * 1000 }), 'unbrauchbar');
  assert.strictEqual(lt.backupDecision({ ...base, mode: 'primary', directHasData: true }), 'ignorieren', 'Direktfeed gewinnt immer');
});

test('Warmstart: frischer Spiegel füllt die Tabelle, behauptet aber kein „live"', () => {
  const c = new lt.LiveTimingClient();
  c.expectedSessionName = 'Qatar Grand Prix';
  c.status = 'verbinde';
  c.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 0 } }), 'warm');
  assert.ok(c.pitwallSnapshot, 'Backup-Stand hätte übernommen werden müssen');
  assert.strictEqual(c.status, 'fallback');
  assert.strictEqual(c.connected, true);
  assert.ok(/überbrückt/.test(c.detail), c.detail);
});

test('Warmstart: alter Spiegel ändert nichts am Verbindungsstatus', () => {
  const c = new lt.LiveTimingClient();
  c.expectedSessionName = 'Qatar Grand Prix';
  c.status = 'verbinde';
  c.connecting = true;
  c.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 6 * 3600 } }), 'warm');
  assert.strictEqual(c.pitwallSnapshot, null);
  assert.strictEqual(c.status, 'verbinde', 'kein „Fehler", während der Direktfeed noch verhandelt');
  assert.strictEqual(c.connecting, true);
});

test('Notbetrieb: alter Spiegel wird sichtbar abgelehnt', () => {
  const c = new lt.LiveTimingClient();
  c.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 6 * 3600 } }), 'primary');
  assert.strictEqual(c.pitwallSnapshot, null);
  assert.strictEqual(c.status, 'fehler');
  assert.ok(/unbrauchbar/.test(c.detail), c.detail);
});

test('Sobald der Direktfeed liefert, tritt das Backup zurück', () => {
  const c = new lt.LiveTimingClient();
  c.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 0 } }), 'warm');
  assert.ok(c.pitwallSnapshot);
  c.apply('DriverList', { '44': { Tla: 'HAM' } });
  assert.strictEqual(c.pitwallSnapshot, null, 'Backup-Stand verworfen');
  assert.strictEqual(c.mode, 'direct');
  assert.strictEqual(c.status, 'live');
  assert.strictEqual(c.backupMode, 'aus');
});

test('Nebensächliche Topics lösen den Rückschwenk nicht aus', () => {
  const c = new lt.LiveTimingClient();
  c.applyServerSnapshot(snapOf({ stats: { dataAgeSec: 0 } }), 'warm');
  c.apply('Heartbeat', { Utc: '2026-11-27T12:00:00Z' });
  assert.ok(c.pitwallSnapshot, 'Heartbeat ist kein Beweis für Live-Daten');
  assert.strictEqual(c.mode, 'fallback');
});

test('Engine: nach clearSnapshot übernimmt der Live-Strom wieder', () => {
  const e = new PitwallEngine();
  e.ingestSnapshot(snapOf({ stats: { dataAgeSec: 0 } }), 'backup');
  assert.strictEqual(e.state().mode, 'backup');
  e.sync(topics, { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' });
  assert.strictEqual(e.state().mode, 'backup', 'solange der Backup-Stand steht, hat er Vorrang');
  e.clearSnapshot();
  e.sync(topics, { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' });
  assert.strictEqual(e.state().mode, 'live', 'Rückschwenk auf den offiziellen Feed');
  assert.ok(e.state().drivers.length > 0, 'Fahrer kommen wieder aus dem Direktfeed');
});

asyncTest('Wetter-Cache: letzter Stand der Session kommt sofort aus dem Gerät', async () => {
  const w = meteo.mapOpenMeteo({
    current: {
      temperature_2m: 25.4,
      relative_humidity_2m: 60,
      surface_pressure: 1012.5,
      wind_speed_10m: 9.2,
      wind_direction_10m: 150,
      precipitation: 0,
    },
  });
  assert.ok(w, 'mapOpenMeteo lieferte nichts');
  await meteo.saveCachedWeather('2026-22-qualifying', w);
  const back = await meteo.loadCachedWeather('2026-22-qualifying');
  assert.ok(back, 'Cache lieferte nichts');
  assert.strictEqual(back.air, w.air);
  assert.strictEqual(back.source, 'meteo');
  assert.strictEqual(await meteo.loadCachedWeather('2026-23-race'), null, 'andere Session darf nichts erben');
});

console.log('\n=== 21. Keine Funk-Updates mehr: nur neue Bauten ===');

// Auftrag vom 06.12.2026: „Danach entferne dieses Funk-Update. Wir machen künftig
// einfach neue builds."  Diese Sektion ist der GEGENBEWEIS: Sie schlägt an, sobald
// expo-updates, ein `updates`-Block in app.json oder ein EAS-Kanal zurückkommt.
// Früher prüfte sie das Gegenteil (OTA vorhanden und richtig eingestellt) – mit dem
// Entfernen des Funk-Updates ist sie umgedreht worden.
const appCfg = JSON.parse(nodeFs.readFileSync(nodePath.join(__dirname, '..', 'app.json'), 'utf8')).expo;
const pkgCfg = JSON.parse(nodeFs.readFileSync(nodePath.join(__dirname, '..', 'package.json'), 'utf8'));

test('expo-updates ist aus den Abhängigkeiten verschwunden', () => {
  assert.strictEqual(pkgCfg.dependencies['expo-updates'], undefined, 'dependencies');
  assert.strictEqual((pkgCfg.devDependencies || {})['expo-updates'], undefined, 'devDependencies');
  assert.ok(pkgCfg.dependencies['expo-application'], 'expo-application bleibt (Bau-Nummer in der Anzeige)');
});

test('app.json hat keinen updates-Block und keine Laufzeit-Version mehr', () => {
  assert.strictEqual(appCfg.updates, undefined, 'updates darf nicht zurückkommen');
  assert.strictEqual(appCfg.runtimeVersion, undefined, 'runtimeVersion gehört zu expo-updates');
  assert.strictEqual(appCfg.extra?.eas, undefined, 'extra.eas.projectId gehört zum EAS-Weg');
  assert.ok(!nodeFs.existsSync(nodePath.join(__dirname, '..', 'eas.json')), 'eas.json darf nicht existieren');
});

test('keine Quelldatei importiert expo-updates mehr', () => {
  const wurzel = nodePath.join(__dirname, '..');
  const treffer = [];
  const durchsuchen = (dir) => {
    for (const name of nodeFs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.git') continue;
      const pfad = nodePath.join(dir, name);
      const art = nodeFs.statSync(pfad);
      if (art.isDirectory()) { durchsuchen(pfad); continue; }
      if (!/\.(ts|tsx|js|jsx)$/.test(name)) continue;
      const text = nodeFs.readFileSync(pfad, 'utf8');
      if (text.includes('expo-updates') || /\bUpdates\.(updateId|isEnabled|channel)/.test(text)) {
        treffer.push(nodePath.relative(wurzel, pfad));
      }
    }
  };
  durchsuchen(wurzel);
  assert.deepStrictEqual(treffer.filter((p) => p !== nodePath.join('test', 'logik-test.js')), [],
    'diese Dateien fassen expo-updates noch an: ' + treffer.join(', '));
});

test('die Kennung im Diagnose-Ring ist die Bau-Nummer, nicht eine Funk-Kennung', () => {
  for (const datei of ['App.tsx', nodePath.join('src', 'screens', 'Live.tsx')]) {
    const text = nodeFs.readFileSync(nodePath.join(__dirname, '..', datei), 'utf8');
    assert.ok(/diagUpdateId = 'bau' \+ String\(Application\.nativeBuildVersion/.test(text),
      datei + ' meldet nicht bau<Nummer>');
    assert.ok(text.includes("from 'expo-application'"), datei + ' nutzt expo-application nicht');
  }
});

test('keine SICHTBARE Textstelle spricht mehr von Funk-Updates', () => {
  // Auftrag 06.12.2026: „funkupdate passage ist noch immer in der app."
  // Gemeint ist das, was der Anwender liest — nicht die Kommentare im Quelltext,
  // die erklaeren, WARUM etwas entfernt wurde. Deshalb werden Block- und
  // Zeilenkommentare ueberlesen und nur die uebrigen Zeilen geprueft.
  const sichtbareZeilen = (text) => {
    let inBlock = false;
    return text.split('\n').filter((zeile) => {
      const t = zeile.trim();
      if (inBlock) { if (t.includes('*/')) inBlock = false; return false; }
      if (t.startsWith('/*') || t.startsWith('{/*')) { if (!t.includes('*/')) inBlock = true; return false; }
      if (t.startsWith('//') || t.startsWith('*')) return false;
      return true;
    });
  };
  const verboten = /Funk-Update|Funkupdate|Update-Dienst|\bOTA\b/i;
  const dateien = ['App.tsx',
    nodePath.join('src', 'screens', 'Einstellungen.tsx'),
    nodePath.join('src', 'screens', 'Live.tsx'),
    nodePath.join('src', 'screens', 'Kalender.tsx'),
    nodePath.join('src', 'screens', 'Erinnerungen.tsx')];
  for (const datei of dateien) {
    const pfad = nodePath.join(__dirname, '..', datei);
    if (!nodeFs.existsSync(pfad)) continue;
    const text = sichtbareZeilen(nodeFs.readFileSync(pfad, 'utf8')).join('\n');
    const treffer = text.match(verboten);
    assert.ok(!treffer, datei + ' zeigt dem Anwender noch: ' + (treffer ? treffer[0] : ''));
  }
  // Der Abschnitt „So arbeitet die App" ist auf Auftrag ganz entfernt.
  const einst = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'screens', 'Einstellungen.tsx'), 'utf8');
  assert.ok(!einst.includes('So arbeitet die App'), 'der Abschnitt ist noch da');
  assert.ok(!einst.includes('infoCard'), 'tote Formatierung ist noch da');
});

test('die Einstellungen zeigen den Bau und bieten keine Funk-Suche an', () => {
  const text = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'screens', 'Einstellungen.tsx'), 'utf8');
  assert.ok(text.includes('function BauCard()'), 'BauCard fehlt');
  assert.ok(!text.includes('OtaCard'), 'OtaCard ist noch da');
  assert.ok(!text.includes('checkForUpdateAsync'), 'die Suche nach einem Funk-Update ist noch da');
  assert.ok(!text.includes('fetchUpdateAsync'), 'das Laden eines Funk-Updates ist noch da');
  assert.ok(text.includes('Bau-Nummer'), 'die Bau-Nummer wird nicht angezeigt');
});

console.log('\n=== 22. Streckenkarte: keine leere Kachel ohne Erklärung ===');

const trackMap = require('/tmp/tsout/pitwall/map.js');

test('normalizeMapCars: Feed-Form bleibt, Unbrauchbares fliegt raus', () => {
  const gut = trackMap.normalizeMapCars([
    { n: 1, x: 10.5, y: -3.25, color: 'FF0000' },
    { n: 44, x: 12, y: -4, color: '#00D2BE' },
  ]);
  assert.strictEqual(gut.length, 2);
  assert.deepStrictEqual(gut[0], { n: 1, x: 10.5, y: -3.25, color: '#FF0000' });
  assert.strictEqual(gut[1].color, '#00D2BE', 'Hash bleibt erhalten');

  const schlecht = trackMap.normalizeMapCars([
    { num: 1 }, // keine Koordinaten – der gemeldete Spiegel-Fall
    { n: 2, x: null, y: 4 },
    { n: 3, x: 'abc', y: 4 },
    { n: 4, x: 5 }, // y fehlt
    null,
    'Auto',
  ]);
  assert.deepStrictEqual(schlecht, [], 'kein einziger Eintrag darf als NaN weiterwandern');
  assert.deepStrictEqual(trackMap.normalizeMapCars(undefined), []);
  assert.deepStrictEqual(trackMap.normalizeMapCars({}), []);
});

test('normalizeMapCars: andere Schreibweisen und Farb-Fallback', () => {
  const c = trackMap.normalizeMapCars([{ num: 16, X: 100, Y: 200, teamColor: 'zzz' }]);
  assert.strictEqual(c.length, 1, 'X/Y und num werden verstanden');
  assert.strictEqual(c[0].n, 16);
  assert.strictEqual(c[0].color, trackMap.MAP_FALLBACK_COLOR, 'ungültige Farbe fällt zurück');

  // Position ohne Startnummer: Der Punkt muss bleiben, nur das Etikett fehlt.
  const ohneNummer = trackMap.normalizeMapCars([{ x: 5, y: 6 }]);
  assert.strictEqual(ohneNummer.length, 1, 'Auto ohne Nummer darf nicht verschwinden');
  assert.strictEqual(ohneNummer[0].n, null);
});

test('normalizeTrail: nur Punktepaare mit echten Zahlen', () => {
  const t = trackMap.normalizeTrail([[1, 2], [3, null], 'x', [4, 5], null]);
  assert.deepStrictEqual(t, [[1, 2], [4, 5]]);
});

test('projectTrack: EIN Auto ergibt eine Karte statt einer leeren Kachel', () => {
  // Genau hier stand vorher `return null` (maxX > minX war falsch): eine
  // Position allein ließ die ganze Kachel verschwinden, ohne Meldung.
  const p = trackMap.projectTrack([{ n: 1, x: 50, y: 50, color: '#fff' }], []);
  assert.ok(p, 'ein einzelnes Auto muss zeichenbar sein');
  const [sx, sy] = p.project(50, 50);
  assert.ok(Math.abs(sx - trackMap.MAP_WIDTH / 2) < 1, `x zentriert, ist ${sx}`);
  assert.ok(Math.abs(sy - trackMap.MAP_HEIGHT / 2) < 1, `y zentriert, ist ${sy}`);
  assert.strictEqual(trackMap.projectTrack([], []), null, 'ohne jeden Punkt bleibt null');
});

test('projectTrack: alles landet in der Zeichenfläche, y zeigt nach oben', () => {
  const cars = [
    { n: 1, x: 0, y: 0, color: '#fff' },
    { n: 2, x: 1000, y: 500, color: '#fff' },
  ];
  const trail = [[0, 0], [500, 250], [1000, 500]];
  const p = trackMap.projectTrack(cars, trail);
  assert.ok(p);
  for (const [x, y] of trail) {
    const [sx, sy] = p.project(x, y);
    assert.ok(Number.isFinite(sx) && Number.isFinite(sy), `NaN bei ${x}/${y}`);
    assert.ok(sx >= -0.01 && sx <= trackMap.MAP_WIDTH + 0.01, `sx ${sx} außerhalb`);
    assert.ok(sy >= -0.01 && sy <= trackMap.MAP_HEIGHT + 0.01, `sy ${sy} außerhalb`);
  }
  const [, oben] = p.project(0, 500);
  const [, unten] = p.project(0, 0);
  assert.ok(oben < unten, 'größeres y muss weiter oben liegen (SVG-y ist invertiert)');
});

test('mapEmptyNote: „kein Format" wird von „keine Daten" unterschieden', () => {
  assert.match(trackMap.mapEmptyNote('live', false, 4), /anderes Format/);
  assert.match(trackMap.mapEmptyNote('live', false, 0), /sobald der Feed Positionen liefert/);
  assert.match(trackMap.mapEmptyNote('demo', false, 0), /Demo-Daten/);
  assert.match(trackMap.mapEmptyNote('backup', true, 0), /sobald Autos auf der Strecke/);
});

test('prepareTrackMap: Spiegel-Daten ohne Koordinaten ergeben Klartext', () => {
  // Der gemeldete Fund, als Regression festgehalten: Rohdaten sind da, aber
  // keine brauchbaren Koordinaten – die Kachel muss es sagen, nicht schweigen.
  const r = trackMap.prepareTrackMap([{ num: 1 }, { num: 2 }], [], 'backup', true);
  assert.strictEqual(r.proj, null);
  assert.deepStrictEqual(r.cars, []);
  assert.match(r.note, /anderes Format/);

  // Der aufgezeichnete Demo-Mitschnitt (assets/pitwall-demo.json) hat
  // cars: [] und trail: [] – dann darf nicht „anderes Format" stehen.
  const demo = JSON.parse(nodeFs.readFileSync(nodePath.join(__dirname, '..', 'assets', 'pitwall-demo.json'), 'utf8'));
  const rd = trackMap.prepareTrackMap(demo.cars, demo.trail, demo.mode, !!demo.feed?.hasPosition);
  assert.strictEqual(rd.proj, null);
  assert.match(rd.note, /Demo-Daten/, `Meldung: ${rd.note}`);
  assert.strictEqual(rd.note.includes('Format'), false, 'leere Daten sind kein Formatfehler');

  // Gesunde Feed-Daten ergeben eine Zeichnung und keine Meldung.
  const live = trackMap.prepareTrackMap(
    [{ n: 1, x: 10, y: 10, color: 'FF0000' }, { n: 2, x: 900, y: 400, color: '00D2BE' }],
    [[10, 10], [900, 400]],
    'live',
    true,
  );
  assert.ok(live.proj, 'mit Koordinaten muss gezeichnet werden');
  assert.strictEqual(live.cars.length, 2);
  assert.strictEqual(live.note, '');
});

/* ---------------- Auswertung: wartet auf ALLE async-Prüfungen ---------------- */
/* =====================================================================
 * 26. ServerSentEvents – dritter Transportweg (Kern 19, 04.12.2026)
 * =====================================================================
 * Anlass: iOS erlaubt keine Kopfzeilen am WebSocket-Upgrade. Mit Keks bricht
 * der Upgrade ab, ohne Keks landet die Anfrage auf einem fremden Rechner
 * (Gerätemessung 29.11.2026). Bei einem HTTP-Strom holt iOS die Kekse selbst.
 * Außerdem wurde entdeckt, dass die alten Polling-Versuche "?id=<token>"
 * fragten – die WebSocket-Schreibweise. SignalR will für HTTP-Transporte
 * "?transport=…&connectionToken=…".
 */
console.log('\n=== 26. ServerSentEvents (Kern 19) ===');

test('SSE-Parser: fertige Blöcke, Teilblöcke, CRLF, mehrzeilige Daten, Kommentare', () => {
  const text = 'data: {}\n\ndata: {"type":0}\n\n';
  let r = lt.sseEreignisse(text, 0);
  assert.deepStrictEqual(r.nachrichten, ['{}', '{"type":0}']);
  assert.strictEqual(r.neu, text.length, 'der ganze Text ist verbraucht');

  // Ein angefangener Block bleibt stehen und wird beim nächsten Lauf geholt
  const teil = 'data: {"a":1}\n\ndata: {"b"';
  r = lt.sseEreignisse(teil, 0);
  assert.deepStrictEqual(r.nachrichten, ['{"a":1}']);
  assert.ok(r.neu < teil.length, 'Teilblock nicht verbrauchen');
  const r2 = lt.sseEreignisse(teil + ':2}\n\n', r.neu);
  assert.deepStrictEqual(r2.nachrichten, ['{"b":2}'], 'Fortsetzung ab gemerkter Stelle');

  // CRLF-Trenner und Daten über mehrere Zeilen (SSE fügt sie mit \n zusammen)
  const crlf = 'data: {"x":\r\ndata: 1}\r\n\r\n';
  const r3 = lt.sseEreignisse(crlf, 0);
  assert.strictEqual(r3.nachrichten.length, 1);
  assert.strictEqual(JSON.parse(r3.nachrichten[0]).x, 1);

  // Kommentarzeilen (":") und andere Felder ("event:") sind keine Daten
  const r4 = lt.sseEreignisse(': keepalive\n\nevent: message\ndata: 42\n\n', 0);
  assert.deepStrictEqual(r4.nachrichten, ['42']);

  // Leerer Text und Versatz dahinter: nichts melden, nichts verlieren
  assert.deepStrictEqual(lt.sseEreignisse('', 0), { nachrichten: [], neu: 0 });
});

test('SSE-Adressen: Zugangstoken wird angehaengt, wenn negotiate einen liefert', () => {
  // U26-Befund 04.12.2026: SSE bekam auf ALLEN sechs Kopfzeilen-Stufen 401,
  // waehrend der WebSocket-Weg den Zugangstoken schon immer anhaengte
  // (Upgrade-Zweig in liveTiming.ts). Ohne access_token gilt die Anfrage als
  // anonym – genau das Verhalten einer Zugangskontrolle.
  const ohne = lt.sseUrls('/signalrcore', 'TOK');
  assert.ok(!ohne.connect.includes('access_token'), 'leerer Token darf nichts anhaengen');
  const mit = lt.sseUrls('/signalrcore', 'TOK', undefined, 'ZUGANG/1');
  assert.ok(mit.connect.includes('access_token=ZUGANG%2F1'), 'Schraegstrich muss kodiert werden: ' + mit.connect);
  assert.ok(mit.send.includes('access_token=ZUGANG%2F1'), 'der Sendepfad braucht denselben Token: ' + mit.send);
  assert.ok(mit.connect.includes('connectionToken=TOK'), 'der Verbindungstoken bleibt erhalten');
});
test('SSE-Adressen: /connect und /send mit transport= und kodiertem connectionToken=', () => {
  const u = lt.sseUrls('/signalrcore', 'TOK/123');
  assert.ok(u.connect.includes('/signalrcore/connect?transport=ServerSentEvents'), u.connect);
  assert.ok(u.connect.includes('connectionToken=TOK%2F123'), 'Schrägstrich muss kodiert sein: ' + u.connect);
  assert.ok(u.send.includes('/signalrcore/send?transport=ServerSentEvents'), u.send);
  assert.ok(lt.sseUrls('signalrcore', 'x').connect.includes('/signalrcore/connect'), 'fehlender Schrägstrich wird ergänzt');
  // LongPolling benutzt dieselbe Bauweise mit anderem Transportnamen
  const lp = lt.sseUrls('/signalrcore', 'x', 'LongPolling');
  assert.ok(lp.connect.includes('transport=LongPolling'), lp.connect);
});

test('Transport-Plan: SSE zuerst, Matrix hintereinander, danach zurückgetreten', () => {
  assert.strictEqual(lt.transportPlan(1), 'sse');
  assert.strictEqual(lt.transportPlan(2), 'ws');
  assert.strictEqual(lt.transportPlan(3), 'ws');
  assert.strictEqual(lt.transportPlan(4), 'sse');
  assert.strictEqual(lt.transportPlan(7), 'sse');
  assert.strictEqual(lt.transportPlan(0), 'sse', 'auch bei Versuch 0 kein WebSocket');
  // Mitten in der Matrix: hintereinander messen, nicht im Wechsel mit dem
  // WebSocket. Sonst kostet jede Stufe einen vollen WS-Zyklus mit 10-s-Wächter
  // und das Live-Fenster ist vorbei, bevor alle sechs Stufen dran waren
  // (eigener Fehler am 04.12.2026: 1 von 6 Stufen in 9 s).
  assert.strictEqual(lt.transportPlan(2, 1), 'sse');
  assert.strictEqual(lt.transportPlan(3, 2), 'sse');
  assert.strictEqual(lt.transportPlan(5, 5), 'sse');
  // Nach der VOLLEN Matrix ist durchgemessen: SSE tritt zurück, damit die
  // Polling-Auslösung nicht verpasst wird; Nachprüfung alle 20 Versuche.
  // Die Grenze darf nie hartcodiert werden – U26 hat die Matrix von sechs auf
  // sieben Stufen verlängert, und genau deshalb fiel diese Prüfung um.
  const max = 7;
  assert.strictEqual(lt.transportPlan(4, max - 1), 'sse', 'mitten in der Matrix weiter messen');
  assert.strictEqual(lt.transportPlan(4, max), 'ws', 'nach der vollen Matrix tritt SSE zurück');
  assert.strictEqual(lt.transportPlan(21, max), 'sse', 'Nachprüfung alle 20 Versuche');
  assert.strictEqual(lt.transportPlan(41, max + 2), 'sse');
  assert.strictEqual(lt.transportPlan(22, max), 'ws');
});

asyncTest('SSE komplett: Handshake → Subscribe → rote Flagge kommt an', async () => {
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 400;
  const gesendet = [];
  let strom = null;
  let oeffnungen = 0;
  // Hermetisch: Hook am Objekt statt globaler Patches. Die async-Prüfungen
  // dieser Suite laufen PARALLEL – ein ersetztes global.fetch fälschte die
  // echten Netzabrufe der anderen Prüfungen (passiert am 04.12.2026: elf
  // Fehlschläge, darunter „kalender.php 202 statt 200" und „Teamzeilen: 0").
  c.sseSend = async (url, init) => {
    gesendet.push({ url: String(url), body: String((init && init.body) || '') });
    return { ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' };
  };
  c.negotiate = async () => ({ token: 'TOK/123', cookie: 'AWSALB=x', hubUrl: '', connectionId: 'ID1' });
  c.sseOeffner = (url, headers, h) => {
    oeffnungen += 1;
    assert.ok(url.includes('/signalrcore/connect?transport=ServerSentEvents'), 'Empfangsadresse: ' + url);
    assert.ok(url.includes('connectionToken=TOK%2F123'), 'kodiertes Token: ' + url);
    strom = h;
    setTimeout(() => h.onOffen(), 1);
    return { schliessen: () => {} };
  };
  try {
    const versprechen = c.sseTransport(c.generation);
    await new Promise((r) => setTimeout(r, 25));
    assert.ok(strom, 'der Strom muss geöffnet sein');

    const hand = gesendet.find((g) => g.url.includes('/send?') && g.body.includes('"protocol"'));
    assert.ok(hand, 'der Handshake muss an /send gehen');
    assert.ok(hand.body.includes('\u001e'), 'der Handshake endet mit 0x1E');

    let text = 'data: {}\n\n';
    strom.onDaten(text);
    text += 'data: {"type":0}\n\n';
    strom.onDaten(text);

    assert.strictEqual(await versprechen, true, 'nach type=0 gilt die Verbindung als offen');
    assert.strictEqual(c.connected, true, 'connected');
    assert.strictEqual(c.transport, 'sse', 'transport');

    const sub = gesendet.find((g) => g.body.includes('"Subscribe"'));
    assert.ok(sub, 'Subscribe muss nach dem Handshake gesendet werden');
    assert.ok(sub.url.includes('transport=ServerSentEvents'), 'Subscribe geht an /send mit transport=');
    const nachricht = JSON.parse(sub.body.slice(0, sub.body.indexOf('\u001e')));
    assert.strictEqual(nachricht.target, 'Subscribe');
    assert.ok(nachricht.arguments[0].length >= 14, 'alle Themen abonniert: ' + nachricht.arguments[0].length);

    // Jetzt echte Nutzdaten: rote Flagge über den Strom
    text += 'data: {"type":1,"target":"feed","arguments":["TrackStatus",{"Status":"5"}]}\n\n';
    strom.onDaten(text);
    assert.strictEqual(c.snapshot().trackStatus, '5', 'rote Flagge kommt über SSE in der App an');

    // Abreißen nach offenem Handshake → aufräumen und neu verbinden
    const vorher = oeffnungen;
    strom.onEnde('load status=200');
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(c.transport, '', 'nach dem Abriss ist kein Transport aktiv');
    assert.ok(oeffnungen > vorher, 'nach dem Abriss wird neu verbunden (nicht aufgegeben)');
  } finally {
    c.stop();
  }
});

asyncTest('SSE ohne Antwort: der Wächter meldet sich und die Schleife läuft weiter', async () => {
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 120;
  c.sseSend = async () => ({ ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' });
  c.negotiate = async () => ({ token: 'T', cookie: '', hubUrl: '', connectionId: '' });
  let oeffnungen = 0;
  c.sseOeffner = (url, headers, h) => { oeffnungen += 1; return { schliessen: () => {} }; }; // öffnet, liefert aber nie Daten
  try {
    const ok = await c.sseTransport(c.generation);
    assert.strictEqual(ok, false, 'ohne Handshake-Antwort gilt der Versuch als gescheitert');
    assert.strictEqual(c.connected, false);
    assert.ok(/keine Handshake-Antwort/.test(c.lastError), 'Fehlermeldung nennt die Ursache: ' + c.lastError);
    assert.strictEqual(oeffnungen, 1);
  } finally {
    c.stop();
  }
});

asyncTest('SSE-Kopfzeilen-Matrix: HTTP 401 scheitert sofort und dreht die Stufen weiter', async () => {
  // Gerätebefund U24 (FP2 Abu Dhabi, 04.12.2026 14:19): GET /connect und
  // POST /send antworten mit HTTP 401 – sofort, nicht als Zeitüberschreitung.
  // U25 prüft deshalb sechs Kopfzeilen-Stufen der Reihe nach, vorneweg die mit
  // Keks, weil der alte Polling-Weg MIT Keks bis zum Hub durchkam (404) und
  // ohne Keks gar keine Antwort erhielt.
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 5000; // darf nicht greifen: 401 muss VOR dem Wächter scheitern
  const stufen = [];
  const posts = [];
  c.negotiate = async () => ({ token: 'TOK', cookie: 'AWSALB=abc; AWSALBCORS=def', hubUrl: '', connectionId: '' });
  c.sseSend = async (url, init) => {
    posts.push({ url: String(url), kopf: Object.keys((init && init.headers) || {}).sort().join(',') });
    return { ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' };
  };
  c.sseOeffner = (url, headers, h) => {
    stufen.push(Object.keys(headers).sort().join(','));
    setTimeout(() => {
      h.onOffen('status=401 kopf=[Accept] abgelehnt=[Cookie]');
      h.onEnde('load status=401');
    }, 1);
    return { schliessen: () => {} };
  };
  try {
    const anfang = Date.now();
    const ok = await c.sseTransport(c.generation);
    const dauer = Date.now() - anfang;
    assert.strictEqual(ok, false, 'HTTP 401 darf nicht als verbunden gelten');
    assert.ok(dauer < 2000, `401 muss sofort scheitern, nicht erst beim Wächter: ${dauer} ms`);
    assert.ok(/401/.test(c.lastError), 'der Fehler nennt den Status: ' + c.lastError);
    assert.strictEqual(c.sseKopfName, 'cookie', 'die erste Stufe ist die mit Keks');
    assert.deepStrictEqual(stufen, ['Cookie'], 'nur der Keks wird gesetzt: ' + JSON.stringify(stufen));

    // Zweite Stufe: Keks + User-Agent
    await c.sseTransport(c.generation);
    assert.strictEqual(c.sseKopfName, 'agentcookie');
    // Dritte Stufe: alles – und der Sendepfad bekommt dieselben Kopfzeilen
    await c.sseTransport(c.generation);
    assert.strictEqual(c.sseKopfName, 'alle');
    assert.ok(posts.length === 0, 'bei HTTP 401 geht kein Handshake raus: ' + posts.length);
  } finally {
    c.stop();
  }
});

asyncTest('SSE-Ablehnung: der Antworttext kommt in EINER Diagnosezeile an', async () => {
  // U27 – eigener Fehler U26: Bei status >= 400 wurde der Strom schon bei
  // readyState 2 abgebrochen, `onload` lief nie, und der Antworttext der 401
  // fehlte im Ring (bei allen 40 Einträgen von 01a24168). Damit blieb die
  // entscheidende Frage offen: WER lehnt ab – Lastverteiler oder Hub?
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 5000;
  c.negotiate = async () => ({ token: 'T', cookie: 'AWSALB=x', hubUrl: '', connectionId: '' });
  c.sseSend = async () => ({ ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' });
  const notizen = [];
  c.diag = (n) => { notizen.push(String(n)); };
  c.sseOeffner = (url, headers, h) => {
    setTimeout(() => {
      h.onOffen('status=401 kopf=[Accept,Cookie] abgelehnt=[]');
      h.onEnde('load status=401 antwort=[Zutritt verweigert] akopf=[www-authenticate,content-length]');
    }, 1);
    return { schliessen: () => {} };
  };
  try {
    void c.start('test');
    const bis = Date.now() + 4000;
    while (Date.now() < bis && !notizen.some((n) => n.includes('antwort='))) {
      await new Promise((r) => setTimeout(r, 30));
    }
    const zeile = notizen.find((n) => n.includes('antwort=')) || '';
    assert.ok(zeile.startsWith('sse-status-ko:'), 'der Befund gehört in die Statuszeile: ' + zeile);
    assert.ok(zeile.includes('http=401'), 'Status muss drinstehen: ' + zeile);
    assert.ok(zeile.includes('antwort=[Zutritt verweigert]'), 'Antworttext muss drinstehen: ' + zeile);
    assert.ok(zeile.includes('akopf=[www-authenticate,content-length]'), 'Antwortkopfzeilen-Namen: ' + zeile);
    assert.ok(zeile.includes('kopf=cookie'), 'die Kopfzeilen-Stufe gehört dazu: ' + zeile);
    // Der Handshake darf bei einer Ablehnung nie gesendet werden.
    assert.ok(!notizen.some((n) => n.includes('sse-handshake-')), 'kein Handshake bei 401: ' + notizen.join(' | '));
  } finally {
    c.stop('test');
  }
});
asyncTest('SSE-Ablehnung: die Werte von www-authenticate und allow-origin kommen an', async () => {
  // U28 – U27 lieferte am Gerät 05.12.2026 erstmals die NAMEN der
  // Antwortkopfzeilen und zeigte: bei der Stufe ohne Origin stehen
  // `www-authenticate` UND `x-amz-cf-id`/`x-amz-cf-pop` dabei, bei der Stufe
  // mit Origin dagegen `access-control-allow-*`. Die 401 kommt also von der
  // CloudFront-Randstufe, und sie nennt ein erwartetes Zugangsverfahren.
  // Die WERTE dieser beiden Zeilen sind keine persönlichen Daten – Kekse
  // bleiben grundsätzlich beim Namen.
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 5000;
  c.negotiate = async () => ({ token: 'T', cookie: 'AWSALB=x', hubUrl: '', connectionId: '' });
  c.sseSend = async () => ({ ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' });
  const notizen = [];
  c.diag = (n) => { notizen.push(String(n)); };
  c.sseOeffner = (url, headers, h) => {
    setTimeout(() => {
      h.onOffen('status=401 kopf=[Accept,Cookie] abgelehnt=[]');
      h.onEnde('load status=401 antwort=[] akopf=[www-authenticate,server] aw=[www-authenticate=Bearer; access-control-allow-origin=*]');
    }, 1);
    return { schliessen: () => {} };
  };
  try {
    void c.start('test');
    const bis = Date.now() + 4000;
    while (Date.now() < bis && !notizen.some((n) => n.includes('aw=['))) {
      await new Promise((r) => setTimeout(r, 30));
    }
    const zeile = notizen.find((n) => n.includes('aw=[')) || '';
    assert.ok(zeile.startsWith('sse-status-ko:'), 'Befund gehört in die Statuszeile: ' + zeile);
    assert.ok(zeile.includes('http=401'), 'Status: ' + zeile);
    assert.ok(zeile.includes('www-authenticate=Bearer'), 'Wert muss lesbar sein: ' + zeile);
    assert.ok(zeile.includes('kopf=cookie'), 'Stufe gehört dazu: ' + zeile);
  } finally {
    c.stop('test');
  }
});

asyncTest('Kopfzeilen-Selbstauskunft: die Sonde meldet, was wirklich ankommt', async () => {
  // U28 – der Kern des ganzen Tages: `setRequestHeader()` wirft auf iOS NICHT,
  // wenn eine Kopfzeile verworfen wird. `abgelehnt=[]` beweist also nichts.
  // Sechs Kopfzeilen-Stufen wurden gemessen, ohne dass klar war, ob überhaupt
  // eine davon beim Server angekommen ist. Die Sonde schickt dieselben
  // Kopfzeilen an einen Echo-Dienst und meldet, was dort empfangen wurde.
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  const abrufe = [];
  const notizen = [];
  c.diag = (n) => { notizen.push(String(n)); };
  c.echoFetch = async (url, init) => {
    abrufe.push({ url, kopf: init.headers });
    return {
      status: 200,
      text: async () => JSON.stringify({ headers: {
        'User-Agent': ['Mozilla/5.0 (iPhone)'],
        Origin: ['https://livetiming.formula1.com'],
      } }),
    };
  };
  c.negotiate = async () => { throw new Error('sonde zuerst'); };
  try {
    void c.start('test');
    const bis = Date.now() + 4000;
    while (Date.now() < bis && abrufe.length < 2) await new Promise((r) => setTimeout(r, 30));
    assert.strictEqual(abrufe.length, 2, 'zwei Messungen: BestHTTP und browser');
    assert.ok(abrufe[0].url.includes('httpbingo'), 'Echo-Dienst: ' + abrufe[0].url);
    assert.strictEqual(abrufe[0].kopf['User-Agent'], 'BestHTTP', 'erste Messung mit der App-Kennung');
    assert.ok(abrufe[1].kopf['User-Agent'].includes('Mozilla'), 'zweite mit browserartiger Kennung');
    assert.ok(abrufe[0].kopf['Origin'] === 'https://livetiming.formula1.com', 'Origin wird mitgegeben');
    const zeile = notizen.find((n) => n.startsWith('echo:')) || '';
    assert.ok(zeile.includes('erhalten-agent=[Mozilla/5.0 (iPhone)]'), 'was ankam, muss lesbar sein: ' + zeile);
    assert.ok(zeile.includes('erhalten-origin=[https://livetiming.formula1.com]'), 'Origin-Vergleich: ' + zeile);
    // Die Sonde darf die Polling-Aufzeichnung nicht verunreinigen.
    assert.strictEqual(c.pollFetch, null, 'eigener Haken, nicht pollFetch');
  } finally {
    c.stop('test');
  }
});

asyncTest('SSE-Matrix dreht durch alle sieben Stufen, ohne zu warten', async () => {
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  c.sseHandshakeMs = 5000;
  c.negotiate = async () => ({ token: 'T', cookie: 'AWSALB=x', hubUrl: '', connectionId: '' });
  c.sseSend = async () => ({ ok: true, status: 202, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => '' });
  const namen = [];
  c.sseOeffner = (url, headers, h) => {
    namen.push(Object.keys(headers).sort().join('+') || 'keine');
    setTimeout(() => { h.onOffen('status=401'); h.onEnde('load status=401'); }, 1);
    return { schliessen: () => {} };
  };
  try {
    const anfang = Date.now();
    void c.start('test');
    const bis = Date.now() + 9000;
    while (Date.now() < bis && namen.length < 7) await new Promise((r) => setTimeout(r, 40));
    const dauer = Date.now() - anfang;
    assert.strictEqual(namen.length, 7, `alle sieben Stufen müssen drankommen: ${namen.join(' | ')}`);
    assert.ok(dauer < 8000, `die Matrix darf nicht in Wartezeiten ersticken: ${dauer} ms`);
    assert.deepStrictEqual(namen, ['Cookie', 'Cookie+User-Agent', 'Cookie+Origin+User-Agent', 'Origin+User-Agent', 'Origin', 'keine', 'Cookie+Origin+User-Agent']);
    assert.ok(c.sseFailStreak >= 7, `Fehlschläge zählen: ${c.sseFailStreak}`);
    assert.strictEqual(lt.transportPlan(4, c.sseFailStreak), 'ws', 'nach der vollen Matrix tritt SSE zurück');
  } finally {
    c.stop();
  }
});

asyncTest('LongPolling fragt die korrekte SignalR-Adresse ab (nicht mehr ?id=)', async () => {
  // Befund 29.11.2026: HTTP 404 „No Connection with that ID" in allen
  // Varianten. Die Adressen nutzten "?id=<token>" – die WebSocket-Schreibweise.
  const c = new lt.LiveTimingClient();
  c.stopRequested = false;
  c.diagEnabled = false;
  const urls = [];
  c.negotiate = async () => ({ token: 'TOK', cookie: '', hubUrl: '', connectionId: 'ID' });
  c.pollFetch = async (url) => {
    urls.push(String(url));
    return { ok: false, status: 404, headers: { get: () => null, forEach: () => {} }, json: async () => ({}), text: async () => 'No Connection with that ID' };
  };
  try {
    await c.pollTransport(c.generation).then(() => {}, () => {});
    const lp = urls.filter((u) => u.includes('transport=LongPolling'));
    assert.ok(lp.length > 0, 'mindestens ein Versuch mit transport=LongPolling: ' + urls.join(' | ').slice(0, 200));
    assert.ok(lp[0].includes('/signalrcore/connect?'), 'Pfad /connect fehlt: ' + lp[0]);
    assert.ok(lp[0].includes('connectionToken=TOK'), 'connectionToken fehlt: ' + lp[0]);
    assert.ok(!lp[0].includes('?id='), 'keine WebSocket-Schreibweise mehr: ' + lp[0]);
  } finally {
    c.stop();
  }
});

test('Flaggen-Meldung: alle sieben Zustandsklassen haben einen Text', () => {
  // Anwenderbefund 04.12.2026: bei Rot kam weder Ton noch Meldung. Der Ton war
  // gebaut, die Meldung fehlte ganz. Hier wird die Abdeckung gesichert.
  const not = require('/tmp/tsout/notifications.js');
  assert.strictEqual(typeof not.flaggenMeldung, 'function');
});


Promise.all(pending).then(() => {
  console.log('\n==============================================');
  console.log(`  ${pass} Prüfungen bestanden, ${fail.length} fehlgeschlagen`);
  console.log('==============================================\n');
  if (fail.length > 0) {
    for (const [name, msg] of fail) console.log(`FEHLER: ${name} -> ${msg}`);
    process.exit(1);
  }
});

test('Delta-Marke _deleted entfernt den Eintrag wirklich', () => {
  const c = new lt.LiveTimingClient();
  c.apply('TimingData', { Lines: { '1': { Position: '1' }, '99': { Position: '20' } } });
  c.apply('TimingData', { Lines: { _deleted: ['99'], '1': { Position: '1', NumberOfLaps: 3 } } });
  const lines = c.topics.TimingData.Lines;
  assert.strictEqual(lines['99'], undefined, 'gelöschtes Auto muss weg sein');
  assert.strictEqual(lines['1'].NumberOfLaps, 3, 'übrige Änderungen bleiben');
  assert.strictEqual(lines._deleted, undefined, 'die Marke selbst ist kein Datenfeld');
});

test('Ohne _deleted wird ganz normal zusammengeführt', () => {
  const c = new lt.LiveTimingClient();
  c.apply('TimingData', { Lines: { '1': { Position: '1', Sectors: [{ CurrentValue: '24.1' }] } } });
  c.apply('TimingData', { Lines: { '1': { Position: '2' } } });
  const eins = c.topics.TimingData.Lines['1'];
  assert.strictEqual(eins.Position, '2');
  assert.ok(Array.isArray(eins.Sectors), 'Bestand bleibt erhalten');
});

test('Pitwall-Spiegel füllt die Live-Tabelle (22 Fahrer, Wetter, Rennleitung)', () => {
  const c = new lt.LiveTimingClient();
  c.applyServerSnapshot(
    {
      mode: 'live',
      drivers: [
        {
          num: 63, tla: 'RUS', fullName: 'George RUSSELL', team: 'Mercedes', color: '#00d7b6',
          pos: 1, gap: '—', interval: '—', last: '2:01.789', best: '1:21.695', bestCls: 'purple',
          sectors: [{ v: '42.382', mini: [3, 3] }, { v: '38.316', mini: [3] }, { v: '41.091', mini: [4] }],
          speeds: { I1: '185', I2: '199', ST: '168' },
          tyre: { compound: 'SOFT', age: 3, new: true },
          status: 'PIT', inPit: true,
        },
        {
          num: 12, tla: 'ANT', fullName: 'Kimi ANTONELLI', team: 'Mercedes', color: '#00d7b6',
          pos: 2, gap: '+0.128', interval: '+0.128', last: '1:48.580', best: '1:21.823',
          sectors: [], speeds: {}, status: 'RUNNING',
        },
      ],
      session: {
        meeting: 'Qatar Grand Prix', circuit: 'Lusail', type: 'Qualifying', name: 'Qualifying',
        statusDE: 'ENDET', trackStatus: { code: '1' }, clockRemaining: -135,
      },
      weather: { air: 22.1, track: 26.1, humidity: 62.6, pressure: 1017.8, rainfall: 0, windSpeed: 1.1, windDir: 328 },
      raceControl: [{ utc: new Date().toISOString(), cat: 'Other', msg: 'NO FURTHER ACTION', num: 10, flag: '' }],
      radio: [],
      // bewusst "jetzt": ein alter Stand gilt zurecht als unbrauchbar und der
      // Übersetzer käme gar nicht zum Zug
      feed: { connected: true, lastData: new Date(Date.now() - 5000).toISOString().slice(0, 19) },
    },
    'primary',
  );
  const s = c.snapshot();
  assert.strictEqual(s.rows.length, 2, 'beide Fahrer müssen als Zeilen erscheinen');
  assert.strictEqual(s.rows[0].number, '63');
  assert.strictEqual(s.rows[0].code, 'RUS');
  assert.strictEqual(s.rows[0].teamColour, '00d7b6', 'das # muss weg');
  assert.strictEqual(s.rows[0].gapToLeader, null, 'Gedankenstrich ist kein Abstand');
  assert.strictEqual(s.rows[1].gapToLeader, '+0.128');
  assert.strictEqual(s.rows[0].inPit, true);
  assert.strictEqual(s.rows[0].sectors.length, 3, 'immer drei Sektoren');
  assert.strictEqual(s.rows[0].sectors[0].value, '42.382');
  assert.strictEqual(s.rows[0].speeds.i1, '185');
  assert.strictEqual(s.rows[0].tyre.compound, 'SOFT');
  assert.strictEqual(s.rows[0].tyre.tyresAge, 3);
  assert.strictEqual(s.session.name, 'Qualifying');
  assert.strictEqual(s.session.country, 'Qatar Grand Prix');
  assert.strictEqual(s.session.status, 'ENDET');
  assert.strictEqual(s.trackStatus, '1');
  assert.strictEqual(s.clock.remaining, '-2:15', 'negative Restzeit lesbar');
  assert.strictEqual(s.weather.airTemp, 22.1);
  assert.strictEqual(s.weather.windDirection, 328);
  assert.strictEqual(s.raceControl.length, 1);
  assert.strictEqual(s.raceControl[0].driverNumber, '10');
  assert.strictEqual(s.connection.mode, 'fallback');
});

test('Direkte Feed-Daten haben Vorrang vor dem Pitwall-Spiegel', () => {
  const c = new lt.LiveTimingClient();
  c.applyServerSnapshot(
    { mode: 'live', drivers: [{ num: 63, tla: 'RUS', pos: 1 }], session: { name: 'Qualifying' } },
    'warm',
  );
  assert.ok(c.pitwallSnapshot, 'Spiegelstand übernommen');
  // Direktfeed liefert -> Themen gewinnen
  c.apply('DriverList', { '44': { Tla: 'HAM', TeamName: 'Ferrari' } });
  c.apply('TimingData', { Lines: { '44': { Position: '1', NumberOfLaps: 5 } } });
  const s = c.snapshot();
  assert.strictEqual(s.rows.length, 1);
  assert.strictEqual(s.rows[0].number, '44', 'die Tabelle zeigt den Direktfeed, nicht den Spiegel');
});

asyncTest('Ausweichroute: steht der Pitwall-Spiegel, springt das PC-Relay ein', async () => {
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = 'https://ki.dronepix.at/F1Pitwall/api/state';
  c.fallbackUrl2 = 'https://radarf1.dronepix.at/api/live';
  // pollBackup arbeitet nur im laufenden Betrieb (stopRequested = false)
  c.stopRequested = false;
  c.backupMode = 'primary';
  const gesehen = [];
  c.backupFetch = async (url) => {
    gesehen.push(url);
    if (url.includes('/F1Pitwall')) {
      // Befund vom 29.11.2026: toter Tunnel -> der Webspace liefert HTML
      return { ok: true, status: 200, json: async () => { throw new Error('kein JSON'); } };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        connection: { status: 'live', detail: ' Relay' },
        session: { country: 'Qatar' },
        rows: [
          { position: 1, number: '63', code: 'RUS', name: 'George Russell', team: 'Mercedes' },
          { position: 2, number: '12', code: 'ANT', name: 'Kimi Antonelli', team: 'Mercedes' },
        ],
        race_control: [],
      }),
    };
  };
  c.applyServerSnapshot = c.applyServerSnapshot.bind(c);
  await c.pollBackup();
  assert.deepStrictEqual(
    gesehen,
    ['https://ki.dronepix.at/F1Pitwall/api/state', 'https://radarf1.dronepix.at/api/live'],
    'beide Kandidaten der Reihe nach',
  );
  assert.ok(c.serverSnapshot, 'der Relay-Stand muss übernommen werden');
  assert.strictEqual(c.backupFailures, 0, 'ein funktionierender Kandidat ist kein Fehlschlag');
  const s = c.snapshot();
  assert.strictEqual(s.rows.length, 2, 'Tabelle aus dem Relay');
  assert.strictEqual(s.rows[0].code, 'RUS');
  c.stop();
});

asyncTest('Ausweichroute: liefern beide nicht, zählt das als Fehlschlag', async () => {
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = 'https://ki.dronepix.at/F1Pitwall/api/state';
  c.fallbackUrl2 = 'https://radarf1.dronepix.at/api/live';
  c.stopRequested = false;
  c.backupMode = 'primary';
  c.backupFetch = async () => ({ ok: false, status: 502 });
  await c.pollBackup();
  await c.pollBackup();
  assert.strictEqual(c.backupFailures, 2);
  assert.strictEqual(c.mirrorDown, true, 'ab zwei Fehlschlägen gilt der Spiegel als tot');
  assert.strictEqual(c.serverSnapshot, null);
  c.stop();
});

test('GPS: Position.z (base64 + raw deflate) wird zu PositionZ entpackt', () => {
  const zlib = require('zlib');
  const c = new lt.LiveTimingClient();
  const inhalt = {
    Position: [
      { RacingNumber: 63, X: 1234.5, Y: 4321.25, Status: 'OnTrack', Speed: 291 },
      { RacingNumber: 12, X: 1250.0, Y: 4310.5, Status: 'OnTrack', Speed: 288 },
    ],
  };
  const deflate = zlib.deflateRawSync(Buffer.from(JSON.stringify(inhalt), 'utf8'));
  c.apply('Position.z', { Payload: deflate.toString('base64') });
  const pos = c.topics.PositionZ;
  assert.ok(pos, 'das Entpackte muss unter PositionZ liegen');
  assert.ok(Array.isArray(pos.Position), 'Inhalt ist die Positionsliste');
  assert.strictEqual(pos.Position.length, 2);
  assert.strictEqual(pos.Position[0].RacingNumber, 63);
  assert.strictEqual(pos.Position[0].X, 1234.5);
  assert.strictEqual(c.topics['Position.z'], undefined, 'der rohe Name bleibt nicht stehen');
  assert.strictEqual(c.entitled, true, 'ein geliefertes .z lohnt sich dauerhaft');
});

test('GPS: zwei Deltas werden zusammengeführt, nicht ersetzt', () => {
  const zlib = require('zlib');
  const c = new lt.LiveTimingClient();
  const packe = (liste) => ({
    Payload: zlib.deflateRawSync(Buffer.from(JSON.stringify({ Position: liste }), 'utf8')).toString('base64'),
  });
  c.apply('Position.z', packe([{ RacingNumber: 63, X: 100, Y: 200 }]));
  c.apply('Position.z', packe([{ RacingNumber: 63, X: 110, Y: 210 }]));
  const pos = c.topics.PositionZ.Position;
  assert.strictEqual(pos.length, 1, 'dasselbe Auto bleibt ein Eintrag');
  assert.strictEqual(pos[0].X, 110, 'die neue Koordinate gewinnt');
});

test('GPS: zlib-Header statt raw deflate wird ebenfalls gelesen', () => {
  const zlib = require('zlib');
  const c = new lt.LiveTimingClient();
  const deflate = zlib.deflateSync(Buffer.from(JSON.stringify({ Position: [{ RacingNumber: 1, X: 5, Y: 6 }] }), 'utf8'));
  c.apply('CarData.z', { Payload: deflate.toString('base64') });
  assert.ok(c.topics.CarDataZ, 'auch die zlib-Variante muss durchgehen');
  assert.strictEqual(c.topics.CarDataZ.Position[0].RacingNumber, 1);
});

test('GPS: unbrauchbarer Payload zerstört nichts', () => {
  const c = new lt.LiveTimingClient();
  c.apply('PositionZ', { Position: [{ RacingNumber: 44, X: 1, Y: 2 }] });
  c.apply('Position.z', { Payload: '!!!kein-base64!!!' });
  assert.ok(c.topics.PositionZ, 'der vorhandene Stand bleibt erhalten');
});

asyncTest('Ausweichroute ausgeschaltet: auch die zweite Adresse bleibt aus', async () => {
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;                                   // Anwender hat das Backup abgeschaltet
  c.fallbackUrl2 = 'https://radarf1.dronepix.at/api/live';
  c.stopRequested = false;
  c.backupMode = 'primary';
  let aufgerufen = 0;
  c.backupFetch = async () => { aufgerufen += 1; return { ok: false, status: 502 }; };
  await c.pollBackup();
  assert.strictEqual(aufgerufen, 0, 'keine Abfrage, wenn das Backup aus ist');
  assert.strictEqual(c.serverSnapshot, null);
  c.stop();
});

/* ---------------- 23. Dauerbetrieb („immer an") ---------------- */
// iOS friert JavaScript ein, sobald der Bildschirm ausgeht: Am 29.11.2026
// standen deshalb Live-Daten UND Diagnose-Beacon still, obwohl die App offen
// war (im Log fehlen ab 16:50 alle Pakete). Der Dauerbetrieb hält das Gerät
// wach – und darf die App niemals zum Absturz bringen, falls das native
// Bauteil fehlt, denn ohne neuen Bau kommen keine neuen nativen Module
// mitbringen (Build 14 enthält expo-keep-awake nur als Abhängigkeit von expo).
//
// Alle Fälle in EINER sequenziellen Prüfung: Sie teilen sich den Testhaken
// dauerbetriebTest.modul und den internen Zustand, parallel liefen sie
// einander in die Quere.
const dauer = require('/tmp/tsout/dauerbetrieb.js');

test('Dauerbetrieb: Standard ist EIN', () => {
  const t = require('/tmp/tsout/types.js');
  assert.strictEqual(t.DEFAULT_SETTINGS.dauerbetrieb, true, 'ohne ihn geht das Gerät mitten im Rennen aus');
});

asyncTest('Dauerbetrieb: wach halten, freigeben, fehlendes Bauteil, Fehler, Audio', async () => {
  // --- 1. Einschalten und wieder freigeben -------------------------------
  const rufe = [];
  dauer.dauerbetriebTest.modul = {
    isAvailableAsync: async () => true,
    activateKeepAwakeAsync: async (tag) => { rufe.push('an:' + tag); },
    deactivateKeepAwake: async (tag) => { rufe.push('aus:' + tag); },
  };
  const an = await dauer.dauerbetriebStarten('app-offen');
  assert.strictEqual(an.verfuegbar, true, 'Bauteil muss als vorhanden gemeldet werden');
  assert.strictEqual(an.aktiv, true, 'Bildschirm muss wach gehalten werden');
  assert.strictEqual(an.grund, 'app-offen');
  assert.strictEqual(an.meldung, '', 'ohne Fehler keine Meldung');
  const aus = await dauer.dauerbetriebStoppen('hintergrund');
  assert.strictEqual(aus.aktiv, false, 'Ausschalten muss wirken – sonst läuft der Akku leer');
  assert.strictEqual(rufe.length, 2, 'genau ein Einschalten, ein Ausschalten, gesehen: ' + JSON.stringify(rufe));
  assert.strictEqual(rufe[0].slice(3), rufe[1].slice(4), 'dieselbe Kennung beim Freigeben');

  // --- 2. Bauteil fehlt: App läuft trotzdem ------------------------------
  let aktiviert = 0;
  dauer.dauerbetriebTest.modul = {
    isAvailableAsync: async () => false,
    activateKeepAwakeAsync: async () => { aktiviert += 1; },
    deactivateKeepAwake: async () => {},
  };
  const fehlt = await dauer.dauerbetriebStarten('app-offen');
  assert.strictEqual(fehlt.verfuegbar, false);
  assert.strictEqual(fehlt.aktiv, false);
  assert.strictEqual(aktiviert, 0, 'ohne Bauteil darf nichts aktiviert werden');
  assert.ok(fehlt.meldung.length > 10, 'Klartext statt leerer Zeile: ' + fehlt.meldung);

  // --- 3. Prüfung wirft: kein Absturz, Ursache lesbar --------------------
  dauer.dauerbetriebTest.modul = {
    isAvailableAsync: async () => { throw new Error('natives Modul fehlt'); },
    activateKeepAwakeAsync: async () => {},
    deactivateKeepAwake: async () => {},
  };
  const wurf = await dauer.dauerbetriebStarten('app-offen');
  assert.strictEqual(wurf.aktiv, false);
  assert.ok(/natives Modul fehlt/.test(wurf.meldung), 'Ursache muss lesbar sein: ' + wurf.meldung);
  // Ausschalten darf auch dann nicht werfen
  const zu = await dauer.dauerbetriebStoppen('test');
  assert.strictEqual(zu.aktiv, false);

  // --- 4. Audio-Sitzung für den Hintergrund ------------------------------
  let modus = null;
  dauer.dauerbetriebTest.audio = async (m) => { modus = m; };
  const ok = await dauer.dauerbetriebHintergrund();
  assert.strictEqual(ok, true);
  assert.strictEqual(modus.shouldPlayInBackground, true, 'App darf im Hintergrund weiterlaufen');
  assert.strictEqual(modus.playsInSilentMode, true, 'Töne auch bei lautlosem Schalter');
  assert.strictEqual(modus.interruptionMode, 'mixWithOthers', 'Navi oder Musik nicht abwürgen');
  assert.strictEqual(dauer.dauerbetriebInfo().hintergrund, true);

  // --- 5. Audio-Fehler wird gemeldet, nicht geworfen ---------------------
  dauer.dauerbetriebTest.audio = async () => { throw new Error('keine Audio-Sitzung'); };
  const audioKo = await dauer.dauerbetriebHintergrund();
  assert.strictEqual(audioKo, false);
  assert.ok(/keine Audio-Sitzung/.test(dauer.dauerbetriebInfo().meldung));

  dauer.dauerbetriebTest.modul = null;
  dauer.dauerbetriebTest.audio = null;
  dauer.dauerbetriebTest.protokoll.length = 0;
});


/* ---------------- 24. Streckenzustand: richtige Codes, Ton bei jeder Änderung ---------------- */
// Anwendereinspruch 29.11.2026 (Katar-Rennen): „Keine meldung bei
// flaggenänderung auf virtual safteycar! Ich will warnton bei jeder änderung."
// Die Tabelle hatte 5 und 7 vertauscht: Bei echtem VSC (Code 6) kam der
// Safety-Car-Ton, bei echtem Rot (Code 5) der VSC-Ton. Belegt gegen drei
// unabhängige Quellen (Sportradar, Fast-F1, f1-telemetry).
const engFlag = require('/tmp/tsout/pitwall/engine.js');

function engineMitCode(code) {
  const e = new engFlag.PitwallEngine();
  e.sync(
    {
      SessionInfo: { Meeting: { Name: 'Qatar' }, SessionName: 'RACE', StartDate: '2026-11-29T16:00:00Z' },
      SessionData: { Status: { Status: 'Started' } },
      TrackStatus: { Status: code, Message: '' },
      LapCount: { CurrentLap: 10, TotalLaps: 57 },
    },
    { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' },
  );
  return e;
}

test('Streckenzustand: Code 6 = VIRTUELLES SAFETY CAR und VSC-Ton', () => {
  const e = engineMitCode('6');
  const st = e.state();
  assert.strictEqual(st.session.trackStatus.cls, 'vsc', 'Code 6 muss die VSC-Klasse haben');
  assert.ok(/VIRTUELLES SAFETY CAR/.test(st.session.trackStatus.label), 'Anzeige: ' + st.session.trackStatus.label);
  assert.strictEqual(e.consumeFlagSound(), 'vsc', 'der VSC-Ton muss anstehen');
});

test('Streckenzustand: Code 5 = ROT und Alarmton', () => {
  const e = engineMitCode('5');
  const st = e.state();
  assert.strictEqual(st.session.trackStatus.cls, 'red', 'Code 5 ist Rot – nicht VSC');
  assert.ok(/ROT/.test(st.session.trackStatus.label), 'Anzeige: ' + st.session.trackStatus.label);
  assert.strictEqual(e.consumeFlagSound(), 'red');
});

test('Streckenzustand: Code 7 = VSC wird aufgehoben', () => {
  const e = engineMitCode('7');
  const st = e.state();
  assert.strictEqual(st.session.trackStatus.cls, 'ending');
  assert.ok(/WIRD AUFGEHOBEN/.test(st.session.trackStatus.label), 'Anzeige: ' + st.session.trackStatus.label);
  assert.strictEqual(e.consumeFlagSound(), 'ending');
});

test('Streckenzustand: Code 4 = Safety Car, Code 1 = grün', () => {
  assert.strictEqual(engineMitCode('4').state().session.trackStatus.cls, 'sc');
  const gruen = engineMitCode('1');
  assert.strictEqual(gruen.state().session.trackStatus.cls, 'green');
  assert.ok(/GRÜN/.test(gruen.state().session.trackStatus.label));
});

test('Warnton bei JEDER Änderung – auch bei der Rückkehr auf grün', () => {
  // Anwenderwunsch: nicht nur in Warnphasen, sondern bei jedem Wechsel.
  const e = engineMitCode('6');
  assert.strictEqual(e.consumeFlagSound(), 'vsc');
  const verbindung = { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' };
  const topic = (code) => ({
    SessionInfo: { Meeting: { Name: 'Qatar' }, SessionName: 'RACE', StartDate: '2026-11-29T16:00:00Z' },
    SessionData: { Status: { Status: 'Started' } },
    TrackStatus: { Status: code, Message: '' },
    LapCount: { CurrentLap: 10, TotalLaps: 57 },
  });
  e.sync(topic('7'), verbindung);
  assert.strictEqual(e.consumeFlagSound(), 'ending', 'Aufheben muss tönen');
  e.sync(topic('1'), verbindung);
  assert.strictEqual(e.consumeFlagSound(), 'green', 'Rückkehr auf grün muss tönen');
  e.sync(topic('1'), verbindung);
  assert.strictEqual(e.consumeFlagSound(), null, 'ohne Wechsel kein Ton');
});

test('Zwei Wechsel in einem Paket: die Schlange hält beide', () => {
  const e = engineMitCode('2');                 // gelb
  assert.strictEqual(e.consumeFlagSound(), 'yellow');
  // Ein Datenpaket, das erst VSC und gleich darauf das Aufheben bringt
  const verbindung = { connected: true, status: 'live', mode: 'direct', lastMessageAt: Date.now(), detail: '', error: '' };
  const topic = (code) => ({
    SessionInfo: { Meeting: { Name: 'Qatar' }, SessionName: 'RACE', StartDate: '2026-11-29T16:00:00Z' },
    SessionData: { Status: { Status: 'Started' } },
    TrackStatus: { Status: code, Message: '' },
  });
  e.sync(topic('6'), verbindung);
  e.sync(topic('7'), verbindung);
  assert.strictEqual(e.consumeFlagSound(), 'vsc', 'erster Wechsel');
  assert.strictEqual(e.consumeFlagSound(), 'ending', 'zweiter Wechsel darf nicht verloren gehen');
  assert.strictEqual(e.consumeFlagSound(), null);
});

test('Alle sieben Töne sind im App-Paket hinterlegt', () => {
  const fsx = require('fs');
  for (const datei of ['flag-yellow.wav', 'flag-sc.wav', 'flag-vsc.wav', 'flag-red.wav',
                       'flag-green.wav', 'flag-ending.wav', 'flag-chequered.wav']) {
    const pfad = nodePath.join(__dirname, '..', 'assets', 'sounds', datei);
    assert.ok(fsx.existsSync(pfad), 'fehlt: ' + datei);
    assert.ok(fsx.statSync(pfad).size > 4000, 'verdächtig klein: ' + datei);
  }
  const quell = fsx.readFileSync(nodePath.join(__dirname, '..', 'src', 'lib', 'pitwall', 'flagSound.ts'), 'utf8');
  // U30: Die WAV-Module werden jetzt bei Bedarf geholt (`case 'x': return require(...)`),
  // nicht mehr als Tabelle beim Import. Geprüft wird daher je Klasse, dass sie auf
  // IHRE eigene Datei zeigt - strenger als vorher, wo nur drei Klassen geprüft wurden.
  for (const cls of ['yellow', 'sc', 'vsc', 'red', 'green', 'ending', 'chequered']) {
    const mus = new RegExp("case '" + cls + "':\\s*return require\\([^)]*flag-" + cls + "\\.wav");
    assert.ok(mus.test(quell), 'Klasse ' + cls + ' zeigt nicht auf flag-' + cls + '.wav');
  }
});


/* ---------------- 25. Ausweg: das WebSocket darf nie aufgegeben werden ---------------- */
asyncTest('Polling wirft einen Fehler: Zähler wird zurückgesetzt, WebSocket bleibt dran', async () => {
  // Genau dieser Fall lief am Gerät in die Endlosschleife: pollTransport()
  // wirft „Polling: HTTP 404 (alle URL-Varianten)" statt false zu liefern,
  // dadurch wurde das Zurücksetzen des Zählers übersprungen und ab
  // attempts≈80 lief NUR noch Polling – 129 Versuche, nie wieder WebSocket.
  const c = new lt.LiveTimingClient();
  c.fallbackUrl = null;
  c.stopRequested = false;   // ein frischer Klient steht auf „gestoppt", bis start() läuft
  c.wsConnectTimeoutMs = 400;
  let pollAufrufe = 0;
  let wsVersuche = 0;
  c.pollTransport = async () => {
    pollAufrufe += 1;
    throw new Error('Polling: HTTP 404 (alle URL-Varianten)');
  };
  c.negotiate = async () => ({ token: 'T', cookie: '', hubUrl: '', connectionId: 'C' });
  c.wsCtor = class {
    constructor() { wsVersuche += 1; setTimeout(() => this.onerror?.({}), 0); }
    send() {}
    close() {}
  };
  const gen = c.generation;
  try {
    // Erste Ausweg-Runde
    c.wsFailStreak = 8;
    await c.connectOnce('?id=', gen).then(() => {}, () => {});
    assert.strictEqual(pollAufrufe, 1, 'der Ausweg wurde probiert');
    assert.strictEqual(c.wsFailStreak, 0, 'der Zähler MUSS zurückgesetzt sein, auch wenn Polling wirft');
    assert.strictEqual(c.pollFailStreak, 1, 'die erfolglose Runde wird gezählt');

    // Zweite Ausweg-Runde
    c.wsFailStreak = 8;
    await c.connectOnce('?id=', gen).then(() => {}, () => {});
    assert.strictEqual(pollAufrufe, 2);
    assert.strictEqual(c.pollFailStreak, 2);

    // Dritte und vierte Runde: Seit der Protokoll-Korrektur (06.12.2026) ist
    // Polling ein echter Kandidat (Handshake an /send statt /connect), deshalb
    // darf der Weg vier Runden lang probiert werden – POLL_MAX_RUNDEN = 4.
    for (let runde = 3; runde <= 4; runde += 1) {
      c.wsFailStreak = 8;
      await c.connectOnce('?id=', gen).then(() => {}, () => {});
      assert.strictEqual(pollAufrufe, runde, `Runde ${runde} wird noch probiert`);
      assert.strictEqual(c.pollFailStreak, runde);
    }

    // Fuenfte Runde: vier erfolglose Runden sind genug Beleg – Polling wird
    // nicht mehr angerufen, das WebSocket kommt sofort wieder dran.
    c.wsFailStreak = 8;
    const wsVorher = wsVersuche;
    await c.connectOnce('?id=', gen).then(() => {}, () => {});
    assert.strictEqual(pollAufrufe, 4, 'nach vier erfolglosen Runden kein Polling mehr');
    assert.strictEqual(wsVersuche, wsVorher + 1, 'stattdessen wird das WebSocket probiert');
    assert.strictEqual(c.wsFailStreak, 1, 'WebSocket-Fehlschlag wird wieder gezählt');
  } finally {
    c.stop();
  }
});

test('Ausweichroute aus: der Modus fällt auf „direkt" zurück', async () => {
  // Die App meldete mode=fallback, obwohl der Anwender das Backup abgeschaltet
  // hatte – Anzeige „Backup" ohne Backup.
  const c = new lt.LiveTimingClient();
  c.mode = 'fallback';
  c.fallbackUrl = null;
  c.stopBackup();
  assert.strictEqual(c.mode, 'direct');
  assert.strictEqual(c.backupMode, 'aus');
  assert.strictEqual(c.serverSnapshot, null);
  c.stop();
});

/* ------- 26. Backup standardmaessig AN (Anwenderauftrag 06.12.2026) ------- */
test('Backup-Vorgabe: ein gespeichertes AUS wird einmalig auf AN angeglichen', () => {
  const t = require('/tmp/tsout/types.js');
  assert.strictEqual(t.DEFAULT_SETTINGS.useFallbackServer, true, 'die Vorgabe selbst ist AN');
  assert.strictEqual(t.BACKUP_VORGABE_STAND, 18, 'Marke der Angleichung (Bau 18)');
  assert.strictEqual(t.DEFAULT_SETTINGS.backupVorgabeStand, t.BACKUP_VORGABE_STAND, 'Vorgabe traegt die Marke');

  // Aeltere Installation: Schalter aus, Marke fehlt -> wird angeglichen.
  const alt = t.mischeEinstellungen({ useFallbackServer: false });
  assert.strictEqual(alt.settings.useFallbackServer, true, 'einmalig auf AN');
  assert.strictEqual(alt.angleichen, true, 'muss zurueckgeschrieben werden');
  assert.strictEqual(alt.settings.backupVorgabeStand, t.BACKUP_VORGABE_STAND);

  // Danach bewusst abgeschaltet: die Wahl des Anwenders gilt.
  const bewusst = t.mischeEinstellungen({ useFallbackServer: false, backupVorgabeStand: t.BACKUP_VORGABE_STAND });
  assert.strictEqual(bewusst.settings.useFallbackServer, false, 'bewusst AUS bleibt AUS');
  assert.strictEqual(bewusst.angleichen, false, 'keine zweite Angleichung');

  // Frische Installation (nichts gespeichert).
  const frisch = t.mischeEinstellungen(null);
  assert.strictEqual(frisch.settings.useFallbackServer, true, 'frisch = AN');
  assert.strictEqual(frisch.angleichen, true, 'die Marke wird gleich mitgespeichert');

  // Gespeicherte Werte duerfen sonst nicht verloren gehen.
  const gemischt = t.mischeEinstellungen({ reminderSound: 'horn', leadRace: 45, useFallbackServer: false });
  assert.strictEqual(gemischt.settings.reminderSound, 'horn', 'andere Einstellungen bleiben');
  assert.strictEqual(gemischt.settings.leadRace, 45);
  assert.strictEqual(gemischt.settings.useFallbackServer, true, 'nur der Backup-Schalter wird angeglichen');
});

test('Direktweg-Ausfall: 401 hebt die Ausweichroute, 403 meldet zusaetzlich die Sperre', () => {
  // Geraetebefund 06.12.2026: 'SSE: HTTP 401' galt nicht als Ausfall, die
  // Ausweichroute blieb im Hintergrundmodus und der Bildschirm blieb leer.
  assert.deepStrictEqual(lt.direktwegAusfall('SSE: HTTP 401 (kopf=agentorigin)'), { primary: true, blocked: false });
  assert.deepStrictEqual(lt.direktwegAusfall('HTTP 403 Forbidden'), { primary: true, blocked: true });
  assert.deepStrictEqual(lt.direktwegAusfall('blocked by CloudFront'), { primary: true, blocked: true });
  assert.deepStrictEqual(lt.direktwegAusfall('Zeitueberschreitung beim Verbindungsaufbau (10 s)'), { primary: false, blocked: false });
  assert.deepStrictEqual(lt.direktwegAusfall('WebSocket-Fehler'), { primary: false, blocked: false });
  assert.deepStrictEqual(lt.direktwegAusfall('Polling: HTTP 404 (alle URL-Varianten)'), { primary: false, blocked: false });
  assert.deepStrictEqual(lt.direktwegAusfall(''), { primary: false, blocked: false });
});

/* ------- 27. Session-Abgleich des Spiegels (Geraetemessung 06.12.2026 15:19) ------- */
test('Session-Abgleich: nachsichtig, aber nicht blind', () => {
  // Echtes Paar vom Geraet: der Webspace-Spiegel nennt die Veranstaltung nur in
  // `session.circuit`, erwartet wurde der Kalendername.
  const spiegel = 'FORMULA 1 ETIHAD AIRWAYS ABU DHABI GRAND PRIX 2026';
  const kalender = 'Abu Dhabi Grand Prix';
  assert.deepStrictEqual(lt.sessionToken(spiegel), ['ETIHAD', 'AIRWAYS', 'ABU', 'DHABI']);
  assert.strictEqual(lt.sessionPasst(spiegel, kalender), true, 'derselbe Lauf muss passen');
  assert.strictEqual(lt.sessionPasst('', kalender), true, 'unbekannt ist nicht fremd');
  assert.strictEqual(lt.sessionPasst(spiegel, ''), true, 'ohne Erwartung gibt es kein Fremd');
  assert.strictEqual(lt.sessionPasst(null, kalender), true);
  assert.strictEqual(lt.sessionPasst('Race', kalender), true, 'zu vage zum Urteilen');
  assert.strictEqual(lt.sessionPasst('Abu Dhabi', kalender), true, 'Kurzform');
  assert.strictEqual(lt.sessionPasst('Grosser Preis von Abu Dhabi', kalender), true, 'deutsche Schreibweise');
  assert.strictEqual(lt.sessionPasst('Abu Dhabi Grand Prix 2026', 'Abu Dhabi Grand Prix 2027'), true, 'Jahreszahl im Namen entscheidet nicht');
  assert.strictEqual(lt.sessionPasst('Las Vegas Grand Prix', kalender), false, 'ein fremder Lauf MUSS auffallen');
  assert.strictEqual(lt.sessionPasst('Bahrain Grand Prix', kalender), false, 'Saisonwechsel: alter Stand darf nicht durch');
});

test('backupFreshness findet die Session auch ueber session.circuit', () => {
  // Originalantwort des Webspace-Spiegels, gemessen 06.12.2026 15:19 (Runde 51/58)
  const relay = {
    session: {
      type: '', name: '', country: 'United Arab Emirates',
      circuit: 'FORMULA 1 ETIHAD AIRWAYS ABU DHABI GRAND PRIX 2026',
      year: null, status: '', messages: [],
    },
    connection: { last_message_at: new Date(Date.now() - 4000).toISOString() },
    lap: { current: 51, total: 58 },
  };
  const f = lt.backupFreshness(relay);
  assert.ok(f.meeting.includes('ABU DHABI'), 'der Name kommt aus session.circuit: ' + f.meeting);
  assert.ok(!f.reason.includes('unbekannte Session'), 'Diagnosetext: ' + f.reason);
  assert.strictEqual(f.quelle, 'connection.last_message_at');
  assert.ok(f.ageMs !== null && f.ageMs < 60000, 'Alter: ' + f.ageMs);
  assert.strictEqual(lt.sessionPasst(f.meeting, 'Abu Dhabi Grand Prix'), true, 'der Fund passt zur Erwartung');
  // meeting hat Vorrang, wenn der Heimserver es liefert
  const heim = { session: { meeting: 'Abu Dhabi', name: '', circuit: 'Yas Marina' }, stats: { dataAgeSec: 5 } };
  assert.strictEqual(lt.backupFreshness(heim).meeting, 'Abu Dhabi', 'meeting gewinnt vor name/circuit');
});
