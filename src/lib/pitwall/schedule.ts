/**
 * Zeitplan + WM-Stand für die Pitwall-Kachel „Nächstes Event" – autark vom
 * iPhone aus dem freien Kalender-API (jolpica) bzw. dessen Webspace-Spiegel.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Session } from '../types';
import type { PSchedule, PStanding } from './types';

const UA = 'F1RaceRadar/1.0 (iPhone; iOS; de-AT)';
const CACHE_KEY = 'pitwallWmV1';
/** Harte Zeitgrenze pro Anfrage – sonst blockiert ein hängender Host die Kachel. */
const FETCH_TIMEOUT_MS = 12_000;

export function buildSchedule(sessions: Session[], nowMs: number): PSchedule {
  const upcoming = sessions
    .filter((s) => s.startUtc > nowMs - 2 * 3600 * 1000)
    .sort((a, b) => a.startUtc - b.startUtc);
  const next = upcoming[0] ?? null;
  const weekend = upcoming
    .filter((s) => !next || s.round === next.round)
    .slice(0, 8)
    .map((s) => ({
      kind: s.label,
      raceName: s.raceNameDe || s.raceName,
      circuit: s.circuit || s.locality,
      utc: new Date(s.startUtc).toISOString(),
    }));
  return {
    fetchedAt: new Date(nowMs).toISOString(),
    next: next
      ? {
          kind: next.label,
          raceName: next.raceNameDe || next.raceName,
          circuit: next.circuit || next.locality,
          utc: new Date(next.startUtc).toISOString(),
        }
      : null,
    weekend,
    wm: [],
    wmTeams: [],
    wmFetched: '',
    error: '',
  };
}

/**
 * Ergast-Antwort in Tabellenzeilen übersetzen.
 * Wichtig: Fahrer UND Konstrukteure liegen beide unter `StandingsLists`,
 * nur mit unterschiedlichem Zeilenschlüssel.
 */
export function parseStandings(json: any, listKey: string, rowKey: string): PStanding[] {
  const list = json?.MRData?.StandingsTable?.[listKey] ?? [];
  const out: PStanding[] = [];
  if (!Array.isArray(list)) return out;
  for (const entry of list) {
    const row = entry?.[rowKey];
    if (!Array.isArray(row)) continue;
    for (const r of row) {
      const code = r?.Driver?.code ? String(r.Driver.code) : '';
      out.push({
        position: r?.position ?? '',
        name: r?.Driver
          ? `${r.Driver.givenName?.[0] ?? ''}. ${r.Driver.familyName ?? ''}`.trim()
          : (r?.Constructor?.name ?? ''),
        ...(code ? { code } : {}),
        points: r?.points ?? '',
      });
    }
  }
  return out;
}

/** JSON mit Zeitgrenze holen; null bei Fehler, Timeout oder HTTP-Status != 2xx. */
export async function getJson(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Quellen je Saison – erst die API direkt, dann der Webspace-Spiegel.
 * Der Spiegel braucht den standings-Zweig in kalender.php.
 */
export const STANDINGS_SOURCES: Array<(season: string, path: string) => string> = [
  (s, path) => `https://api.jolpi.ca/ergast/f1/${s}/${path}.json`,
  (s, path) => `https://radarf1.dronepix.at/kalender.php?standings=${path}&season=${s}`,
];

/**
 * WM-Stand laden (mit 6-h-Cache im Gerätespeicher).
 *
 * Jahreswechsel automatisch: laufende Saison → „current" → Vorjahr.
 * Fahrer und Teams werden bewusst aus DERSELBEN Saison und Quelle geholt,
 * damit beide Spalten denselben Rundenstand zeigen.
 */
export async function loadStandings(
  season: number,
  force = false,
): Promise<{ wm: PStanding[]; wmTeams: PStanding[]; fetched: string }> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw && !force) {
      const cached = JSON.parse(raw);
      const filled = (cached?.wm?.length ?? 0) > 0 || (cached?.wmTeams?.length ?? 0) > 0;
      if (filled && cached?.season === season && Date.now() - (cached.t ?? 0) < 6 * 3600 * 1000) {
        return { wm: cached.wm ?? [], wmTeams: cached.wmTeams ?? [], fetched: cached.fetched ?? '' };
      }
    }
  } catch {
    /* Cache egal */
  }

  const seasons = Array.from(new Set([String(season), 'current', String(season - 1)]));
  let wm: PStanding[] = [];
  let wmTeams: PStanding[] = [];

  search: for (const s of seasons) {
    for (const url of STANDINGS_SOURCES) {
      // Fahrer UND Teams gleichzeitig holen (früher nacheinander = doppelte
      // Wartezeit), aber aus derselben Quelle – beide Spalten sollen denselben
      // Rundenstand zeigen.
      const [driverJson, teamJson] = await Promise.all([
        getJson(url(s, 'driverStandings')),
        getJson(url(s, 'constructorStandings')),
      ]);
      const drivers = parseStandings(driverJson, 'StandingsLists', 'DriverStandings');
      if (!drivers.length) continue;
      wm = drivers;
      wmTeams = parseStandings(teamJson, 'StandingsLists', 'ConstructorStandings');
      break search;
    }
  }

  // Sonderfall: Fahrer standen da, die Team-Tabelle nicht – dann nur die Teams
  // aus den übrigen Quellen nachholen (die Fahrer bleiben aus der ersten Quelle).
  if (wm.length && !wmTeams.length) {
    for (const s of seasons) {
      for (const url of STANDINGS_SOURCES) {
        const teams = parseStandings(
          await getJson(url(s, 'constructorStandings')),
          'StandingsLists',
          'ConstructorStandings',
        );
        if (teams.length) {
          wmTeams = teams;
          break;
        }
      }
      if (wmTeams.length) break;
    }
  }

  const fetched = new Date().toISOString();
  // Leere Ergebnisse NICHT cachen – sonst friert ein Fehlversuch 6 h ein.
  if (wm.length || wmTeams.length) {
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ season, t: Date.now(), wm, wmTeams, fetched }));
    } catch {
      /* ignorieren */
    }
  }
  return { wm, wmTeams, fetched };
}
