/**
 * Demo-Daten für das Live-Panel (entspricht „?demo=1" der Web-Version).
 *
 * Zweck: Die Oberfläche lässt sich ohne laufende Session prüfen – inklusive
 * des heiklen Details, dass der Feed Positionen als TEXT und in beliebiger
 * Reihenfolge liefert. Wer hier 1, 2, 3 … 22 sieht, hat die numerische
 * Sortierung richtig gebaut.
 */

import { posKey, type LiveRow, type LiveSnapshot } from './liveTiming';

/** Startfeld 2026: Nummer, Kürzel, Vorname, Nachname, Team, Teamfarbe, Land */
export const DEMO_GRID: Array<[string, string, string, string, string, string, string]> = [
  ['12', 'ANT', 'Andrea Kimi', 'Antonelli', 'Mercedes', '27f4d2', 'ITA'],
  ['1', 'VER', 'Max', 'Verstappen', 'Red Bull Racing', '3671c6', 'NED'],
  ['4', 'NOR', 'Lando', 'Norris', 'McLaren', 'ff8000', 'GBR'],
  ['16', 'LEC', 'Charles', 'Leclerc', 'Ferrari', 'e8002d', 'MON'],
  ['63', 'RUS', 'George', 'Russell', 'Mercedes', '27f4d2', 'GBR'],
  ['44', 'HAM', 'Lewis', 'Hamilton', 'Ferrari', 'e8002d', 'GBR'],
  ['81', 'PIA', 'Oscar', 'Piastri', 'McLaren', 'ff8000', 'AUS'],
  ['6', 'HAD', 'Isack', 'Hadjar', 'Red Bull Racing', '3671c6', 'FRA'],
  ['30', 'LAW', 'Liam', 'Lawson', 'Racing Bulls', '6692ff', 'NZL'],
  ['10', 'GAS', 'Pierre', 'Gasly', 'Alpine', '0093cc', 'FRA'],
  ['14', 'ALO', 'Fernando', 'Alonso', 'Aston Martin', '229971', 'ESP'],
  ['18', 'STR', 'Lance', 'Stroll', 'Aston Martin', '229971', 'CAN'],
  ['23', 'ALB', 'Alexander', 'Albon', 'Williams', '64c4ff', 'THA'],
  ['55', 'SAI', 'Carlos', 'Sainz', 'Williams', '64c4ff', 'ESP'],
  ['31', 'OCO', 'Esteban', 'Ocon', 'Haas', 'b6babd', 'FRA'],
  ['87', 'BEA', 'Oliver', 'Bearman', 'Haas', 'b6babd', 'GBR'],
  ['5', 'BOR', 'Gabriel', 'Bortoleto', 'Audi', 'f5f5f5', 'BRA'],
  ['27', 'HUL', 'Nico', 'Huelkenberg', 'Audi', 'f5f5f5', 'GER'],
  ['22', 'TSU', 'Yuki', 'Tsunoda', 'Red Bull Racing', '3671c6', 'JPN'],
  ['7', 'DOO', 'Jack', 'Doohan', 'Alpine', '0093cc', 'AUS'],
  ['41', 'LIN', 'Arvid', 'Lindblad', 'Racing Bulls', '6692ff', 'GBR'],
  ['43', 'COL', 'Franco', 'Colapinto', 'Alpine', '0093cc', 'ARG'],
];

const COMPOUNDS = ['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE'];

