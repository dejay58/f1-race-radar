/**
 * Rennkalender – holt die Termine direkt von der öffentlichen API
 * (api.jolpi.ca, Ergast-Nachfolger). Kein eigener Server nötig.
 *
 * Die Antwort wird im Gerätespeicher abgelegt, damit die Übersicht auch ohne
 * Netz sofort erscheint und der nächste Start nicht verloren geht.
 */

import {
  broadcasterFor,
  countryDe,
  raceNameGerman,
  SESSION_KIND,
  SESSION_LABEL,
} from './broadcasters';
import { parseErgastDateTime, utcDateKey } from './time';
import type { ErgastRace, RaceWeekend, Session, SessionType } from './types';

/**
 * Reihenfolge = Priorität:
 *  1. öffentliche API direkt vom iPhone (kein Server dazwischen)
 *  2. dieselben Daten über den Webspace gespiegelt (falls die API die App abweist)
 *  3. alte Ergast-Adresse als letzte Reserve
 *
 * Wichtig: Die API blockt Anfragen ohne ordentlichen User-Agent mit HTTP 403.
 * Deshalb wird er ausdrücklich gesetzt.
 */
const CALENDAR_URLS = [
  'https://api.jolpi.ca/ergast/f1/{season}.json',
  'https://radarf1.dronepix.at/kalender.php?season={season}',
  'https://ergast.com/api/f1/{season}.json',
];

const APP_USER_AGENT = 'F1 Race Radar/1.0 (iOS; CFNetwork; Darwin)';

/** Reihenfolge der Session-Felder im Kalender-Objekt (Fixwerte der API) */
const SESSION_FIELDS: Array<[string, SessionType]> = [
  ['FirstPractice', 'practice_1'],
  ['SecondPractice', 'practice_2'],
  ['ThirdPractice', 'practice_3'],
  ['SprintQualifying', 'sprint_qualifying'],
  ['Qualifying', 'qualifying'],
  ['Sprint', 'sprint'],
  ['Race', 'race'],
];

export interface CalendarPayload {
  seasons: number[];
  weekends: RaceWeekend[];
  fetchedAtUtc: number;
  source: string;
  errors: string[];
}

export function stableId(season: number, round: number, sessionType: SessionType): string {
  return `${season}-${round}-${sessionType}`;
}

function raceToWeekend(race: ErgastRace, source: string): RaceWeekend | null {
  const season = Number(race.season);
  const round = Number(race.round);
  if (!Number.isFinite(season) || !Number.isFinite(round)) return null;

  const raceStart = parseErgastDateTime(race.date, race.time);
  if (raceStart == null) return null;

  const country = race.Circuit?.Location?.country ?? '';
  const locality = race.Circuit?.Location?.locality ?? '';
  const circuit = race.Circuit?.circuitName ?? '';
  const lat = Number.parseFloat(race.Circuit?.Location?.lat ?? '');
  const lon = Number.parseFloat(race.Circuit?.Location?.long ?? '');
  const raceNameDe = raceNameGerman(race.raceName, country, locality);
  const broadcaster = broadcasterFor(season, utcDateKey(raceStart));

  const sessions: Session[] = [];
  for (const [field, sessionType] of SESSION_FIELDS) {
    // Beim Rennen liegen Datum/Uhrzeit direkt am Objekt, nicht unter "Race".
    const block = field === 'Race' ? race : (race as Record<string, any>)[field];
    if (!block || typeof block !== 'object') continue;
    const start = parseErgastDateTime(block.date, block.time);
    if (start == null) continue;

    sessions.push({
      uid: stableId(season, round, sessionType),
      season,
      round,
      sessionType,
      kind: SESSION_KIND[sessionType],
      label: SESSION_LABEL[sessionType],
      startUtc: start,
      raceName: race.raceName ?? '',
      raceNameDe,
      country,
      countryDe: countryDe(country),
      locality,
      circuit,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      broadcaster,
      broadcasterConfirmed: false,
      reminderEnabled: true,
      notifyAtUtc: null,
      leadMinutes: null,
    });
  }

  if (sessions.length === 0) return null;
  sessions.sort((a, b) => a.startUtc - b.startUtc);

  return {
    uid: `${season}-${round}`,
    season,
    round,
    raceName: race.raceName ?? '',
    raceNameDe,
    country,
    countryDe: countryDe(country),
    locality,
    circuit,
    raceStartUtc: raceStart,
    broadcaster,
    broadcasterConfirmed: false,
    hasSprint: sessions.some((s) => s.kind === 'sprint' || s.kind === 'sprint_qualifying'),
    sessions,
  };
}

