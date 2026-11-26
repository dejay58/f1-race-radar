/**
 * Zeitplan + WM-Stand für die Pitwall-Kachel „Nächstes Event" – autark vom
 * iPhone aus dem freien Kalender-API (jolpica) bzw. dessen Webspace-Spiegel.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Session } from '../types';
import type { PSchedule, PStanding } from './types';

const UA = 'F1RaceRadar/1.0 (iPhone; iOS; de-AT)';
const CACHE_KEY = 'pitwallWmV1';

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

function parseStandings(json: any, listKey: string, rowKey: string): PStanding[] {
  const list = json?.MRData?.StandingsTable?.[listKey] ?? [];
  const out: PStanding[] = [];
  for (const entry of list) {
    const row = entry?.[rowKey];
    if (!Array.isArray(row)) continue;
    for (const r of row) {
      out.push({
        position: r.position ?? '',
        name: r.Driver
          ? `${r.Driver.givenName?.[0] ?? ''}. ${r.Driver.familyName ?? ''}`.trim()
          : (r.Constructor?.name ?? ''),
        points: r.points ?? '',
      });
    }
  }
  return out;
}

/** WM-Stand laden (mit 6-h-Cache im Speicher des Geräts). */
export async function loadStandings(season: number, force = false): Promise<{ wm: PStanding[]; wmTeams: PStanding[]; fetched: string }> {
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
  const grab = async (path: string, listKey: string, rowKey: string) => {
    // Jahreswechsel automatisch: erst die laufende Saison, dann "current"
    // (außerhalb der Saison), dann die letzte abgeschlossene.
    const seasons = Array.from(new Set([String(season), 'current', String(season - 1)]));
    for (const s of seasons) {
      const urls = [
        `https://api.jolpi.ca/ergast/f1/${s}/${path}.json`,
        `https://radarf1.dronepix.at/kalender.php?standings=${path}&season=${s}`,
      ];
      for (const url of urls) {
        try {
          const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
          if (!res.ok) continue;
          const json = await res.json();
          const list = parseStandings(json, listKey, rowKey);
          if (list.length) return list;
        } catch {
          /* nächste Quelle */
        }
      }
    }
    return [] as PStanding[];
  };
  const [wm, wmTeams] = await Promise.all([
    grab('driverStandings', 'StandingsLists', 'DriverStandings'),
    grab('constructorStandings', 'StandingsLists', 'ConstructorStandings'),
  ]);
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