function fmtLap(totalMs: number): string {
  const m = Math.floor(totalMs / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function buildDemoSnapshot(sessionLabel = 'Rennen'): LiveSnapshot {
  const baseLap = 91_200; // ~1:31.200
  const rows: LiveRow[] = DEMO_GRID.map(([number, code, first, last, team, colour, country], idx) => {
    const pos = idx + 1;
    const gapMs = idx === 0 ? 0 : idx * 940 + ((idx * 37) % 500);
    const intervalMs = idx === 0 ? 0 : 940 + ((idx * 53) % 700);
    const lastLap = baseLap + ((idx * 137) % 900);
    const bestLap = baseLap - 300 + ((idx * 91) % 600);
    const compound = COMPOUNDS[idx % COMPOUNDS.length];

    return {
      // Der echte Feed liefert Positionen als TEXT und ungeordnet – hier wird
      // das absichtlich nachgebildet ("11", "1", "22", …).
      position: ['11', '1', '22', '2', '10', '3', '21', '4', '13', '5', '20', '6', '12', '7', '19', '8', '18', '9', '17', '14', '16', '15'][idx],
      number,
      code,
      name: `${first} ${last}`,
      team,
      teamColour: colour,
      country,
      gapToLeader: pos === 1 ? null : fmtLap(gapMs).replace(/^0:/, ''),
      interval: pos === 1 ? {} : { Value: fmtLap(intervalMs).replace(/^0:/, ''), Catching: idx % 4 === 0 },
      laps: 34 - (idx % 3),
      lastLap: fmtLap(lastLap),
      bestLap: fmtLap(bestLap),
      sectors: [1, 2, 3].map((i) => ({
        index: i,
        value: fmtLap(Math.round(bestLap / 3) + (i * 130) % 400).replace(/^0:/, ''),
        previousValue: fmtLap(Math.round(bestLap / 3) + ((i + 1) * 130) % 400).replace(/^0:/, ''),
        personalBest: idx % 3 === 0 && i === 1,
        segments: {},
      })),
      speeds: {
        i1: 285 + ((idx * 3) % 18),
        i2: 301 + ((idx * 5) % 22),
        st: 322 + ((idx * 7) % 15),
      },
      inPit: idx === 13,
      pitOut: idx === 13,
      retired: idx === 21,
      stopped: false,
      knockedOut: false,
      bestLapValid: idx % 7 === 0 ? false : true,
      tyre: {
        compound,
        new: idx % 5 === 0,
        tyresAge: 3 + (idx % 9),
        startLaps: 20 + (idx % 6),
        totalLaps: 34,
        pitOut: true,
        lapFlags: 'PitOut',
      },
    };
  });

  // Sortierung exakt wie im Echtbetrieb: numerisch, Rest nach hinten.
  rows.sort((a, b) => {
    const ka = posKey(a.position);
    const kb = posKey(b.position);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    return ka[1].localeCompare(kb[1]);
  });

  const now = new Date().toISOString();
  return {
    connection: {
      connected: false,
      connecting: false,
      status: 'aus',
      detail: 'Demo-Daten',
      blocked: false,
      lastMessageAt: Date.now(),
      messages: 0,
      frames: 0,
      connects: 0,
      startedAt: null,
      topics: ['TimingData', 'DriverList', 'TimingAppData', 'TrackStatus'],
      mode: 'direct',
    },
    session: {
      type: 'Race',
      name: sessionLabel,
      country: 'Demo',
      circuit: 'Demo-Rennstrecke',
      status: 'Started',
      startDate: now,
      endDate: null,
    },
    lap: { current: 34, total: 58 },
    clock: { utc: now, remaining: '00:42:17', extrapolating: false },
    trackStatus: '1',
    weather: {
      airTemp: 21.4,
      trackTemp: 27.8,
      humidity: 38,
      pressure: 1013.2,
      windSpeed: 2.4,
      windDirection: 145,
      rainfall: false,
    },
    rows,
    raceControl: [
      { time: now, category: 'SafetyCar', flag: 'CLEAR', scope: 'Track', message: 'TRACK CLEAR', driverNumber: '', status: null },
      { time: now, category: 'Flag', flag: 'YELLOW', scope: 'Sector', message: 'TRACK HAS OIL', driverNumber: '', status: null },
      { time: now, category: 'Other', flag: null, scope: 'Track', message: 'DRS ENABLED', driverNumber: '', status: null },
      { time: now, category: 'SessionData', flag: null, scope: 'Track', message: 'Chequered flag at 22:00 local time', driverNumber: '', status: null },
    ],
    teamRadio: [
      { time: now, driverNumber: '16', recordingUrl: null },
      { time: now, driverNumber: '4', recordingUrl: null },
      { time: now, driverNumber: '63', recordingUrl: null },
    ],
  };
}
