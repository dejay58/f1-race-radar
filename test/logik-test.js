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

function test(name, fn) {
  try { fn(); ok(name); } catch (e) { fail.push([name, e.message]); console.log(`  ✘ ${name}: ${e.message}`); }
}

async function asyncTest(name, fn) {
  try { await fn(); ok(name); } catch (e) { fail.push([name, e.message]); console.log(`  ✘ ${name}: ${e.message}`); }
}

(async () => {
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
  const res = await fetch('https://radarf1.dronepix.at/epg.php');
  assert.strictEqual(res.status, 200, 'HTTP 200 erwartet');
  const feed = await tv.fetchTvFeed('https://radarf1.dronepix.at/epg.php');
  assert.ok(feed.listings.length > 0, `Fundstellen: ${feed.listings.length}`);
  assert.ok(feed.totalScanned > 300, `gescannte Programmpunkte: ${feed.totalScanned}`);
  assert.ok(feed.listings.every((l) => tv.isF1(`${l.title} ${l.subtitle}`)), 'keine Fremdsportart dabei');
  assert.ok(!feed.listings.some((l) => /motogp/i.test(l.title + l.subtitle)), 'MotoGP aussortiert');
  global.__feed = feed;
  console.log(`      (${feed.listings.length} Formel-1-Einträge aus ${feed.totalScanned} Programmpunkten, Stand ${feed.generatedAtUtc})`);
});

await asyncTest('Rollen: Live / Vorbericht / Analyse / Wiederholung werden unterschieden', async () => {
  const feed = global.__feed;
  const roles = feed.listings.map((l) => tv.classifyRole(`${l.title} ${l.subtitle}`));
  assert.ok(roles.includes('live'), 'mindestens eine Live-Übertragung gefunden');
  const replay = feed.listings.find((l) => /Das ganze Rennen|Wiederholung/i.test(l.subtitle));
  if (replay) assert.strictEqual(tv.classifyRole(`${replay.title} ${replay.subtitle}`), 'replay');
  const preshow = feed.listings.find((l) => /Vorbericht|Countdown/i.test(l.subtitle));
  if (preshow) assert.strictEqual(tv.classifyRole(`${preshow.title} ${preshow.subtitle}`), 'preshow');
  console.log(`      (live: ${roles.filter((r) => r === 'live').length}, Vorbericht: ${roles.filter((r) => r === 'preshow').length}, Analyse: ${roles.filter((r) => r === 'analyse').length}, Wiederholung: ${roles.filter((r) => r === 'replay').length})`);
});

await asyncTest('Katar: Qualifying und Rennen werden ServusTV zugeordnet – nicht der ORF-Wiederholung', async () => {
  const payload = await cal.loadCalendar();
  const feed = global.__feed;
  const qatar = payload.weekends.find((w) => w.season === 2026 && w.raceName.includes('Qatar'));
  assert.ok(qatar, 'Katar-Wochenende gefunden');

  const matches = tv.matchTvToCalendar(payload, feed);
  const race = qatar.sessions.find((s) => s.kind === 'race');
  const quali = qatar.sessions.find((s) => s.kind === 'qualifying');
  assert.ok(matches[race.uid], 'Rennen hat einen TV-Treffer');
  assert.strictEqual(matches[race.uid].broadcaster, 'ServusTV', `Live-Sender Rennen: ${matches[race.uid].broadcaster}`);
  assert.strictEqual(matches[race.uid].liveStartUtc, race.startUtc, 'Sendezeit = Rennstart');
  assert.ok(matches[quali.uid], 'Qualifying hat einen TV-Treffer');
  assert.strictEqual(matches[quali.uid].broadcaster, 'ServusTV', 'Live-Sender Qualifying');

  const confirmed = tv.applyTvToCalendar(payload, feed);
  assert.ok(confirmed >= 2, `bestätigte Sessions: ${confirmed}`);
  assert.strictEqual(race.broadcaster, 'ServusTV');
  assert.strictEqual(race.broadcasterConfirmed, true);
  assert.strictEqual(qatar.broadcaster, 'ServusTV', 'Wochenende übernimmt den Live-Sender des Rennens');
  console.log(`      (${confirmed} Sessions bestätigt · Vorbericht ab ${time.fmtTime(matches[race.uid].broadcastStartUtc)} Uhr)`);
});

await asyncTest('kalender.php liefert denselben Kalender wie die API direkt', async () => {
  const res = await fetch('https://radarf1.dronepix.at/kalender.php?season=2026');
  assert.strictEqual(res.status, 200);
  const json = await res.json();
  const races = json?.MRData?.RaceTable?.Races ?? [];
  assert.strictEqual(races.length, 23, `Rennen: ${races.length}`);
  const vegas = races.find((r) => r.raceName.includes('Las Vegas'));
  assert.strictEqual(vegas.time, '04:00:00Z');
});

console.log('\n==============================================');
console.log(`  ${pass} Prüfungen bestanden, ${fail.length} fehlgeschlagen`);
console.log('==============================================\n');
if (fail.length > 0) {
  for (const [name, msg] of fail) console.log(`FEHLER: ${name} -> ${msg}`);
  process.exit(1);
}
})();