export async function fetchSeason(season: number, timeoutMs = 12000): Promise<{ races: ErgastRace[]; source: string }> {
  let lastError = '';
  for (const tpl of CALENDAR_URLS) {
    const url = tpl.replace('{season}', String(season));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': APP_USER_AGENT },
    });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: any = await res.json();
      const races: ErgastRace[] = json?.MRData?.RaceTable?.Races ?? [];
      if (Array.isArray(races) && races.length > 0) {
        return { races, source: `${new URL(url).hostname}:${season}` };
      }
      lastError = `${url}: keine Rennen`;
    } catch (e: any) {
      lastError = `${url}: ${e?.message ?? e}`;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError || `Kalender ${season} nicht abrufbar`);
}

/**
 * Lädt die aktuelle und die nächste Saison (die API liefert für eine Saison,
 * die noch nicht begonnen hat, einfach keine Daten – das ist kein Fehler).
 */
export async function loadCalendar(nowUtcMs: number = Date.now()): Promise<CalendarPayload> {
  const year = new Date(nowUtcMs + 60 * 24 * 3600 * 1000).getUTCFullYear(); // ~Nov/Dez: nächstes Jahr mitnehmen
  const seasons = Array.from(new Set([year - 1, year, year + 1])).filter((s) => s >= 2026);
  const weekends: RaceWeekend[] = [];
  const sources: string[] = [];
  const errors: string[] = [];

  for (const season of seasons) {
    try {
      const { races, source } = await fetchSeason(season);
      for (const race of races) {
        const weekend = raceToWeekend(race, source);
        if (weekend) weekends.push(weekend);
      }
      sources.push(source);
    } catch (e: any) {
      errors.push(`Saison ${season}: ${e?.message ?? e}`);
    }
  }

  weekends.sort((a, b) => a.raceStartUtc - b.raceStartUtc);

  return {
    seasons,
    weekends,
    fetchedAtUtc: nowUtcMs,
    source: sources.join(' + ') || 'cache',
    errors,
  };
}

/** Alle Sessions flach, aufsteigend nach Startzeit */
export function allSessions(payload: CalendarPayload): Session[] {
  const out: Session[] = [];
  for (const w of payload.weekends) out.push(...w.sessions);
  return out.sort((a, b) => a.startUtc - b.startUtc);
}

/** Die nächste Session ab jetzt – unabhängig von Trainings */
export function nextSession(payload: CalendarPayload, nowUtcMs: number = Date.now()): Session | null {
  for (const s of allSessions(payload)) {
    if (s.startUtc >= nowUtcMs) return s;
  }
  return null;
}

/** Das nächste Rennwochenende (Rennstart in der Zukunft oder heute) */
export function nextWeekend(payload: CalendarPayload, nowUtcMs: number = Date.now()): RaceWeekend | null {
  for (const w of payload.weekends) {
    const last = w.sessions[w.sessions.length - 1];
    if (last.startUtc >= nowUtcMs) return w;
  }
  return null;
}

/** Kommende Wochenenden (default 3), wie in der Web-Übersicht */
export function upcomingWeekends(payload: CalendarPayload, count = 3, nowUtcMs: number = Date.now()): RaceWeekend[] {
  const start = nextWeekend(payload, nowUtcMs);
  if (!start) return [];
  const idx = payload.weekends.indexOf(start);
  return payload.weekends.slice(idx, idx + count);
}
